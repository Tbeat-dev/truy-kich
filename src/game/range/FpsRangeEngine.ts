import * as THREE from 'three';
import {
  DEFAULT_PHANTOM_PROTOTYPE_CONFIG,
  PHANTOM_SMG2_VERIFIED,
  PhantomFireMode,
  PhantomPrototypeConfig,
  PhantomWeaponEvent,
  PhantomWeaponState,
  activateSkill,
  computeShotDamage,
  computeWeaponSpreadRad,
  createPhantomWeaponState,
  getEffectiveFireIntervalMs,
  refillPhantomAmmo,
  resetPhantomWeapon,
  startReload,
  toggleFireMode,
  updatePhantomWeapon,
} from '../weapons/phantomSmg2';
import {
  LoadedPhantomPackInfo,
  loadPhantomPackFromFiles,
  tryLoadManifestPhantomPack,
} from '../weapons/phantomAssetLoader';
import {getPhantomAssetManifest} from '../weapons/phantomAssetManifest';
import {
  PhantomViewModelRig,
  buildProceduralPhantomViewModel,
} from '../weapons/proceduralPhantom';
import {
  EffectHand,
  OrbExplosionHit,
  PhantomVfxAdapter,
  PhantomVfxStatus,
} from '../weapons/phantomVfxAdapter';
import {RangeSoundEngine} from '../audio/soundEngine';
import {
  RANGE_BOUNDS,
  RangeStats,
  RangeTargetState,
  applyTargetDamage,
  computeAccuracyPct,
  createInitialRangeStats,
  createInitialTargets,
  resetAllTargets,
  resolvePlayerMovement,
  updateTargets,
} from './rangeLogic';
import {RangeSceneBundle, buildFiringRangeScene} from './sceneBuilder';

export type EngineMode = 'title' | 'playing' | 'paused';

export interface HudSnapshot {
  ammoInMag: number;
  magazineSize: number;
  reserveAmmo: number;
  fireMode: PhantomFireMode;
  effectiveIntervalMs: number;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  skillActive: boolean;
  skillRemainingSec: number;
  skillCooldownSec: number;
  isAiming: boolean;
  spreadPx: number;
  pointerLocked: boolean;
  muted: boolean;
  stats: RangeStats;
  accuracyPct: number;
  hitMarkerKind: 'none' | 'body' | 'head' | 'kill';
  lastEventLabel: string;
  assetSource: 'procedural' | 'public_manifest' | 'local_upload';
  assetStatus: 'idle' | 'loading' | 'loaded' | 'error';
  assetError: string | null;
  assetPackInfo: LoadedPhantomPackInfo | null;
  vfxStatus: PhantomVfxStatus;
  dualWieldActive: boolean;
  hasLeftMesh: boolean;
  playerX: number;
  playerZ: number;
}

// Reusable scratch math objects (zero GC inside frame loop)
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _muzzleWorld = new THREE.Vector3();
const _hitPoint = new THREE.Vector3();
const _spreadRight = new THREE.Vector3();
const _spreadUp = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function detectSoftwareGl(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class FpsRangeEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sceneBundle: RangeSceneBundle;
  private sound: RangeSoundEngine;
  private rig: PhantomViewModelRig;
  private leftRig: PhantomViewModelRig;
  private raycaster = new THREE.Raycaster();

  // VFX adapter (decoded XML configs + extracted PNG sprites + pooled particles)
  private vfx: PhantomVfxAdapter;
  private orbCollisionMeshes: THREE.Object3D[] = [];
  private nextDualHand: EffectHand = 'right';
  private leftGunKickZ = 0;
  private leftGunKickPitch = 0;

  // Game & weapon state
  private mode: EngineMode = 'title';
  private weapon: PhantomWeaponState = createPhantomWeaponState();
  private config: PhantomPrototypeConfig = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG};
  private targets: RangeTargetState[] = createInitialTargets();
  private stats: RangeStats = createInitialRangeStats();
  private assetPackInfo: LoadedPhantomPackInfo | null = null;
  private assetSource: 'procedural' | 'public_manifest' | 'local_upload' = 'procedural';
  private assetStatus: 'idle' | 'loading' | 'loaded' | 'error' = 'idle';
  private assetError: string | null = null;

  // Player kinematics
  private playerX = 0;
  private playerZ = 1.6;
  private playerY: number = RANGE_BOUNDS.eyeHeight;
  private verticalVel = 0;
  private isGrounded = true;
  private yaw = 0;
  private pitch = -0.015;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private viewBobPhase = 0;
  private gunKickZ = 0;
  private gunKickPitch = 0;
  private modeSwitchRoll = 0;
  private cameraTrauma = 0;
  private hitMarkerTimer = 0;
  private hitMarkerKind: 'none' | 'body' | 'head' | 'kill' = 'none';
  private lastEventLabel = 'Sẵn sàng';

  // Input tracking
  private keys = new Set<string>();
  private fireHeld = false;
  private fireJustPressed = false;
  private adsHeld = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerLocked = false;

  // Loop & lifecycle
  private frameId = 0;
  private isTimeoutId = false;
  private disposed = false;
  private lastTimeMs = performance.now();
  private elapsedSec = 0;
  private lastHudEmitMs = 0;
  private hudDirty = true;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    initialMode: EngineMode,
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.mode = initialMode;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'fps-range-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.05, 160);
    this.scene.add(this.camera);

    this.sceneBundle = buildFiringRangeScene(
      this.scene,
      this.renderer,
      this.targets,
      this.isSoftwareGl,
    );

    this.sound = new RangeSoundEngine();

    // Build procedural right & left viewmodels immediately so there is zero wait
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.rig = buildProceduralPhantomViewModel(maxAniso);
    this.leftRig = buildProceduralPhantomViewModel(maxAniso);
    this.attachRigToCamera(this.rig);
    this.attachLeftRigToCamera(this.leftRig);
    this.leftRig.root.visible = false; // Normal mode shows ONLY right-hand gun

    this.orbCollisionMeshes = [
      ...this.sceneBundle.environmentMeshes,
      ...this.sceneBundle.hitMeshes,
    ];

    this.vfx = new PhantomVfxAdapter(
      this.scene,
      this.rig.muzzlePoint,
      this.leftRig.muzzlePoint,
      maxAniso,
      () => {
        this.hudDirty = true;
      },
    );

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Try loading manifest asset pack ONLY if Vite build scan found it (zero 404s)
    const manifest = getPhantomAssetManifest();
    if (manifest.available) {
      void this.tryAutoLoadManifestPack();
    }

    // Listeners
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.bindEvents();

    this.emitHud(true);
    this.scheduleNextFrame();
  }

  private attachRigToCamera(rig: PhantomViewModelRig): void {
    rig.root.position.set(0.24, -0.22, -0.44);
    this.camera.add(rig.root);
    if (this.vfx) {
      this.vfx.attachMuzzleParent(rig.muzzlePoint);
    }
  }

  private attachLeftRigToCamera(rig: PhantomViewModelRig): void {
    rig.root.position.set(-0.27, -0.22, -0.47);
    rig.root.visible = this.weapon.skillActive;
    this.camera.add(rig.root);
    if (this.vfx) {
      this.vfx.attachLeftMuzzleParent(rig.muzzlePoint);
    }
  }

  private async tryAutoLoadManifestPack(preferredObjRelPath?: string): Promise<void> {
    this.assetStatus = 'loading';
    this.assetError = null;
    this.hudDirty = true;
    this.emitHud(true);

    try {
      const loaded = await tryLoadManifestPhantomPack(
        this.renderer.capabilities.getMaxAnisotropy(),
        preferredObjRelPath,
      );
      if (loaded && !this.disposed) {
        this.swapViewModelRig(loaded.rig, loaded.leftRig, loaded.info, 'public_manifest');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không tải được mesh Phantom II từ public/assets/weapon/phantom_smg2_clone/.';
      console.error('[FpsRangeEngine] Asset load failed, keeping procedural fallback:', err);
      if (!this.disposed) {
        this.assetStatus = 'error';
        this.assetError = msg;
        this.lastEventLabel = 'Lỗi tải mesh Phantom — giữ model tạm';
        this.hudDirty = true;
        this.emitHud(true);
      }
    }
  }

  public async selectManifestObj(relPath: string): Promise<void> {
    await this.tryAutoLoadManifestPack(relPath);
  }

  public selectSkinVariant(variant: 'a' | 'b'): void {
    this.rig.setSkinVariant?.(variant);
    this.leftRig.setSkinVariant?.(variant);
    if (this.assetPackInfo) {
      this.assetPackInfo = {...this.assetPackInfo, activeSkin: variant};
    }
    this.lastEventLabel =
      variant === 'a' ? 'Skin: Phantom II A (tím/vàng)' : 'Skin: Phantom II B (đỏ/lục)';
    this.hudDirty = true;
    this.emitHud(true);
  }

  public async importLocalAssetFiles(files: FileList | File[]): Promise<LoadedPhantomPackInfo> {
    this.assetStatus = 'loading';
    this.assetError = null;
    this.hudDirty = true;
    this.emitHud(true);
    try {
      const loaded = await loadPhantomPackFromFiles(
        files,
        this.renderer.capabilities.getMaxAnisotropy(),
      );
      if (this.disposed) {
        loaded.rig.dispose();
        loaded.leftRig?.dispose();
        throw new Error('Engine đã đóng.');
      }
      this.swapViewModelRig(loaded.rig, loaded.leftRig, loaded.info, 'local_upload');
      return loaded.info;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi nạp file OBJ/texture.';
      console.error('[FpsRangeEngine] Local asset import failed:', err);
      this.assetStatus = 'error';
      this.assetError = msg;
      this.hudDirty = true;
      this.emitHud(true);
      throw err;
    }
  }

  public useProceduralFallback(): void {
    if (this.rig.source === 'procedural') return;
    const oldR = this.rig;
    const oldL = this.leftRig;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const freshR = buildProceduralPhantomViewModel(maxAniso);
    const freshL = buildProceduralPhantomViewModel(maxAniso);
    this.camera.remove(oldR.root);
    this.camera.remove(oldL.root);
    this.rig = freshR;
    this.leftRig = freshL;
    this.attachRigToCamera(freshR);
    this.attachLeftRigToCamera(freshL);
    oldL.dispose();
    oldR.dispose();
    this.assetSource = 'procedural';
    this.assetStatus = 'idle';
    this.assetError = null;
    this.assetPackInfo = null;
    this.lastEventLabel = 'Dùng model SMG II procedural';
    this.hudDirty = true;
    this.emitHud(true);
  }

  private swapViewModelRig(
    newRig: PhantomViewModelRig,
    newLeftRig: PhantomViewModelRig | null,
    info: LoadedPhantomPackInfo,
    source: 'public_manifest' | 'local_upload',
  ): void {
    const oldR = this.rig;
    const oldL = this.leftRig;
    this.camera.remove(oldR.root);
    this.camera.remove(oldL.root);
    this.rig = newRig;
    this.leftRig =
      newLeftRig ??
      buildProceduralPhantomViewModel(this.renderer.capabilities.getMaxAnisotropy());
    this.attachRigToCamera(newRig);
    this.attachLeftRigToCamera(this.leftRig);
    // Dispose left BEFORE right since leftRig may share textures owned by rightRig
    oldL.dispose();
    oldR.dispose();

    this.assetPackInfo = info;
    this.assetSource = source;
    this.assetStatus = 'loaded';
    this.assetError = null;
    this.lastEventLabel = `Đã nạp ${info.selectedObjName ?? info.selectedObj ?? 'OBJ'}${info.leftObjName ? ` + ${info.leftObjName}` : ''}`;
    if (Object.keys(info.audioUrls).length > 0) {
      void this.sound.loadClipMap(info.audioUrls);
    }
    this.hudDirty = true;
    this.emitHud(true);
  }

  public setMode(mode: EngineMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.clearHeldInputs();

    if (mode === 'playing') {
      // Face cleanly downrange on fresh entry from title
      if (document.body.dataset.state === 'title') {
        this.yaw = 0;
        this.pitch = -0.015;
      }
      this.rig.root.visible = true;
      this.leftRig.root.visible = this.weapon.skillActive;
    } else if (mode === 'title') {
      document.exitPointerLock?.();
      this.rig.root.visible = false;
      this.leftRig.root.visible = false;
    } else if (mode === 'paused') {
      document.exitPointerLock?.();
    }
    this.hudDirty = true;
    this.emitHud(true);
  }

  public setPrototypeConfig(partial: Partial<PhantomPrototypeConfig>): void {
    this.config = {...this.config, ...partial};
    this.hudDirty = true;
    this.emitHud(true);
  }

  public resetPrototypeConfig(): void {
    this.config = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG};
    this.lastEventLabel = 'Đã đặt lại thông số prototype';
    this.hudDirty = true;
    this.emitHud(true);
  }

  public getPrototypeConfig(): PhantomPrototypeConfig {
    return {...this.config};
  }

  public toggleMute(): void {
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    this.lastEventLabel = next ? 'Đã tắt âm thanh' : 'Đã bật âm thanh';
    this.hudDirty = true;
    this.emitHud(true);
  }

  public triggerReload(): void {
    const ev = startReload(this.weapon, this.config, performance.now());
    if (ev) this.handleWeaponEvent(ev);
  }

  public triggerModeSwitch(): void {
    const ev = toggleFireMode(this.weapon, performance.now());
    this.handleWeaponEvent(ev);
  }

  public triggerSkill(): void {
    const ev = activateSkill(this.weapon, this.config, performance.now());
    if (ev) {
      this.handleWeaponEvent(ev);
    } else if (this.weapon.skillCooldownRemainingMs > 0) {
      this.lastEventLabel = `Skill đang hồi (${(this.weapon.skillCooldownRemainingMs / 1000).toFixed(1)}s)`;
      this.hudDirty = true;
    }
  }

  public triggerSecondaryOrb(): void {
    if (!this.vfx.canLaunchElectricBall()) {
      const rem = this.vfx.getStatus().orbCooldownRemainingSec;
      this.lastEventLabel = `Cầu điện đang hồi (${rem.toFixed(1)}s)`;
      this.hudDirty = true;
      return;
    }
    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldDirection(_rayDir);
    _muzzleWorld.copy(_rayOrigin).addScaledVector(_rayDir, 0.85);
    if (this.vfx.triggerElectricBall(_muzzleWorld, _rayDir)) {
      this.sound.playElectricBallLaunch();
      this.gunKickZ = Math.min(0.09, this.gunKickZ + 0.055);
      this.gunKickPitch = Math.min(0.16, this.gunKickPitch + 0.065);
      this.cameraTrauma = Math.min(0.5, this.cameraTrauma + 0.18);
      this.lastEventLabel = 'Phóng cầu điện (PHANTOM_SMG_ELECTRIC_BALL · tái dựng)';
      this.hudDirty = true;
    }
  }

  public resetRange(): void {
    resetAllTargets(this.targets);
    resetPhantomWeapon(this.weapon, performance.now());
    this.vfx.playSkillEnd();
    this.leftRig.root.visible = false;
    this.nextDualHand = 'right';
    this.stats = createInitialRangeStats();
    this.playerX = 0;
    this.playerZ = 1.6;
    this.yaw = 0;
    this.pitch = -0.015;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.lastEventLabel = 'Đã đặt lại sân & đạn (45/200)';
    this.hudDirty = true;
    this.emitHud(true);
  }

  public refillAmmo(): void {
    refillPhantomAmmo(this.weapon);
    this.lastEventLabel = 'Đã bổ sung đầy 45 / 200';
    this.hudDirty = true;
    this.emitHud(true);
  }

  public requestPointerLock(): void {
    if (this.mode !== 'playing') return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // Fallback drag-to-look remains active automatically
    }
  }

  private clearHeldInputs(): void {
    this.keys.clear();
    this.fireHeld = false;
    this.fireJustPressed = false;
    this.adsHeld = false;
    this.draggingLook = false;
  }

  private handleResize(): void {
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    const code = e.code;
    if (this.mode !== 'playing') return;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    this.keys.add(code);

    if (e.repeat) return;

    if (code === 'KeyR') this.triggerReload();
    else if (code === 'KeyB') this.triggerModeSwitch();
    else if (code === 'KeyQ' || code === 'KeyE') this.triggerSkill();
    else if (code === 'KeyV') this.triggerSecondaryOrb();
    else if (code === 'KeyM') this.toggleMute();
    else if (code === 'KeyT') this.resetRange();
    else if (code === 'KeyF') {
      this.fireHeld = true;
      this.fireJustPressed = true;
    } else if (code === 'Space' && this.isGrounded) {
      this.verticalVel = 4.5;
      this.isGrounded = false;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'KeyF') {
      this.fireHeld = false;
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.mode !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;

    if (e.button === 0) {
      this.fireHeld = true;
      this.fireJustPressed = true;
      if (!this.pointerLocked) {
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.requestPointerLock();
      }
    } else if (e.button === 1) {
      e.preventDefault();
      this.triggerSecondaryOrb();
    } else if (e.button === 2) {
      this.adsHeld = true;
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.fireHeld = false;
      this.draggingLook = false;
    } else if (e.button === 2) {
      this.adsHeld = false;
    }
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.mode !== 'playing') return;
    const sens = this.adsHeld ? 0.0014 : 0.0022;
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - e.movementY * sens,
        -1.15,
        1.15,
      );
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.yaw -= dx * sens * 1.4;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * 1.4, -1.15, 1.15);
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.mode === 'playing') {
      e.preventDefault();
    }
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked) {
      this.draggingLook = false;
    }
    this.hudDirty = true;
  };

  private onWindowBlur = () => {
    this.clearHeldInputs();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('contextmenu', this.onContextMenu);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('contextmenu', this.onContextMenu);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
  }

  private handleWeaponEvent(ev: PhantomWeaponEvent): void {
    this.hudDirty = true;
    switch (ev.type) {
      case 'shot': {
        this.stats.shotsFired += 1;
        this.sound.playShot(ev.skillActive);

        // Dual wield: alternate firing between right and left Phantom II guns while skill is active
        const firingHand: EffectHand = ev.skillActive ? this.nextDualHand : 'right';
        if (ev.skillActive) {
          this.nextDualHand = this.nextDualHand === 'right' ? 'left' : 'right';
        } else {
          this.nextDualHand = 'right';
        }

        const kick = ev.recoilKick ?? 0.014;
        if (firingHand === 'left') {
          this.leftGunKickZ = Math.min(0.085, this.leftGunKickZ + 0.044);
          this.leftGunKickPitch = Math.min(0.14, this.leftGunKickPitch + 0.054);
        } else {
          this.gunKickZ = Math.min(0.085, this.gunKickZ + 0.042);
          this.gunKickPitch = Math.min(0.14, this.gunKickPitch + 0.052);
        }
        this.recoilPitchOffset = Math.min(0.16, this.recoilPitchOffset + kick * 0.9);
        this.recoilYawOffset +=
          (Math.random() - 0.5) *
          this.config.horizontalRecoilRad *
          (ev.skillActive ? this.config.skillRecoilMultiplier : 1) *
          2;
        this.cameraTrauma = Math.min(0.45, this.cameraTrauma + 0.14);

        this.performShotRaycast(ev.spreadRad ?? 0.01, firingHand);
        break;
      }
      case 'dry_fire':
        this.sound.playDryFire();
        this.lastEventLabel = 'Hết đạn trong băng — nhấn R để nạp';
        break;
      case 'reload_start':
        this.sound.playReloadStart();
        this.vfx.recordEffectEvent('anim_reload', 'active', true);
        this.vfx.playReloadEffect();
        this.lastEventLabel = 'Đang nạp đạn (animation procedural + VFX)...';
        break;
      case 'reload_complete':
        this.sound.playReloadComplete();
        this.vfx.recordEffectEvent('anim_reload', 'played', false);
        this.lastEventLabel = `Nạp xong (${ev.ammoInMag} / ${ev.reserveAmmo})`;
        break;
      case 'mode_change':
        this.sound.playModeSwitch();
        this.modeSwitchRoll = 0.22;
        this.vfx.recordEffectEvent('anim_mode', 'played', true);
        this.lastEventLabel =
          ev.mode === 'auto' ? 'Chế độ: Tự động (Auto)' : 'Chế độ: Loạt 3 viên (Burst 3)';
        break;
      case 'skill_activate':
        this.sound.playSkillActivate();
        this.nextDualHand = 'right';
        this.leftRig.root.visible = true;
        this.leftRig.root.position.set(-0.28, -0.21, -0.47);
        this.leftRig.root.updateMatrixWorld(true);
        this.rig.root.updateMatrixWorld(true);
        this.vfx.playSkillActivate(true);
        this.cameraTrauma = Math.min(0.5, this.cameraTrauma + 0.22);
        this.lastEventLabel = 'Bật Skill E — Dual Wield + VFX điện (tái dựng)';
        break;
      case 'skill_end':
        this.vfx.playSkillEnd();
        this.leftRig.root.visible = false;
        this.nextDualHand = 'right';
        this.lastEventLabel = 'Hết Skill — thu súng trái, trở lại súng phải';
        break;
      default:
        break;
    }
  }

  private performShotRaycast(spreadRad: number, hand: EffectHand = 'right'): void {
    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldDirection(_rayDir);

    // Build orthonormal basis for circular spread offset
    _spreadRight.crossVectors(_rayDir, _upVec).normalize();
    _spreadUp.crossVectors(_spreadRight, _rayDir).normalize();
    const angle = Math.random() * Math.PI * 2;
    const rad = Math.random() * spreadRad;
    _rayDir
      .addScaledVector(_spreadRight, Math.cos(angle) * rad)
      .addScaledVector(_spreadUp, Math.sin(angle) * rad)
      .normalize();

    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.25;
    this.raycaster.far = 90;

    // Intersect targets + walls/cover
    const targetHits = this.raycaster.intersectObjects(this.sceneBundle.hitMeshes, false);
    const envHits = this.raycaster.intersectObjects(this.sceneBundle.environmentMeshes, false);
    const closestEnvDist = envHits[0]?.distance ?? Infinity;

    let chosenTargetHit = null;
    for (const h of targetHits) {
      const tid = h.object.userData?.targetId as string | undefined;
      const tState = this.targets.find((x) => x.id === tid);
      if (!tState || tState.isDown) continue;
      if (h.distance < closestEnvDist) {
        chosenTargetHit = {hit: h, target: tState};
        break;
      }
    }

    const firingRig = hand === 'left' && this.leftRig.root.visible ? this.leftRig : this.rig;
    firingRig.muzzlePoint.getWorldPosition(_muzzleWorld);

    if (chosenTargetHit) {
      const {hit, target} = chosenTargetHit;
      const isHead = Boolean(hit.object.userData?.isHead);
      const dmg = computeShotDamage(this.weapon, this.config, isHead);
      const res = applyTargetDamage(target, dmg, isHead, this.stats);

      this.hitMarkerTimer = 0.16;
      this.hitMarkerKind = res.eliminated ? 'kill' : isHead ? 'head' : 'body';
      this.sound.playTargetHit(isHead, res.eliminated);
      this.lastEventLabel = res.eliminated
        ? `Hạ ${target.label}${isHead ? ' · HEADSHOT' : ''} (+${res.dealt})`
        : `Trúng ${target.label}${isHead ? ' (đầu)' : ''} -${res.dealt} HP`;

      _hitPoint.copy(hit.point);
      this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
      this.vfx.playHitBurst(
        _hitPoint,
        res.eliminated ? 'kill' : isHead ? 'head' : 'body',
        this.weapon.skillActive,
        hand,
      );
    } else if (envHits[0]) {
      _hitPoint.copy(envHits[0].point);
      this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
      this.vfx.playHitBurst(_hitPoint, 'env', this.weapon.skillActive, hand);
    } else {
      _hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, 60);
      this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
    }
  }

  private handleOrbExplosion = (hit: OrbExplosionHit): void => {
    this.sound.playElectricExplode();
    this.cameraTrauma = Math.min(0.55, this.cameraTrauma + 0.26);
    let damagedCount = 0;
    let killedCount = 0;
    for (const t of this.targets) {
      if (t.isDown) continue;
      const dx = t.x - hit.position.x;
      const dy = 1.15 - hit.position.y;
      const dz = t.z - hit.position.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= hit.radius) {
        const falloff = 1 - (dist / hit.radius) * 0.65;
        const dmg = Math.max(12, Math.round(65 * falloff));
        const res = applyTargetDamage(t, dmg, false, this.stats);
        damagedCount += 1;
        if (res.eliminated) killedCount += 1;
      }
    }
    if (damagedCount > 0) {
      this.hitMarkerTimer = 0.22;
      this.hitMarkerKind = killedCount > 0 ? 'kill' : 'body';
      this.lastEventLabel =
        killedCount > 0
          ? `Cầu điện nổ trúng ${damagedCount} mục tiêu (${killedCount} hạ)`
          : `Cầu điện nổ trúng ${damagedCount} mục tiêu`;
    } else {
      this.lastEventLabel = 'Cầu điện phát nổ (eventId 100183 · tái dựng)';
    }
    this.hudDirty = true;
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.isTimeoutId = true;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (sync) {
        gl.flush();
        const poll = () => {
          if (this.disposed) {
            gl.deleteSync(sync);
            return;
          }
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            this.frameId = window.setTimeout(this.tick, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(this.tick, 80);
      }
    } else {
      this.isTimeoutId = false;
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = () => {
    if (this.disposed) return;
    const nowMs = performance.now();
    const rawDt = Math.max(0.001, (nowMs - this.lastTimeMs) / 1000);
    const dt = Math.min(rawDt, 0.05);
    this.lastTimeMs = nowMs;
    this.elapsedSec += dt;

    this.stepSimulation(dt, nowMs);
    this.renderer.render(this.scene, this.camera);

    if (this.hudDirty || nowMs - this.lastHudEmitMs > 90) {
      this.emitHud(false);
    }

    this.scheduleNextFrame();
  };

  private stepSimulation(dt: number, nowMs: number): void {
    // Update targets in both title showcase and active play
    updateTargets(this.targets, dt * 1000, this.elapsedSec);

    if (this.mode === 'title') {
      // Slow sweeping showcase camera across the sunlit firing range
      const swayX = Math.sin(this.elapsedSec * 0.22) * 3.8;
      this.camera.position.set(swayX, 2.55, 2.4);
      this.camera.lookAt(0, 1.35, -24);
      this.rig.root.visible = false;
      this.leftRig.root.visible = false;
    } else if (this.mode === 'playing') {
      // Keyboard arrow fallback look
      const turnSpeed = 1.9;
      if (this.keys.has('ArrowLeft')) this.yaw += turnSpeed * dt;
      if (this.keys.has('ArrowRight')) this.yaw -= turnSpeed * dt;
      if (this.keys.has('ArrowUp')) this.pitch = Math.min(1.15, this.pitch + 1.35 * dt);
      if (this.keys.has('ArrowDown')) this.pitch = Math.max(-1.15, this.pitch - 1.35 * dt);

      // Movement vector from camera yaw
      const moveForward =
        (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      const moveStrafe =
        (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const isCrouching = this.keys.has('KeyC');
      const isSprinting = this.keys.has('ShiftLeft') && !this.adsHeld && !isCrouching;
      const moveSpeed = isCrouching ? 2.6 : isSprinting ? 7.2 : this.adsHeld ? 3.2 : 5.0;

      let speedLen = 0;
      if (moveForward !== 0 || moveStrafe !== 0) {
        _forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        _rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const mx = _forwardVec.x * moveForward + _rightVec.x * moveStrafe;
        const mz = _forwardVec.z * moveForward + _rightVec.z * moveStrafe;
        const mag = Math.hypot(mx, mz) || 1;
        const dx = (mx / mag) * moveSpeed * dt;
        const dz = (mz / mag) * moveSpeed * dt;
        const next = resolvePlayerMovement(this.playerX, this.playerZ, dx, dz);
        this.playerX = next.x;
        this.playerZ = next.z;
        speedLen = moveSpeed;
        this.viewBobPhase += dt * (isSprinting ? 12.5 : 8.5);
      }

      // Simple jump physics
      const targetGroundEye = isCrouching
        ? RANGE_BOUNDS.crouchEyeHeight
        : RANGE_BOUNDS.eyeHeight;
      if (!this.isGrounded) {
        this.verticalVel -= 12.5 * dt;
        this.playerY += this.verticalVel * dt;
        if (this.playerY <= targetGroundEye) {
          this.playerY = targetGroundEye;
          this.verticalVel = 0;
          this.isGrounded = true;
        }
      } else {
        this.playerY = THREE.MathUtils.damp(this.playerY, targetGroundEye, 12, dt);
      }

      // Update Phantom II weapon logic
      const events = updatePhantomWeapon(
        this.weapon,
        this.config,
        dt * 1000,
        this.fireHeld,
        this.fireJustPressed,
        this.adsHeld,
        nowMs,
      );
      this.fireJustPressed = false;
      for (const ev of events) {
        this.handleWeaponEvent(ev);
      }

      // Smooth recoil recovery
      this.recoilPitchOffset = THREE.MathUtils.damp(this.recoilPitchOffset, 0, 10, dt);
      this.recoilYawOffset = THREE.MathUtils.damp(this.recoilYawOffset, 0, 10, dt);
      this.gunKickZ = THREE.MathUtils.damp(this.gunKickZ, 0, 18, dt);
      this.gunKickPitch = THREE.MathUtils.damp(this.gunKickPitch, 0, 18, dt);
      this.leftGunKickZ = THREE.MathUtils.damp(this.leftGunKickZ, 0, 18, dt);
      this.leftGunKickPitch = THREE.MathUtils.damp(this.leftGunKickPitch, 0, 18, dt);
      this.modeSwitchRoll = THREE.MathUtils.damp(this.modeSwitchRoll, 0, 12, dt);
      this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.6);

      // Camera FOV smooth ADS zoom
      const targetFov = this.adsHeld ? 50 : this.weapon.skillActive ? 76 : 72;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
        this.camera.updateProjectionMatrix();
      }

      const shake = this.cameraTrauma * this.cameraTrauma * 0.016;
      const shakePitch = (Math.random() - 0.5) * shake;
      const shakeYaw = (Math.random() - 0.5) * shake;
      const bobY = speedLen > 0.1 && this.isGrounded ? Math.sin(this.viewBobPhase * 2) * 0.025 : 0;

      this.camera.position.set(this.playerX, this.playerY + bobY, this.playerZ);
      _euler.set(
        this.pitch + this.recoilPitchOffset + shakePitch,
        this.yaw + this.recoilYawOffset + shakeYaw,
        0,
        'YXZ',
      );
      this.camera.quaternion.setFromEuler(_euler);

      // Animate viewmodel (right gun always shown; left gun shown ONLY during Skill dual wield)
      this.rig.root.visible = true;
      this.leftRig.root.visible = this.weapon.skillActive;
      const bobX = speedLen > 0.1 ? Math.cos(this.viewBobPhase) * 0.01 : 0;
      const bobGunY = speedLen > 0.1 ? Math.abs(Math.sin(this.viewBobPhase)) * 0.012 : 0;

      const isDual = this.weapon.skillActive;
      const targetPosX = this.adsHeld && !isDual ? 0 : isDual ? 0.28 : 0.27;
      const targetPosY = this.adsHeld && !isDual ? -0.105 : -0.21;
      const targetPosZ = this.adsHeld && !isDual ? -0.34 : -0.47;

      let reloadTiltZ = 0;
      let reloadTiltX = 0;
      let magOffsetY = 0;
      if (this.weapon.isReloading) {
        const dur = Math.max(200, this.config.reloadDurationMs);
        const prog = 1 - this.weapon.reloadRemainingMs / dur;
        const arc = Math.sin(prog * Math.PI);
        reloadTiltZ = 0.48 * arc;
        reloadTiltX = -0.34 * arc;
        magOffsetY = prog < 0.55 ? -0.24 * Math.sin((prog / 0.55) * Math.PI) : 0;
      }

      this.rig.root.position.x = THREE.MathUtils.damp(
        this.rig.root.position.x,
        targetPosX + bobX,
        15,
        dt,
      );
      this.rig.root.position.y = THREE.MathUtils.damp(
        this.rig.root.position.y,
        targetPosY - bobGunY,
        15,
        dt,
      );
      this.rig.root.position.z = THREE.MathUtils.damp(
        this.rig.root.position.z,
        targetPosZ + this.gunKickZ,
        18,
        dt,
      );
      this.rig.root.rotation.set(
        this.gunKickPitch + reloadTiltX,
        isDual ? 0.05 : 0,
        reloadTiltZ + this.modeSwitchRoll,
      );
      this.rig.magazine.position.y = -0.045 + magOffsetY;
      this.rig.chargingHandle.position.z = -0.12 + this.gunKickZ * 0.9;

      // Mirror animation for left dual-wield gun while Skill is active
      if (this.leftRig.root.visible) {
        this.leftRig.root.position.x = THREE.MathUtils.damp(
          this.leftRig.root.position.x,
          -0.28 - bobX,
          14,
          dt,
        );
        this.leftRig.root.position.y = THREE.MathUtils.damp(
          this.leftRig.root.position.y,
          -0.21 - bobGunY,
          14,
          dt,
        );
        this.leftRig.root.position.z = THREE.MathUtils.damp(
          this.leftRig.root.position.z,
          -0.47 + this.leftGunKickZ,
          18,
          dt,
        );
        this.leftRig.root.rotation.set(
          this.leftGunKickPitch + reloadTiltX,
          -0.05,
          -reloadTiltZ - this.modeSwitchRoll,
        );
        this.leftRig.magazine.position.y = -0.045 + magOffsetY;
        this.leftRig.chargingHandle.position.z = -0.12 + this.leftGunKickZ * 0.9;
      }

      // Asymmetric dual-wield skins matching reference screenshot:
      // Right gun = Skin A (royal-blue/violet/gold), Left gun = Skin B (crimson/gold/emerald)
      if (this.weapon.skillActive) {
        this.rig.setSkinVariant?.('a');
        this.leftRig.setSkinVariant?.('b');
      } else {
        this.rig.setSkillSkin?.(false);
        this.leftRig.setSkillSkin?.(false);
      }
      const pulseWave = Math.sin(this.elapsedSec * 12) * 0.25;
      for (const m of this.rig.skillAccents) {
        if (this.weapon.skillActive) {
          m.emissive.setHex(0x6b5aff);
          m.emissiveIntensity = 1.05 + pulseWave;
        } else {
          m.emissive.setHex(0x523008);
          m.emissiveIntensity = 0.28;
        }
      }
      this.rig.reticleMat.color.setHex(this.weapon.skillActive ? 0x7b7dff : 0xe8962e);
      for (const m of this.leftRig.skillAccents) {
        if (this.weapon.skillActive) {
          m.emissive.setHex(0x5eff75);
          m.emissiveIntensity = 1.15 + pulseWave;
        } else {
          m.emissive.setHex(0x523008);
          m.emissiveIntensity = 0.28;
        }
      }
      this.leftRig.reticleMat.color.setHex(this.weapon.skillActive ? 0x6dff5c : 0xe8962e);
    }

    // Update target meshes & hit flashes
    for (const t of this.targets) {
      const vis = this.sceneBundle.targetVisuals.get(t.id);
      if (!vis) continue;
      vis.pivot.position.x = t.x;
      const targetRotX = t.isDown ? -Math.PI / 2 + 0.08 : 0;
      vis.pivot.rotation.x = THREE.MathUtils.damp(
        vis.pivot.rotation.x,
        targetRotX,
        11,
        dt,
      );

      const hpRatio = Math.max(0.001, t.hp / t.maxHp);
      vis.hpBarFill.scale.x = hpRatio;
      vis.hpBarFill.position.x = -0.36 * (1 - hpRatio);
      vis.hpBarFill.visible = !t.isDown;

      if (t.hitFlashTimerMs > 0) {
        vis.bodyMat.emissive.setHex(0xffa43c);
        vis.bodyMat.emissiveIntensity = 0.65;
        vis.headMat.emissive.setHex(0xff7d3c);
        vis.headMat.emissiveIntensity = 0.85;
      } else {
        vis.bodyMat.emissive.setHex(0x000000);
        vis.bodyMat.emissiveIntensity = 0;
        vis.headMat.emissive.setHex(0x24170a);
        vis.headMat.emissiveIntensity = 0.08;
      }
    }

    // Hit marker fade
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
      if (this.hitMarkerTimer === 0) {
        this.hitMarkerKind = 'none';
        this.hudDirty = true;
      }
    }

    // Update Phantom II VFX adapter (muzzle flash, tracers, electric aura, hit bursts, orbs)
    this.vfx.update(
      dt,
      this.elapsedSec,
      this.weapon.skillActive,
      this.fireHeld,
      this.camera,
      this.orbCollisionMeshes,
      this.handleOrbExplosion,
    );
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmitMs < 85 && !this.hudDirty) return;
    this.lastHudEmitMs = now;
    this.hudDirty = false;

    const spreadRad = computeWeaponSpreadRad(this.weapon, this.config, this.adsHeld);
    const dur = Math.max(200, this.config.reloadDurationMs);
    this.onHudUpdate({
      ammoInMag: this.weapon.ammoInMag,
      magazineSize: PHANTOM_SMG2_VERIFIED.magazineSize,
      reserveAmmo: this.weapon.reserveAmmo,
      fireMode: this.weapon.fireMode,
      effectiveIntervalMs: getEffectiveFireIntervalMs(this.weapon, this.config),
      isReloading: this.weapon.isReloading,
      reloadProgress: this.weapon.isReloading
        ? Math.max(0, Math.min(1, 1 - this.weapon.reloadRemainingMs / dur))
        : 0,
      skillActive: this.weapon.skillActive,
      skillRemainingSec: Math.max(0, this.weapon.skillRemainingMs / 1000),
      skillCooldownSec: Math.max(0, this.weapon.skillCooldownRemainingMs / 1000),
      isAiming: this.adsHeld,
      spreadPx: Math.round(6 + spreadRad * 460),
      pointerLocked: this.pointerLocked,
      muted: this.sound.isMuted(),
      stats: {...this.stats},
      accuracyPct: computeAccuracyPct(this.stats),
      hitMarkerKind: this.hitMarkerKind,
      lastEventLabel: this.lastEventLabel,
      assetSource: this.assetSource,
      assetStatus: this.assetStatus,
      assetError: this.assetError,
      assetPackInfo: this.assetPackInfo,
      vfxStatus: this.vfx.getStatus(),
      dualWieldActive: this.weapon.skillActive,
      hasLeftMesh: this.leftRig.source === 'obj_pack',
      playerX: this.playerX,
      playerZ: this.playerZ,
    });
  }

  public dispose(): void {
    this.disposed = true;
    if (this.isTimeoutId) {
      window.clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    this.resizeObserver.disconnect();
    this.unbindEvents();
    document.exitPointerLock?.();
    this.vfx.dispose();
    this.leftRig.dispose();
    this.rig.dispose();
    this.sceneBundle.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
