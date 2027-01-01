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
import {
  BOSS_ARENA_RADIUS,
  BossAttackState,
  BossCombatStats,
  BossEntityState,
  BossHitZone,
  BossPhase,
  CritTier,
  FloatingDamageItem,
  PlayerSurvivalState,
  ProjectedDamageNumber,
  activateCritBuff,
  activateEmpPulse,
  activateMedkit,
  activateShieldBoost,
  applyDamageToBoss,
  applyDamageToPlayer,
  computeBossHitDamage,
  createBossCombatStats,
  createBossState,
  createPlayerSurvivalState,
  formatFloatingDamageParts,
  resolveArenaPlayerMovement,
  stepBossAi,
  triggerBossStagger,
  updatePlayerSurvival,
} from '../boss/bossLogic';
import {BossArenaBundle, buildBossArenaScene} from '../boss/bossArenaBuilder';
import {
  EnemyEntityState,
  EnemyKind,
  RogueliteModifiers,
  StageWaveConfig,
  TOTAL_STAGES,
  UPGRADE_CARDS,
  UpgradeCardDef,
  buildStageEnemyQueue,
  createDefaultModifiers,
  createEnemyEntity,
  getStageConfig,
  rollCardDraft,
  stepEnemyAi,
} from '../boss/rogueliteData';
import {
  EnemyRigFactory,
  EnemyRigVisual,
  getEnemyKindColor,
} from '../boss/enemyRigBuilder';

export type EngineMode = 'title' | 'playing' | 'paused';
export type ArenaMode = 'boss' | 'range';
export type RogueliteRunPhase = 'playing' | 'draft' | 'victory' | 'defeat';

export interface RogueliteHudSnapshot {
  stage: number;
  totalStages: number;
  sectorName: string;
  stageTitle: string;
  isBossStage: boolean;
  runPhase: RogueliteRunPhase;
  enemiesRemaining: number;
  enemiesTotalInStage: number;
  normalAlive: number;
  eliteAlive: number;
  enemiesKilledTotal: number;
  elitesKilledTotal: number;
  cardsPickedCount: number;
  pickedCardNames: string[];
  draftCards: UpgradeCardDef[];
  rerollsRemaining: number;
  arenaRadius: number;
}

export interface BossHudSnapshot {
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  phase: BossPhase;
  attackState: BossAttackState;
  enraged: boolean;
  staggered: boolean;
  player: PlayerSurvivalState;
  stats: BossCombatStats;
  dps: number;
  critRatePct: number;
}

export interface HudSnapshot {
  arenaMode: ArenaMode;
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
  skillOrbShots: number;
  skillOrbShotsRequired: number;
  skillShotsFired: number;
  skillAmmoLimit: number;
  isAiming: boolean;
  spreadPx: number;
  pointerLocked: boolean;
  muted: boolean;
  stats: RangeStats;
  accuracyPct: number;
  hitMarkerKind: 'none' | 'body' | 'head' | 'crit' | 'kill';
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
  bossHud: BossHudSnapshot | null;
  rogueliteHud: RogueliteHudSnapshot | null;
  floatingDamages: ProjectedDamageNumber[];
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
const _projVec = new THREE.Vector3();
const _bossMuzzleWorld = new THREE.Vector3();

interface ActiveEnemyInstance {
  state: EnemyEntityState;
  visual: EnemyRigVisual;
}

interface PooledBossPlasmaOrb {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
}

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
  private arenaMode: ArenaMode;
  private sceneBundle: RangeSceneBundle | null = null;
  private bossArena: BossArenaBundle | null = null;
  private bossState: BossEntityState = createBossState(1);
  private playerSurvival: PlayerSurvivalState = createPlayerSurvivalState();
  private bossStats: BossCombatStats = createBossCombatStats(0);
  private bossHitMeshes: THREE.Object3D[] = [];
  private envMeshes: THREE.Object3D[] = [];
  private bossPlasmaOrbs: PooledBossPlasmaOrb[] = [];
  private bossOrbCursor = 0;

  // Roguelite 30-stage & enemies state
  private currentStage = 1;
  private stageConfig: StageWaveConfig = getStageConfig(1);
  private runPhase: RogueliteRunPhase = 'playing';
  private rogueliteMods: RogueliteModifiers = createDefaultModifiers();
  private pickedCardCounts = new Map<string, number>();
  private pickedCardNames: string[] = [];
  private draftCards: UpgradeCardDef[] = [];
  private rerollsRemaining = 2;
  private enemyQueue: EnemyKind[] = [];
  private stageEnemiesTotal = 0;
  private enemySpawnCooldownSec = 0;
  private activeEnemies: ActiveEnemyInstance[] = [];
  private enemyHitMeshes: THREE.Object3D[] = [];
  private enemyRigFactory: EnemyRigFactory | null = null;
  private nextEnemyId = 1;
  private enemiesKilledTotal = 0;
  private elitesKilledTotal = 0;
  private baseWeaponConfig: PhantomPrototypeConfig = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG};

  private floatingDamageItems: FloatingDamageItem[] = [];
  private nextDamageId = 1;
  private damageLayerEl: HTMLDivElement | null = null;
  private damageDomPool: Array<{
    root: HTMLDivElement;
    aura: HTMLSpanElement;
    ring: HTMLSpanElement;
    sparks: HTMLSpanElement[];
    critIcon: HTMLSpanElement;
    superIcon: HTMLSpanElement;
    num: HTMLSpanElement;
    unit: HTMLSpanElement;
    cachedKey: string;
  }> = [];
  private sound: RangeSoundEngine;
  private rig: PhantomViewModelRig;
  private leftRig: PhantomViewModelRig;
  private raycaster = new THREE.Raycaster();

  // VFX adapter (decoded XML configs + extracted PNG sprites + pooled particles)
  private vfx: PhantomVfxAdapter;
  private orbCollisionMeshes: THREE.Object3D[] = [];
  private nextDualHand: EffectHand = 'right';
  private skillOrbChargeShots = 0;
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
  private hitMarkerKind: 'none' | 'body' | 'head' | 'crit' | 'kill' = 'none';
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
    arenaMode: ArenaMode = 'boss',
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.mode = initialMode;
    this.arenaMode = arenaMode;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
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
    this.initDamageDomPool(container);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, width / height, 0.02, 220);
    this.scene.add(this.camera);

    if (this.arenaMode === 'boss') {
      this.playerX = 0;
      this.playerZ = 22.0;
      this.yaw = 0;
      this.pitch = 0.04;
      this.enemyRigFactory = new EnemyRigFactory();
      this.bossArena = buildBossArenaScene(
        this.scene,
        this.renderer,
        this.bossState,
        this.isSoftwareGl,
      );
      this.bossHitMeshes = this.bossArena.hitMeshes;
      this.envMeshes = this.bossArena.environmentMeshes;
      this.initBossPlasmaPool();
      if (this.mode === 'title') {
        this.bossArena.bossRig.root.visible = true;
      }
    } else {
      this.sceneBundle = buildFiringRangeScene(
        this.scene,
        this.renderer,
        this.targets,
        this.isSoftwareGl,
      );
      this.envMeshes = this.sceneBundle.environmentMeshes;
    }

    this.sound = new RangeSoundEngine();

    // Build procedural right & left viewmodels immediately so there is zero wait
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.rig = buildProceduralPhantomViewModel(maxAniso);
    this.leftRig = buildProceduralPhantomViewModel(maxAniso);
    this.attachRigToCamera(this.rig);
    this.attachLeftRigToCamera(this.leftRig);
    this.leftRig.root.visible = false; // Normal mode shows ONLY right-hand gun

    this.orbCollisionMeshes =
      this.arenaMode === 'boss'
        ? [...this.envMeshes, ...this.bossHitMeshes]
        : [...(this.sceneBundle?.environmentMeshes ?? []), ...(this.sceneBundle?.hitMeshes ?? [])];

    this.vfx = new PhantomVfxAdapter(
      this.scene,
      this.rig.muzzlePoint,
      this.leftRig.muzzlePoint,
      maxAniso,
      () => {
        this.hudDirty = true;
      },
    );

    if (this.arenaMode === 'boss' && this.mode !== 'title') {
      this.startRogueliteStage(1, true, false);
    }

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
    rig.root.position.set(0.28, -0.23, -0.25);
    this.camera.add(rig.root);
    if (this.vfx) {
      this.vfx.attachMuzzleParent(rig.muzzlePoint);
    }
  }

  private attachLeftRigToCamera(rig: PhantomViewModelRig): void {
    rig.root.position.set(-0.3, -0.23, -0.25);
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

    if (this.mode === 'playing') {
      // Face cleanly downrange / toward Boss on fresh entry from title
      if (document.body.dataset.state === 'title') {
        this.yaw = 0;
        this.pitch = this.arenaMode === 'boss' ? 0.06 : -0.015;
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
    this.baseWeaponConfig = {...this.baseWeaponConfig, ...partial};
    this.syncEffectiveWeaponConfig();
    this.hudDirty = true;
    this.emitHud(true);
  }

  public resetPrototypeConfig(): void {
    this.baseWeaponConfig = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG};
    this.syncEffectiveWeaponConfig();
    this.lastEventLabel = 'Đã đặt lại thông số prototype';
    this.hudDirty = true;
    this.emitHud(true);
  }

  private syncEffectiveWeaponConfig(): void {
    const m = this.rogueliteMods;
    const base = this.baseWeaponConfig;
    this.config = {
      ...base,
      reloadDurationMs: Math.max(450, Math.round(base.reloadDurationMs * m.reloadDurationMult)),
      skillDurationMs: Math.round(base.skillDurationMs + m.skillDurationAddSec * 1000),
      skillCooldownMs: Math.max(4000, Math.round(base.skillCooldownMs * m.skillCooldownMult)),
      skillAmmoLimit: Math.max(100, Math.round(base.skillAmmoLimit + m.skillAmmoLimitAdd)),
      skillOrbShotsRequired: Math.max(4, Math.round(base.skillOrbShotsRequired + m.orbShotsRequiredDelta)),
      bonusMagSize: m.magSizeAdd,
      bonusFireRateMult: m.fireRateMult,
    };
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

  private detonateOrbAt(position: THREE.Vector3): void {
    const extraRadius = this.arenaMode === 'boss' ? this.rogueliteMods.orbRadiusAdd : 0;
    this.vfx.detonateElectricBallAt(position, this.handleOrbExplosion, extraRadius);
    this.gunKickZ = Math.min(0.095, this.gunKickZ + 0.045);
    this.gunKickPitch = Math.min(0.16, this.gunKickPitch + 0.05);
    if (this.weapon.skillActive) {
      this.leftGunKickZ = Math.min(0.095, this.leftGunKickZ + 0.045);
      this.leftGunKickPitch = Math.min(0.16, this.leftGunKickPitch + 0.05);
    }
  }

  private initBossPlasmaPool(): void {
    const geo = new THREE.SphereGeometry(0.4, 10, 10);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({color: 0xff4b2b});
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.bossPlasmaOrbs.push({
        mesh,
        mat,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        damage: 12000,
      });
    }
  }

  private clearActiveEnemies(): void {
    for (const inst of this.activeEnemies) {
      this.scene.remove(inst.visual.root);
    }
    this.activeEnemies = [];
    this.enemyHitMeshes = [];
  }

  private rebuildEnemyHitMeshes(): void {
    const list: THREE.Object3D[] = [];
    for (const inst of this.activeEnemies) {
      if (!inst.state.alive) continue;
      for (const m of inst.visual.hitMeshes) list.push(m);
    }
    this.enemyHitMeshes = list;
  }

  private spawnEnemyFromKind(kind: EnemyKind): void {
    if (!this.enemyRigFactory) return;
    // Pick a spawn position along the expanded perimeter far enough from the player
    let sx = 0;
    let sz = -24;
    for (let tries = 0; tries < 12; tries++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 20 + Math.random() * 19;
      sx = Math.cos(angle) * dist;
      sz = Math.sin(angle) * dist;
      if (Math.hypot(sx - this.playerX, sz - this.playerZ) >= 16) break;
    }
    const state = createEnemyEntity(
      this.nextEnemyId++,
      kind,
      sx,
      sz,
      this.stageConfig,
    );
    const visual = this.enemyRigFactory.create(state);
    visual.root.position.set(state.x, state.y, state.z);
    this.scene.add(visual.root);
    this.activeEnemies.push({state, visual});
    for (const m of visual.hitMeshes) this.enemyHitMeshes.push(m);
  }

  private startRogueliteStage(stageNum: number, resetPos = false, shouldEmit = true): void {
    this.currentStage = Math.max(1, Math.min(TOTAL_STAGES, stageNum));
    this.stageConfig = getStageConfig(this.currentStage);
    this.runPhase = 'playing';
    this.clearActiveEnemies();
    this.floatingDamageItems.length = 0;
    for (const o of this.bossPlasmaOrbs) {
      o.life = 0;
      o.mesh.visible = false;
    }
    this.enemyQueue = buildStageEnemyQueue(this.stageConfig);
    this.stageEnemiesTotal =
      this.enemyQueue.length + (this.stageConfig.isBossStage ? 1 : 0);
    this.enemySpawnCooldownSec = 0.25;

    if (this.bossArena) {
      if (this.stageConfig.isBossStage) {
        const bLv = this.stageConfig.bossLevel ?? 1;
        this.bossState = createBossState(bLv);
        this.bossState.z = -12;
        this.bossArena.bossRig.root.visible = true;
        this.bossArena.bossLight.visible = true;
      } else {
        this.bossState = createBossState(1);
        this.bossState.attackState = 'defeated';
        this.bossState.hp = 0;
        this.bossArena.bossRig.root.visible = false;
        this.bossArena.bossLight.visible = false;
        this.bossArena.slamWarningRing.visible = false;
        this.bossArena.slamWarningFill.visible = false;
      }
    }

    if (resetPos) {
      this.playerX = 0;
      this.playerZ = 22.0;
      this.yaw = 0;
      this.pitch = 0.04;
    }

    // Spawn initial batch immediately so the room is alive right away
    const initialCount = this.stageConfig.isBossStage ? 3 : 5;
    for (let i = 0; i < initialCount && this.enemyQueue.length > 0; i++) {
      const nextKind = this.enemyQueue.shift()!;
      this.spawnEnemyFromKind(nextKind);
    }

    this.lastEventLabel = this.stageConfig.isBossStage
      ? `Màn ${this.currentStage}/${TOTAL_STAGES} · BOSS ${this.bossState.name}`
      : `Màn ${this.currentStage}/${TOTAL_STAGES} · ${this.stageConfig.sectorName}`;
    this.hudDirty = true;
    if (shouldEmit) {
      this.emitHud(true);
    }
  }

  private checkStageClear(): void {
    if (this.arenaMode !== 'boss' || this.runPhase !== 'playing') return;
    const bossAlive =
      this.stageConfig.isBossStage && this.bossState.attackState !== 'defeated';
    const enemiesAlive = this.activeEnemies.some((e) => e.state.alive);
    if (bossAlive || enemiesAlive || this.enemyQueue.length > 0) return;

    if (this.currentStage >= TOTAL_STAGES) {
      this.runPhase = 'victory';
      document.exitPointerLock?.();
      this.clearHeldInputs();
      this.sound.playBossDefeat();
      this.lastEventLabel = 'CHIẾN THẮNG! Đã chinh phục cả 30 màn đấu trường!';
    } else {
      // Bonus reroll on Boss clear
      if (this.stageConfig.isBossStage) {
        this.rerollsRemaining += 1;
      }
      this.draftCards = rollCardDraft(this.currentStage, this.pickedCardCounts, 3);
      this.runPhase = 'draft';
      document.exitPointerLock?.();
      this.clearHeldInputs();
      this.sound.playSkillActivate();
      this.lastEventLabel = `Hoàn thành Màn ${this.currentStage} · Chọn 1 thẻ nâng cấp [1/2/3]`;
    }
    this.hudDirty = true;
    this.emitHud(true);
  }

  public pickUpgradeCard(cardId: string): void {
    if (this.runPhase !== 'draft') return;
    const card =
      this.draftCards.find((c) => c.id === cardId) ??
      UPGRADE_CARDS.find((c) => c.id === cardId);
    if (!card) return;

    card.apply(this.rogueliteMods);
    this.pickedCardCounts.set(card.id, (this.pickedCardCounts.get(card.id) ?? 0) + 1);
    this.pickedCardNames.push(card.name);
    this.syncEffectiveWeaponConfig();

    const p = this.playerSurvival;
    const b = card.instantBonus;
    if (b) {
      if (b.maxHpAdd) {
        p.maxHp += b.maxHpAdd;
      }
      if (b.healHp) {
        p.hp = Math.min(p.maxHp, p.hp + b.healHp);
      }
      if (b.maxShieldAdd) {
        p.maxShield += b.maxShieldAdd;
      }
      if (b.fillShield) {
        p.shield = p.maxShield;
      }
      if (b.refillAmmo) {
        this.weapon.ammoInMag = PHANTOM_SMG2_VERIFIED.magazineSize + this.rogueliteMods.magSizeAdd;
        this.weapon.reserveAmmo =
          PHANTOM_SMG2_VERIFIED.reserveAmmo + this.rogueliteMods.reserveAmmoAdd;
        this.weapon.isReloading = false;
      }
      if (b.critChargesAdd) p.critBuffCharges += b.critChargesAdd;
      if (b.medkitChargesAdd) p.medkitCharges += b.medkitChargesAdd;
      if (b.shieldChargesAdd) p.shieldBoostCharges += b.shieldChargesAdd;
      if (b.rerollsAdd) this.rerollsRemaining += b.rerollsAdd;
    }

    // Small breathing recovery after clearing a stage
    p.hp = Math.min(p.maxHp, p.hp + Math.round((p.maxHp - p.hp) * 0.25));
    p.shield = Math.min(p.maxShield, p.shield + Math.round(p.maxShield * 0.35));
    this.weapon.reserveAmmo = Math.max(
      this.weapon.reserveAmmo,
      PHANTOM_SMG2_VERIFIED.reserveAmmo + this.rogueliteMods.reserveAmmoAdd,
    );

    this.sound.playHeal();
    this.draftCards = [];
    this.startRogueliteStage(this.currentStage + 1, false);
  }

  public rerollDraftCards(): void {
    if (this.runPhase !== 'draft' || this.rerollsRemaining <= 0) return;
    this.rerollsRemaining -= 1;
    this.draftCards = rollCardDraft(this.currentStage, this.pickedCardCounts, 3);
    this.sound.playModeSwitch();
    this.hudDirty = true;
    this.emitHud(true);
  }

  public restartRogueliteRun(): void {
    if (this.arenaMode !== 'boss') return;
    this.rogueliteMods = createDefaultModifiers();
    this.pickedCardCounts.clear();
    this.pickedCardNames = [];
    this.draftCards = [];
    this.rerollsRemaining = 2;
    this.enemiesKilledTotal = 0;
    this.elitesKilledTotal = 0;
    this.playerSurvival = createPlayerSurvivalState();
    this.bossStats = createBossCombatStats(0);
    this.syncEffectiveWeaponConfig();
    resetPhantomWeapon(this.weapon, performance.now());
    this.vfx.playSkillEnd();
    this.leftRig.root.visible = false;
    this.skillOrbChargeShots = 0;
    this.startRogueliteStage(1, true);
  }

  private initDamageDomPool(container: HTMLElement): void {
    const layer = document.createElement('div');
    layer.style.position = 'absolute';
    layer.style.inset = '0';
    layer.style.pointerEvents = 'none';
    layer.style.overflow = 'hidden';
    layer.style.zIndex = '12';
    layer.setAttribute('aria-hidden', 'true');
    container.appendChild(layer);
    this.damageLayerEl = layer;

    const sparkSvg = (fill: string, size: number) =>
      `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none">` +
      `<path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4L12 0Z" fill="${fill}"/>` +
      `</svg>`;

    for (let i = 0; i < 18; i++) {
      const root = document.createElement('div');
      root.style.position = 'absolute';
      root.style.left = '0';
      root.style.top = '0';
      root.style.display = 'none';
      root.style.flexDirection = 'row';
      root.style.alignItems = 'center';
      root.style.gap = '5px';
      root.style.lineHeight = '1';
      root.style.willChange = 'transform, opacity';
      root.style.userSelect = 'none';
      root.style.whiteSpace = 'nowrap';
      root.style.pointerEvents = 'none';

      // Back-glow radial aura (for Red Crit & Purple Over-Crit)
      const aura = document.createElement('span');
      aura.style.position = 'absolute';
      aura.style.left = '50%';
      aura.style.top = '50%';
      aura.style.width = '180px';
      aura.style.height = '96px';
      aura.style.transform = 'translate(-50%, -50%) scale(1)';
      aura.style.borderRadius = '999px';
      aura.style.pointerEvents = 'none';
      aura.style.zIndex = '-2';
      aura.style.display = 'none';
      aura.style.willChange = 'transform, opacity';

      // Expanding shockwave ring (bursts outward on spawn)
      const ring = document.createElement('span');
      ring.style.position = 'absolute';
      ring.style.left = '50%';
      ring.style.top = '50%';
      ring.style.width = '78px';
      ring.style.height = '78px';
      ring.style.transform = 'translate(-50%, -50%) scale(0.4)';
      ring.style.borderRadius = '50%';
      ring.style.pointerEvents = 'none';
      ring.style.zIndex = '-1';
      ring.style.display = 'none';
      ring.style.willChange = 'transform, opacity';

      // 3 crisp diamond sparkle accents for Purple Over-Crit
      const sparks: HTMLSpanElement[] = [];
      const sparkConfigs = [
        {fill: '#fef0ff', size: 18},
        {fill: '#e879f9', size: 14},
        {fill: '#c084fc', size: 15},
      ];
      for (const cfg of sparkConfigs) {
        const sp = document.createElement('span');
        sp.style.position = 'absolute';
        sp.style.left = '50%';
        sp.style.top = '50%';
        sp.style.width = `${cfg.size}px`;
        sp.style.height = `${cfg.size}px`;
        sp.style.display = 'none';
        sp.style.pointerEvents = 'none';
        sp.style.zIndex = '2';
        sp.style.willChange = 'transform, opacity';
        sp.innerHTML = sparkSvg(cfg.fill, cfg.size);
        sparks.push(sp);
        root.appendChild(sp);
      }

      // Custom SVG Icon 1: Rich Crimson Crit Starburst (<= 100% crit chance)
      const critIcon = document.createElement('span');
      critIcon.style.display = 'none';
      critIcon.style.width = '36px';
      critIcon.style.height = '36px';
      critIcon.style.flexShrink = '0';
      critIcon.style.willChange = 'transform';
      critIcon.innerHTML =
        '<svg viewBox="0 0 32 32" width="36" height="36" fill="none">' +
        '<path d="M16 1L19.8 10.6L30 7L23 15.6L31 22L20.2 21.6L16 31L11.8 21.6L1 22L9 15.6L2 7L12.2 10.6L16 1Z" fill="#ff172e" stroke="#2a0206" stroke-width="1.8" stroke-linejoin="round"/>' +
        '<path d="M16 7.4L18.4 13.6L24.5 14.5L19.6 17.8L20.5 23L16 19.6L11.5 23L12.4 17.8L7.5 14.5L13.6 13.6L16 7.4Z" fill="#ffdd55" stroke="#7f0713" stroke-width="0.9" stroke-linejoin="round"/>' +
        '<circle cx="16" cy="16" r="2.6" fill="#fff7d6"/>' +
        '</svg>';

      // Custom SVG Icon 2: Electric Violet Super-Crit Crown Bolt (> 100% crit chance)
      const superIcon = document.createElement('span');
      superIcon.style.display = 'none';
      superIcon.style.width = '48px';
      superIcon.style.height = '48px';
      superIcon.style.flexShrink = '0';
      superIcon.style.willChange = 'transform';
      superIcon.innerHTML =
        '<svg viewBox="0 0 40 40" width="48" height="48" fill="none">' +
        '<path d="M20 1L24.8 12.2L37 7.5L29.6 18.6L38.5 26.8L26 26.2L20 39L14 26.2L1.5 26.8L10.4 18.6L3 7.5L15.2 12.2L20 1Z" fill="#c026d3" stroke="#1e0533" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M20 6L23.5 14.5L32.5 12.8L26.8 19.8L31.5 26.2L23 25L20 33.5L17 25L8.5 26.2L13.2 19.8L7.5 12.8L16.5 14.5L20 6Z" fill="#e879f9" stroke="#581c87" stroke-width="0.9" stroke-linejoin="round"/>' +
        '<path d="M22.2 8.5L13.6 21.5H19.8L17.4 31.5L26.8 18H20.4L22.2 8.5Z" fill="#fff5ff" stroke="#7e22ce" stroke-width="1" stroke-linejoin="round"/>' +
        '</svg>';

      const textWrap = document.createElement('div');
      textWrap.style.display = 'inline-flex';
      textWrap.style.alignItems = 'baseline';
      textWrap.style.transform = 'skewX(-11deg)';
      textWrap.style.gap = '3px';

      const num = document.createElement('span');
      num.style.fontFamily = 'var(--font-display)';
      num.style.fontWeight = '900';
      num.style.fontVariantNumeric = 'tabular-nums';
      num.style.letterSpacing = '-0.025em';

      const unit = document.createElement('span');
      unit.style.fontFamily = 'var(--font-display)';
      unit.style.fontWeight = '800';
      unit.style.letterSpacing = '0.015em';

      textWrap.appendChild(num);
      textWrap.appendChild(unit);
      root.appendChild(aura);
      root.appendChild(ring);
      root.appendChild(critIcon);
      root.appendChild(superIcon);
      root.appendChild(textWrap);
      layer.appendChild(root);
      this.damageDomPool.push({
        root,
        aura,
        ring,
        sparks,
        critIcon,
        superIcon,
        num,
        unit,
        cachedKey: '',
      });
    }
  }

  private renderDamageDomPool(): void {
    const pool = this.damageDomPool;
    if (pool.length === 0) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const items = this.floatingDamageItems;

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (i >= items.length || this.mode !== 'playing') {
        if (slot.root.style.display !== 'none') slot.root.style.display = 'none';
        continue;
      }
      const item = items[i];
      _projVec.set(item.worldX, item.worldY, item.worldZ);
      _projVec.project(this.camera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        slot.root.style.display = 'none';
        continue;
      }
      const px = (_projVec.x * 0.5 + 0.5) * w;
      const py = (-_projVec.y * 0.5 + 0.5) * h;
      const t = item.ageSec / item.maxAgeSec;
      const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);

      // Punchier slam-pop curve for big impactful numbers
      let pop = 1;
      if (item.critTier === 2) {
        if (t < 0.12) pop = 1.72 - (t / 0.12) * 0.72;
        else if (t < 0.22) pop = 1 + Math.sin(((t - 0.12) / 0.1) * Math.PI) * 0.12;
      } else if (item.critTier === 1) {
        pop = t < 0.13 ? 1.5 - (t / 0.13) * 0.5 : 1;
      } else {
        pop = t < 0.12 ? 1.32 - (t / 0.12) * 0.32 : 1;
      }

      const baseScale =
        item.critTier === 2
          ? 1.2
          : item.critTier === 1
            ? 1.12
            : item.isOrb
              ? 1.14
              : item.isWeakpoint
                ? 1.06
                : 0.98;
      const scale = baseScale * pop;

      slot.root.style.display = 'flex';
      slot.root.style.opacity = alpha.toFixed(2);
      slot.root.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;

      const parts = formatFloatingDamageParts(item.amount);
      slot.num.textContent = parts.main;
      if (parts.unit) {
        slot.unit.style.display = 'inline';
        slot.unit.textContent = parts.unit;
      } else {
        slot.unit.style.display = 'none';
      }

      const styleKey = `${item.critTier}:${item.isOrb ? 1 : 0}:${item.isWeakpoint ? 1 : 0}`;
      if (slot.cachedKey !== styleKey) {
        slot.cachedKey = styleKey;
        if (item.critTier === 2) {
          // Purple Over-Crit (> 100% crit chance)
          slot.root.style.zIndex = '30';
          slot.critIcon.style.display = 'none';
          slot.superIcon.style.display = 'inline-flex';
          slot.num.style.fontSize = '54px';
          slot.unit.style.fontSize = '27px';
          slot.num.style.color = '#fae8ff';
          slot.unit.style.color = '#e879f9';
          slot.num.style.setProperty('-webkit-text-stroke', '2.5px #220336');
          slot.unit.style.setProperty('-webkit-text-stroke', '1.6px #220336');
          slot.num.style.textShadow =
            '0 3.5px 0 #26033d, 0 0 12px rgba(240, 171, 252, 0.98), 0 0 26px rgba(192, 38, 211, 0.95), 0 0 44px rgba(126, 34, 206, 0.85)';
          slot.unit.style.textShadow =
            '0 2.5px 0 #26033d, 0 0 12px rgba(217, 70, 239, 0.95), 0 0 24px rgba(147, 51, 234, 0.8)';
          slot.aura.style.display = 'block';
          slot.aura.style.width = '230px';
          slot.aura.style.height = '112px';
          slot.aura.style.background =
            'radial-gradient(ellipse at center, rgba(232, 121, 249, 0.62) 0%, rgba(168, 85, 247, 0.36) 44%, rgba(88, 28, 135, 0.08) 70%, transparent 84%)';
          slot.ring.style.display = 'block';
          slot.ring.style.width = '92px';
          slot.ring.style.height = '92px';
          slot.ring.style.border = '3px solid rgba(245, 208, 254, 0.95)';
          slot.ring.style.boxShadow =
            '0 0 18px rgba(217, 70, 239, 0.95), inset 0 0 12px rgba(168, 85, 247, 0.65)';
          for (const sp of slot.sparks) sp.style.display = 'inline-flex';
        } else if (item.critTier === 1) {
          // Deep Scarlet Red Crit (<= 100% crit chance)
          slot.root.style.zIndex = '20';
          slot.critIcon.style.display = 'inline-flex';
          slot.superIcon.style.display = 'none';
          slot.num.style.fontSize = '44px';
          slot.unit.style.fontSize = '22px';
          slot.num.style.color = '#ff172e';
          slot.unit.style.color = '#ff9aa4';
          slot.num.style.setProperty('-webkit-text-stroke', '2.3px #280206');
          slot.unit.style.setProperty('-webkit-text-stroke', '1.4px #280206');
          slot.num.style.textShadow =
            '0 3px 0 #3a0208, 0 0 12px rgba(255, 24, 48, 0.92), 0 0 24px rgba(210, 12, 32, 0.62)';
          slot.unit.style.textShadow =
            '0 2px 0 #3a0208, 0 0 10px rgba(255, 36, 58, 0.8)';
          slot.aura.style.display = 'block';
          slot.aura.style.width = '184px';
          slot.aura.style.height = '86px';
          slot.aura.style.background =
            'radial-gradient(ellipse at center, rgba(255, 24, 48, 0.44) 0%, rgba(185, 10, 28, 0.18) 52%, transparent 78%)';
          slot.ring.style.display = 'block';
          slot.ring.style.width = '70px';
          slot.ring.style.height = '70px';
          slot.ring.style.border = '2.5px solid rgba(255, 92, 108, 0.88)';
          slot.ring.style.boxShadow = '0 0 12px rgba(255, 24, 48, 0.78)';
          for (const sp of slot.sparks) sp.style.display = 'none';
        } else {
          // Bold Golden Yellow Normal Damage
          slot.root.style.zIndex = '10';
          slot.critIcon.style.display = 'none';
          slot.superIcon.style.display = 'none';
          slot.num.style.fontSize = item.isOrb ? '40px' : item.isWeakpoint ? '38px' : '34px';
          slot.unit.style.fontSize = item.isOrb ? '21px' : '18px';
          slot.num.style.color = '#ffe03b';
          slot.unit.style.color = '#fff3ad';
          slot.num.style.setProperty('-webkit-text-stroke', '2px rgba(18, 10, 2, 0.96)');
          slot.unit.style.setProperty('-webkit-text-stroke', '1.2px rgba(18, 10, 2, 0.96)');
          slot.num.style.textShadow =
            '0 3px 0 rgba(18, 10, 2, 0.95), 0 0 10px rgba(255, 198, 28, 0.45)';
          slot.unit.style.textShadow = '0 2px 0 rgba(18, 10, 2, 0.95)';
          slot.aura.style.display = 'none';
          slot.ring.style.display = 'none';
          for (const sp of slot.sparks) sp.style.display = 'none';
        }
      }

      // Per-frame animated VFX for Purple Over-Crit & Red Crit
      if (item.critTier === 2) {
        const pulse = 0.88 + Math.sin(item.ageSec * 22) * 0.16;
        const auraOpacity = t < 0.1 ? 1 : Math.max(0, 1 - t * 0.85);
        slot.aura.style.opacity = auraOpacity.toFixed(2);
        slot.aura.style.transform = `translate(-50%, -50%) scale(${(pulse * (1 + t * 0.25)).toFixed(2)})`;

        if (t < 0.44) {
          const rt = t / 0.44;
          const rScale = 0.45 + rt * 1.95;
          slot.ring.style.opacity = ((1 - rt) * 0.95).toFixed(2);
          slot.ring.style.transform = `translate(-50%, -50%) scale(${rScale.toFixed(2)})`;
        } else {
          slot.ring.style.opacity = '0';
        }

        const iconRot = Math.sin(item.ageSec * 16) * 10;
        const iconScale = t < 0.18 ? 1.28 - (t / 0.18) * 0.28 : 1;
        slot.superIcon.style.transform = `rotate(${iconRot.toFixed(1)}deg) scale(${iconScale.toFixed(2)})`;

        // 3 diamond sparks flaring diagonally out from the purple number
        const spAlpha = t < 0.1 ? t / 0.1 : Math.max(0, 1 - (t - 0.1) / 0.65);
        const spDist = 26 + Math.pow(Math.min(1, t * 1.35), 0.65) * 62;
        const sparkOffsets: Array<[number, number, number]> = [
          [-spDist * 1.18, -spDist * 0.56, item.ageSec * 150],
          [spDist * 1.14, -spDist * 0.48, -item.ageSec * 180],
          [spDist * 0.28, -spDist * 0.82, item.ageSec * 210],
        ];
        for (let s = 0; s < slot.sparks.length; s++) {
          const [sx, sy, srot] = sparkOffsets[s];
          const sScale = Math.max(0.2, 1.15 - t * 0.9);
          slot.sparks[s].style.opacity = spAlpha.toFixed(2);
          slot.sparks[s].style.transform = `translate(-50%, -50%) translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) rotate(${srot.toFixed(0)}deg) scale(${sScale.toFixed(2)})`;
        }
      } else if (item.critTier === 1) {
        const auraOpacity = Math.max(0, 0.92 - t * 0.92);
        slot.aura.style.opacity = auraOpacity.toFixed(2);
        slot.aura.style.transform = `translate(-50%, -50%) scale(${(1 + t * 0.18).toFixed(2)})`;

        if (t < 0.3) {
          const rt = t / 0.3;
          slot.ring.style.opacity = ((1 - rt) * 0.82).toFixed(2);
          slot.ring.style.transform = `translate(-50%, -50%) scale(${(0.5 + rt * 1.35).toFixed(2)})`;
        } else {
          slot.ring.style.opacity = '0';
        }

        const iconScale = t < 0.15 ? 1.24 - (t / 0.15) * 0.24 : 1;
        slot.critIcon.style.transform = `scale(${iconScale.toFixed(2)})`;
      }
    }
  }

  private spawnFloatingDamage(
    x: number,
    y: number,
    z: number,
    amount: number,
    critTier: CritTier,
    isWeakpoint: boolean,
    isOrb = false,
  ): void {
    const isCrit = critTier > 0;
    const spreadX = critTier === 2 ? 1.15 : isCrit ? 0.95 : 0.78;
    this.floatingDamageItems.push({
      id: this.nextDamageId++,
      worldX: x + (Math.random() - 0.5) * spreadX,
      worldY: y + (critTier === 2 ? 0.55 : 0.38),
      worldZ: z + (Math.random() - 0.5) * 0.35,
      amount,
      isCrit,
      critTier,
      isWeakpoint,
      isOrb,
      ageSec: 0,
      maxAgeSec: critTier === 2 ? 1.32 : isCrit || isOrb ? 1.05 : 0.78,
      driftX: (Math.random() - 0.5) * (critTier === 2 ? 1.1 : 0.9),
    });
    if (this.floatingDamageItems.length > 18) {
      this.floatingDamageItems.shift();
    }
  }

  public triggerCritBuff(): void {
    if (this.arenaMode !== 'boss') return;
    if (activateCritBuff(this.playerSurvival)) {
      this.sound.playSkillActivate();
      this.lastEventLabel = 'Kích hoạt Đạn Bạo Kích (+30% Chí mạng, +35% Sát thương · 8s)';
      this.hudDirty = true;
    }
  }

  public triggerMedkit(): void {
    if (this.arenaMode !== 'boss') return;
    if (activateMedkit(this.playerSurvival)) {
      this.sound.playHeal();
      this.lastEventLabel = 'Dùng Hộp Cứu Thương (+85,000 HP · +45,000 Giáp)';
      this.hudDirty = true;
    }
  }

  public triggerShieldBoost(): void {
    if (this.arenaMode !== 'boss') return;
    if (activateShieldBoost(this.playerSurvival)) {
      this.sound.playHeal();
      this.lastEventLabel = 'Kích hoạt Giáp Năng Lượng (Đầy giáp · giảm 55% sát thương)';
      this.hudDirty = true;
    }
  }

  public triggerEmpPulse(): void {
    if (this.arenaMode !== 'boss' || !this.bossArena || this.runPhase !== 'playing') return;
    const bossRef =
      this.stageConfig.isBossStage && this.bossState.attackState !== 'defeated'
        ? this.bossState
        : null;
    if (activateEmpPulse(this.playerSurvival, bossRef, this.rogueliteMods.empCooldownMult)) {
      this.sound.playEmpPulse();
      const targetPos = bossRef
        ? _hitPoint.set(bossRef.x, 4.2, bossRef.z)
        : this.activeEnemies.find((e) => e.state.alive)
          ? (() => {
              const first = this.activeEnemies.find((e) => e.state.alive)!.state;
              return _hitPoint.set(first.x, 2.0, first.z);
            })()
          : _hitPoint.set(this.playerX, 2.0, this.playerZ - 10);

      this.vfx.detonateElectricBallAt(targetPos, undefined);
      const calc = computeBossHitDamage({
        baseDamage: this.config.baseDamage,
        headshotMultiplier: this.config.headshotMultiplier,
        zone: 'core',
        skillActive: this.weapon.skillActive,
        critBuffActive: this.playerSurvival.critBuffRemainingSec > 0,
        breakdownLevel: this.playerSurvival.breakdownLevel,
        bossStaggered: Boolean(bossRef && bossRef.attackState === 'staggered'),
        isOrb: true,
        damageMult: this.rogueliteMods.damageMult,
        critChanceAdd: this.rogueliteMods.critChanceAdd,
        critDamageAdd: this.rogueliteMods.critDamageAdd,
        weakpointMultAdd: this.rogueliteMods.weakpointMultAdd,
        orbDamageMult: this.rogueliteMods.orbDamageMult,
        breakdown3BonusMult: this.rogueliteMods.breakdown3BonusMult,
      });
      const empDmg = Math.round(calc.amount * 1.45);
      const staggerDur = 2.8 + this.rogueliteMods.empStaggerAddSec;

      if (bossRef) {
        const res = applyDamageToBoss(
          bossRef,
          this.playerSurvival,
          this.bossStats,
          empDmg,
          calc.isCrit,
          true,
          'core',
        );
        triggerBossStagger(bossRef, staggerDur);
        this.applyLifesteal(res.amount);
        this.spawnFloatingDamage(
          bossRef.x,
          4.6,
          bossRef.z + 1.2,
          res.amount,
          calc.critTier,
          true,
          true,
        );
        if (res.bossDefeated) {
          this.sound.playBossDefeat();
        }
      }

      // EMP also stuns & damages all enemies within wide range
      let hitEnemies = 0;
      for (const inst of this.activeEnemies) {
        if (!inst.state.alive) continue;
        const d = Math.hypot(inst.state.x - this.playerX, inst.state.z - this.playerZ);
        if (d <= 32) {
          inst.state.staggerSec = Math.max(inst.state.staggerSec, staggerDur);
          this.damageEnemyInstance(inst, Math.round(empDmg * 0.85), calc.critTier, true, true);
          hitEnemies += 1;
        }
      }
      if (hitEnemies > 0) this.rebuildEnemyHitMeshes();

      this.cameraTrauma = Math.min(0.65, this.cameraTrauma + 0.34);
      this.lastEventLabel = bossRef
        ? `Xung EMP làm choáng Boss${hitEnemies > 0 ? ` + ${hitEnemies} quái` : ''}!`
        : `Xung EMP quét ${hitEnemies} quái · Choáng ${staggerDur.toFixed(1)}s`;
      this.checkStageClear();
      this.hudDirty = true;
    }
  }

  public spawnNextBoss(advanceLevel = true): void {
    if (this.arenaMode !== 'boss') return;
    if (!advanceLevel) {
      this.restartRogueliteRun();
      return;
    }
    this.startRogueliteStage(Math.min(TOTAL_STAGES, this.currentStage + 1), false);
  }

  private applyLifesteal(dealtAmount: number): void {
    const ls = this.rogueliteMods.lifestealRatio;
    if (ls <= 0 || dealtAmount <= 0) return;
    const heal = Math.round(dealtAmount * ls);
    if (this.playerSurvival.hp < this.playerSurvival.maxHp) {
      this.playerSurvival.hp = Math.min(this.playerSurvival.maxHp, this.playerSurvival.hp + heal);
    } else {
      this.playerSurvival.shield = Math.min(
        this.playerSurvival.maxShield,
        this.playerSurvival.shield + Math.round(heal * 0.8),
      );
    }
  }

  private damageEnemyInstance(
    inst: ActiveEnemyInstance,
    amount: number,
    critTier: CritTier,
    isWeakpoint: boolean,
    isOrb = false,
  ): boolean {
    const isCrit = critTier > 0;
    const e = inst.state;
    if (!e.alive) return false;
    e.hp = Math.max(0, e.hp - amount);
    e.hitFlashSec = 0.09;

    this.bossStats.totalDamage += amount;
    this.bossStats.totalHits += 1;
    if (isCrit) {
      this.bossStats.critHits += 1;
      if (amount > this.bossStats.maxCritDamage) this.bossStats.maxCritDamage = amount;
    }
    if (isWeakpoint) this.bossStats.headCoreHits += 1;
    this.bossStats.comboCount += 1;
    this.bossStats.comboTimerSec = 3.2;

    this.playerSurvival.energy = Math.min(
      100,
      this.playerSurvival.energy + (isWeakpoint ? 2.2 : 1.1) * this.rogueliteMods.energyGainMult,
    );
    this.playerSurvival.rage = Math.min(
      100,
      this.playerSurvival.rage + (isCrit ? 2.8 : 1.2) * this.rogueliteMods.rageGainMult,
    );
    if (this.playerSurvival.rage >= 85) this.playerSurvival.breakdownLevel = 3;
    else if (this.playerSurvival.rage >= 45) this.playerSurvival.breakdownLevel = 2;
    else this.playerSurvival.breakdownLevel = 1;

    this.applyLifesteal(amount);
    this.spawnFloatingDamage(
      e.x,
      e.y + e.height * 0.72,
      e.z,
      amount,
      critTier,
      isWeakpoint,
      isOrb,
    );

    if (e.hp <= 0) {
      e.alive = false;
      this.scene.remove(inst.visual.root);
      this.enemiesKilledTotal += 1;
      if (e.isElite) this.elitesKilledTotal += 1;
      // Minor combat drop recovery on kill
      this.playerSurvival.shield = Math.min(
        this.playerSurvival.maxShield,
        this.playerSurvival.shield + (e.isElite ? 12000 : 4000),
      );
      this.playerSurvival.energy = Math.min(
        100,
        this.playerSurvival.energy + (e.isElite ? 10 : 4),
      );
      return true;
    }
    return false;
  }

  public triggerSecondaryOrb(_ignoreCooldown = false, _fromSkillLimit = false): void {
    this.camera.getWorldPosition(_rayOrigin);
    this.camera.getWorldDirection(_rayDir);
    this.raycaster.set(_rayOrigin, _rayDir);
    this.raycaster.near = 0.25;
    this.raycaster.far = 90;

    const hitPool =
      this.arenaMode === 'boss'
        ? this.bossHitMeshes
        : this.sceneBundle?.hitMeshes ?? [];
    const targetHits = this.raycaster.intersectObjects(hitPool, false);
    const envHits = this.raycaster.intersectObjects(this.envMeshes, false);
    const closestEnvDist = envHits[0]?.distance ?? Infinity;

    let hitPoint: THREE.Vector3 | null = null;
    for (const h of targetHits) {
      if (this.arenaMode === 'boss') {
        if (this.bossState.attackState !== 'defeated' && h.distance < closestEnvDist) {
          hitPoint = h.point;
          break;
        }
      } else {
        const tid = h.object.userData?.targetId as string | undefined;
        const tState = this.targets.find((x) => x.id === tid);
        if (!tState || tState.isDown) continue;
        if (h.distance < closestEnvDist) {
          hitPoint = h.point;
          break;
        }
      }
    }
    if (!hitPoint && envHits[0]) {
      hitPoint = envHits[0].point;
    }

    if (hitPoint) {
      _hitPoint.copy(hitPoint);
    } else if (this.arenaMode === 'boss') {
      _hitPoint.set(this.bossState.x, 3.8, this.bossState.z);
    } else {
      _hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, 14);
    }
    this.detonateOrbAt(_hitPoint);
    this.hudDirty = true;
  }

  public resetRange(): void {
    if (this.arenaMode === 'boss') {
      this.spawnNextBoss(false);
      return;
    }
    resetAllTargets(this.targets);
    resetPhantomWeapon(this.weapon, performance.now());
    this.vfx.playSkillEnd();
    this.leftRig.root.visible = false;
    this.nextDualHand = 'right';
    this.skillOrbChargeShots = 0;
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
    else if (code === 'KeyM') this.toggleMute();
    else if (code === 'KeyT') this.resetRange();
    else if (code === 'Digit1') {
      if (this.runPhase === 'draft' && this.draftCards[0]) {
        this.pickUpgradeCard(this.draftCards[0].id);
      } else {
        this.triggerCritBuff();
      }
    } else if (code === 'Digit2') {
      if (this.runPhase === 'draft' && this.draftCards[1]) {
        this.pickUpgradeCard(this.draftCards[1].id);
      } else {
        this.triggerMedkit();
      }
    } else if (code === 'Digit3') {
      if (this.runPhase === 'draft' && this.draftCards[2]) {
        this.pickUpgradeCard(this.draftCards[2].id);
      } else {
        this.triggerShieldBoost();
      }
    } else if (code === 'KeyC' && this.arenaMode === 'boss') this.triggerEmpPulse();
    else if (code === 'KeyN' && this.arenaMode === 'boss') {
      if (this.runPhase === 'defeat' || this.runPhase === 'victory') {
        this.restartRogueliteRun();
      }
    } else if (code === 'KeyF') {
      this.fireHeld = true;
      this.fireJustPressed = true;
    } else if (code === 'Space' && this.isGrounded) {
      this.verticalVel = 5.2 * this.rogueliteMods.jumpMult;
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

        const didHitObject = this.performShotRaycast(ev.spreadRad ?? 0.01, firingHand);

        if (ev.skillActive) {
          const req = Math.max(1, Math.round(this.config.skillOrbShotsRequired));
          this.skillOrbChargeShots = Math.min(req, this.skillOrbChargeShots + 1);
          if (this.skillOrbChargeShots >= req && didHitObject) {
            this.skillOrbChargeShots = 0;
            this.detonateOrbAt(_hitPoint);
          }
        }
        break;
      }
      case 'dry_fire':
        this.sound.playDryFire();
        this.lastEventLabel = ev.skillActive
          ? `Đã hết giới hạn ${Math.max(1, Math.round(this.config.skillAmmoLimit))} viên của Skill E`
          : 'Hết đạn trong băng — nhấn R để nạp';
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
        this.skillOrbChargeShots = 0;
        this.leftRig.root.visible = true;
        this.leftRig.root.position.set(-0.3, -0.23, -0.25);
        this.leftRig.root.updateMatrixWorld(true);
        this.rig.root.updateMatrixWorld(true);
        this.vfx.playSkillActivate(true);
        this.cameraTrauma = Math.min(0.5, this.cameraTrauma + 0.22);
        this.lastEventLabel = `Bật Skill E — Không tốn đạn (giới hạn ${Math.max(1, Math.round(this.config.skillAmmoLimit))} viên), đủ ${Math.max(1, Math.round(this.config.skillOrbShotsRequired))} phát chạm vật thể nổ cầu điện`;
        break;
      case 'skill_end':
        this.vfx.playSkillEnd();
        this.leftRig.root.visible = false;
        this.nextDualHand = 'right';
        this.skillOrbChargeShots = 0;
        this.lastEventLabel = 'Hết Skill — thu súng trái, trở lại súng phải';
        break;
      default:
        break;
    }
  }

  private performShotRaycast(spreadRad: number, hand: EffectHand = 'right'): boolean {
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

    // Intersect Boss hitboxes or range targets + walls/cover
    const hitPool =
      this.arenaMode === 'boss'
        ? this.bossHitMeshes
        : this.sceneBundle?.hitMeshes ?? [];
    const targetHits = this.raycaster.intersectObjects(hitPool, false);
    const envHits = this.raycaster.intersectObjects(this.envMeshes, false);
    const closestEnvDist = envHits[0]?.distance ?? Infinity;

    const firingRig = hand === 'left' && this.leftRig.root.visible ? this.leftRig : this.rig;
    firingRig.muzzlePoint.getWorldPosition(_muzzleWorld);

    const triggerDualCompanionVfx = () => {
      if (!this.weapon.skillActive || !this.leftRig.root.visible) return;
      const companionHand: EffectHand = hand === 'right' ? 'left' : 'right';
      const companionRig = companionHand === 'left' ? this.leftRig : this.rig;
      companionRig.muzzlePoint.getWorldPosition(_muzzleWorld);
      this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, true, companionHand);
    };

    if (this.arenaMode === 'boss') {
      const enemyHits =
        this.enemyHitMeshes.length > 0
          ? this.raycaster.intersectObjects(this.enemyHitMeshes, false)
          : [];
      const bossHit =
        this.stageConfig.isBossStage && this.bossState.attackState !== 'defeated'
          ? targetHits.find((h) => h.object.userData?.isBoss && h.distance < closestEnvDist)
          : null;
      const validEnemyHit = enemyHits.find(
        (h) => h.object.userData?.isEnemy && h.distance < closestEnvDist,
      );

      // Prefer whichever living foe is closer to the muzzle
      const pickEnemy =
        validEnemyHit && (!bossHit || validEnemyHit.distance < bossHit.distance);

      if (pickEnemy && validEnemyHit) {
        const eid = validEnemyHit.object.userData?.enemyId as number;
        const zone = (validEnemyHit.object.userData?.enemyZone as 'body' | 'head') ?? 'body';
        const inst = this.activeEnemies.find((x) => x.state.id === eid && x.state.alive);
        if (inst) {
          const calc = computeBossHitDamage({
            baseDamage: this.config.baseDamage,
            headshotMultiplier: this.config.headshotMultiplier,
            zone,
            skillActive: this.weapon.skillActive,
            critBuffActive: this.playerSurvival.critBuffRemainingSec > 0,
            breakdownLevel: this.playerSurvival.breakdownLevel,
            bossStaggered: inst.state.staggerSec > 0,
            damageMult: this.rogueliteMods.damageMult,
            critChanceAdd: this.rogueliteMods.critChanceAdd,
            critDamageAdd: this.rogueliteMods.critDamageAdd,
            weakpointMultAdd: this.rogueliteMods.weakpointMultAdd,
            orbDamageMult: this.rogueliteMods.orbDamageMult,
            breakdown3BonusMult: this.rogueliteMods.breakdown3BonusMult,
          });
          const killed = this.damageEnemyInstance(
            inst,
            calc.amount,
            calc.critTier,
            calc.isWeakpoint,
            false,
          );
          this.stats.shotsHit += 1;
          this.stats.totalDamage += calc.amount;
          if (calc.isWeakpoint) this.stats.headshots += 1;
          this.hitMarkerTimer = killed || calc.isCrit ? 0.2 : 0.14;
          this.hitMarkerKind = killed
            ? 'kill'
            : calc.isCrit
              ? 'crit'
              : calc.isWeakpoint
                ? 'head'
                : 'body';
          if (calc.isCrit) this.sound.playCritHit();
          else this.sound.playTargetHit(calc.isWeakpoint, killed);
          _hitPoint.copy(validEnemyHit.point);
          this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
          triggerDualCompanionVfx();
          this.vfx.playHitBurst(
            _hitPoint,
            killed ? 'kill' : calc.isCrit || calc.isWeakpoint ? 'head' : 'body',
            this.weapon.skillActive,
            hand,
          );
          if (killed) {
            this.rebuildEnemyHitMeshes();
            this.lastEventLabel = `Hạ ${inst.state.label}!`;
            this.checkStageClear();
          }
          return true;
        }
      }

      if (bossHit) {
        const zone = (bossHit.object.userData?.bossZone as BossHitZone | undefined) ?? 'body';
        const calc = computeBossHitDamage({
          baseDamage: this.config.baseDamage,
          headshotMultiplier: this.config.headshotMultiplier,
          zone,
          skillActive: this.weapon.skillActive,
          critBuffActive: this.playerSurvival.critBuffRemainingSec > 0,
          breakdownLevel: this.playerSurvival.breakdownLevel,
          bossStaggered: this.bossState.attackState === 'staggered',
          damageMult: this.rogueliteMods.damageMult,
          critChanceAdd: this.rogueliteMods.critChanceAdd,
          critDamageAdd: this.rogueliteMods.critDamageAdd,
          weakpointMultAdd: this.rogueliteMods.weakpointMultAdd,
          orbDamageMult: this.rogueliteMods.orbDamageMult,
          breakdown3BonusMult: this.rogueliteMods.breakdown3BonusMult,
        });
        const res = applyDamageToBoss(
          this.bossState,
          this.playerSurvival,
          this.bossStats,
          calc.amount,
          calc.isCrit,
          calc.isWeakpoint,
          zone,
        );
        this.applyLifesteal(res.amount);
        this.stats.shotsHit += 1;
        this.stats.totalDamage += res.amount;
        if (calc.isWeakpoint) this.stats.headshots += 1;

        this.hitMarkerTimer = calc.isCrit ? 0.2 : 0.14;
        this.hitMarkerKind = res.bossDefeated
          ? 'kill'
          : calc.isCrit
            ? 'crit'
            : calc.isWeakpoint
              ? 'head'
              : 'body';
        if (calc.isCrit) {
          this.sound.playCritHit();
        } else {
          this.sound.playTargetHit(calc.isWeakpoint, res.bossDefeated);
        }
        _hitPoint.copy(bossHit.point);
        this.spawnFloatingDamage(
          _hitPoint.x,
          _hitPoint.y,
          _hitPoint.z,
          res.amount,
          calc.critTier,
          calc.isWeakpoint,
          false,
        );
        this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
        triggerDualCompanionVfx();
        this.vfx.playHitBurst(
          _hitPoint,
          calc.isCrit || calc.isWeakpoint ? 'head' : 'body',
          this.weapon.skillActive,
          hand,
        );
        if (res.phaseChanged) {
          this.sound.playBossAttackWarn();
          this.cameraTrauma = Math.min(0.65, this.cameraTrauma + 0.3);
          this.lastEventLabel =
            res.phaseChanged === 3
              ? 'CẢNH BÁO: Boss vào Pha 3 — QUÁ TẢI!'
              : 'CẢNH BÁO: Boss vào Pha 2 — CUỒNG NỘ!';
        } else if (res.bossDefeated) {
          this.sound.playBossDefeat();
          this.lastEventLabel = `ĐÃ HẠ GỤC ${this.bossState.name}!`;
          this.checkStageClear();
        }
        return true;
      } else if (envHits[0]) {
        _hitPoint.copy(envHits[0].point);
        this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
        triggerDualCompanionVfx();
        this.vfx.playHitBurst(_hitPoint, 'env', this.weapon.skillActive, hand);
        return true;
      } else {
        _hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, 65);
        this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
        triggerDualCompanionVfx();
        return false;
      }
    }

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
      triggerDualCompanionVfx();
      this.vfx.playHitBurst(
        _hitPoint,
        res.eliminated ? 'kill' : isHead ? 'head' : 'body',
        this.weapon.skillActive,
        hand,
      );
      return true;
    } else if (envHits[0]) {
      _hitPoint.copy(envHits[0].point);
      this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
      triggerDualCompanionVfx();
      this.vfx.playHitBurst(_hitPoint, 'env', this.weapon.skillActive, hand);
      return true;
    } else {
      _hitPoint.copy(_rayOrigin).addScaledVector(_rayDir, 60);
      this.vfx.playMuzzleAndTracer(_muzzleWorld, _hitPoint, this.weapon.skillActive, hand);
      triggerDualCompanionVfx();
      return false;
    }
  }

  private handleOrbExplosion = (hit: OrbExplosionHit): void => {
    this.sound.playElectricExplode();
    this.cameraTrauma = Math.min(0.55, this.cameraTrauma + 0.26);

    if (this.arenaMode === 'boss') {
      const blastRadius = hit.radius + this.rogueliteMods.orbRadiusAdd;
      let hitCount = 0;

      if (this.stageConfig.isBossStage && this.bossState.attackState !== 'defeated') {
        const dist = Math.hypot(
          this.bossState.x - hit.position.x,
          this.bossState.z - hit.position.z,
        );
        if (dist <= blastRadius + 3.8) {
          const calc = computeBossHitDamage({
            baseDamage: this.config.baseDamage,
            headshotMultiplier: this.config.headshotMultiplier,
            zone: 'core',
            skillActive: this.weapon.skillActive,
            critBuffActive: this.playerSurvival.critBuffRemainingSec > 0,
            breakdownLevel: this.playerSurvival.breakdownLevel,
            bossStaggered: this.bossState.attackState === 'staggered',
            isOrb: true,
            damageMult: this.rogueliteMods.damageMult,
            critChanceAdd: this.rogueliteMods.critChanceAdd,
            critDamageAdd: this.rogueliteMods.critDamageAdd,
            weakpointMultAdd: this.rogueliteMods.weakpointMultAdd,
            orbDamageMult: this.rogueliteMods.orbDamageMult,
            breakdown3BonusMult: this.rogueliteMods.breakdown3BonusMult,
          });
          const res = applyDamageToBoss(
            this.bossState,
            this.playerSurvival,
            this.bossStats,
            calc.amount,
            calc.isCrit,
            true,
            'core',
          );
          this.applyLifesteal(res.amount);
          if (calc.isCrit) this.sound.playCritHit();
          triggerBossStagger(this.bossState, 1.9);
          this.spawnFloatingDamage(
            hit.position.x,
            Math.max(2.6, hit.position.y),
            hit.position.z,
            res.amount,
            calc.critTier,
            true,
            true,
          );
          hitCount += 1;
          this.hitMarkerTimer = 0.24;
          this.hitMarkerKind = res.bossDefeated ? 'kill' : 'crit';
          if (res.bossDefeated) this.sound.playBossDefeat();
        }
      }

      // AoE blast on all active normal & elite enemies within blastRadius
      let killedAny = false;
      for (const inst of this.activeEnemies) {
        if (!inst.state.alive) continue;
        const dist = Math.hypot(
          inst.state.x - hit.position.x,
          inst.state.z - hit.position.z,
        );
        if (dist <= blastRadius + inst.state.radius) {
          const calc = computeBossHitDamage({
            baseDamage: this.config.baseDamage,
            headshotMultiplier: this.config.headshotMultiplier,
            zone: 'core',
            skillActive: this.weapon.skillActive,
            critBuffActive: this.playerSurvival.critBuffRemainingSec > 0,
            breakdownLevel: this.playerSurvival.breakdownLevel,
            bossStaggered: inst.state.staggerSec > 0,
            isOrb: true,
            damageMult: this.rogueliteMods.damageMult,
            critChanceAdd: this.rogueliteMods.critChanceAdd,
            critDamageAdd: this.rogueliteMods.critDamageAdd,
            weakpointMultAdd: this.rogueliteMods.weakpointMultAdd,
            orbDamageMult: this.rogueliteMods.orbDamageMult,
            breakdown3BonusMult: this.rogueliteMods.breakdown3BonusMult,
          });
          inst.state.staggerSec = Math.max(inst.state.staggerSec, 1.3);
          const killed = this.damageEnemyInstance(inst, calc.amount, calc.critTier, true, true);
          if (killed) killedAny = true;
          hitCount += 1;
        }
      }
      if (killedAny) this.rebuildEnemyHitMeshes();

      this.lastEventLabel =
        hitCount > 0
          ? `Cầu điện nổ trúng ${hitCount} mục tiêu!`
          : 'Cầu điện phát nổ tại điểm va chạm';
      this.checkStageClear();
      this.hudDirty = true;
      return;
    }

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
      this.lastEventLabel = 'Cầu điện phát nổ tại điểm va chạm (eventId 100183 · tái dựng)';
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
    // Update targets in range mode or Boss AI/rig in boss mode
    if (this.arenaMode === 'range') {
      updateTargets(this.targets, dt * 1000, this.elapsedSec);
    }

    if (this.mode === 'title') {
      if (this.arenaMode === 'boss') {
        const swayX = Math.sin(this.elapsedSec * 0.26) * 9.5;
        const swayZ = 14.5 + Math.cos(this.elapsedSec * 0.26) * 3.0;
        this.camera.position.set(swayX, 3.8, swayZ);
        this.camera.lookAt(0, 3.9, -7.5);
        this.animateBossRig(dt);
      } else {
        // Slow sweeping showcase camera across the sunlit firing range
        const swayX = Math.sin(this.elapsedSec * 0.22) * 3.8;
        this.camera.position.set(swayX, 2.55, 2.4);
        this.camera.lookAt(0, 1.35, -24);
      }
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
      const isCrouching =
        this.keys.has('ControlLeft') ||
        this.keys.has('KeyZ') ||
        (this.arenaMode === 'range' && this.keys.has('KeyC'));
      const isSprinting = this.keys.has('ShiftLeft') && !this.adsHeld && !isCrouching;
      const moveSpeed =
        (isCrouching ? 2.6 : isSprinting ? 8.6 : this.adsHeld ? 3.8 : 6.0) *
        this.rogueliteMods.moveSpeedMult;

      let speedLen = 0;
      if (moveForward !== 0 || moveStrafe !== 0) {
        _forwardVec.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        _rightVec.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const mx = _forwardVec.x * moveForward + _rightVec.x * moveStrafe;
        const mz = _forwardVec.z * moveForward + _rightVec.z * moveStrafe;
        const mag = Math.hypot(mx, mz) || 1;
        const dx = (mx / mag) * moveSpeed * dt;
        const dz = (mz / mag) * moveSpeed * dt;
        const next =
          this.arenaMode === 'boss'
            ? resolveArenaPlayerMovement(
                this.playerX,
                this.playerZ,
                dx,
                dz,
                this.stageConfig.isBossStage ? this.bossState : null,
              )
            : resolvePlayerMovement(this.playerX, this.playerZ, dx, dz);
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
      const targetPosX = this.adsHeld && !isDual ? 0 : isDual ? 0.3 : 0.29;
      const targetPosY = this.adsHeld && !isDual ? -0.115 : -0.23;
      const targetPosZ = this.adsHeld && !isDual ? -0.195 : -0.25;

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
          -0.3 - bobX,
          14,
          dt,
        );
        this.leftRig.root.position.y = THREE.MathUtils.damp(
          this.leftRig.root.position.y,
          -0.23 - bobGunY,
          14,
          dt,
        );
        this.leftRig.root.position.z = THREE.MathUtils.damp(
          this.leftRig.root.position.z,
          -0.25 + this.leftGunKickZ,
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

    // Update target meshes in range mode, or Roguelite waves/enemies/Boss in boss mode
    if (this.arenaMode === 'boss' && this.mode === 'playing') {
      if (this.runPhase === 'playing') {
        updatePlayerSurvival(
          this.playerSurvival,
          this.bossStats,
          dt,
          true,
        );
        if (this.playerSurvival.isDead) {
          this.runPhase = 'defeat';
          document.exitPointerLock?.();
          this.clearHeldInputs();
          this.hudDirty = true;
        } else {
          // Spawn pending wave enemies up to max simultaneous cap
          const aliveCount = this.activeEnemies.reduce(
            (sum, e) => sum + (e.state.alive ? 1 : 0),
            0,
          );
          const maxCap = this.stageConfig.isBossStage ? 4 : 9;
          if (this.enemyQueue.length > 0 && aliveCount < maxCap) {
            this.enemySpawnCooldownSec -= dt;
            if (this.enemySpawnCooldownSec <= 0) {
              this.spawnEnemyFromKind(this.enemyQueue.shift()!);
              this.enemySpawnCooldownSec = this.stageConfig.isBossStage ? 2.4 : 1.15;
              this.hudDirty = true;
            }
          }

          // Boss AI only on Boss stages
          if (this.stageConfig.isBossStage) {
            const ai = stepBossAi(
              this.bossState,
              this.playerX,
              this.playerZ,
              this.isGrounded,
              dt,
            );
            if (ai.warnStarted) {
              this.sound.playBossAttackWarn();
            }
            if (ai.slamDetonated) {
              this.sound.playBossSlam();
              this.cameraTrauma = Math.min(0.7, this.cameraTrauma + 0.35);
              if (ai.slamHitPlayer) {
                applyDamageToPlayer(
                  this.playerSurvival,
                  ai.slamDamage,
                  this.rogueliteMods.damageTakenMult,
                );
                this.sound.playPlayerHurt();
                this.lastEventLabel = `Dính địa chấn Boss · -${ai.slamDamage.toLocaleString('en-US')}`;
              }
            }
            if (ai.fireBarrageOrb && this.bossArena) {
              this.fireBossPlasmaOrb();
            }
          }

          // Update active normal & elite enemies
          for (const inst of this.activeEnemies) {
            const e = inst.state;
            if (!e.alive) continue;
            const wantsFire = stepEnemyAi(
              e,
              this.playerX,
              this.playerZ,
              BOSS_ARENA_RADIUS,
              dt,
            );
            if (wantsFire) {
              this.fireEnemyPlasmaOrb(inst);
            }
            const vis = inst.visual;
            const bobY =
              e.kind === 'drone' ? Math.sin(e.bobPhase) * 0.28 : Math.abs(Math.sin(e.bobPhase)) * 0.08;
            vis.root.position.set(e.x, e.y + bobY, e.z);
            vis.bodyGroup.rotation.y = e.yaw;
            // Face HP bars cleanly toward camera
            vis.hpBarBg.quaternion.copy(this.camera.quaternion);
            vis.hpBarFill.quaternion.copy(this.camera.quaternion);
            const ratio = Math.max(0.01, e.hp / Math.max(1, e.maxHp));
            vis.hpBarFill.scale.x = ratio;
            const flash = e.hitFlashSec > 0;
            for (const fm of vis.flashMats) {
              fm.emissive.setHex(flash ? 0x664018 : 0x000000);
              fm.emissiveIntensity = flash ? 0.85 : 0;
            }
          }
        }
      }
      this.stepBossPlasmaOrbs(dt);
      if (this.stageConfig.isBossStage) {
        this.animateBossRig(dt);
      } else if (this.bossArena) {
        this.bossArena.reactorRing.rotation.z += dt * 0.4;
        this.bossArena.skyRing.rotation.z -= dt * 0.15;
      }
      this.stepFloatingDamages(dt);
    } else if (this.arenaMode === 'range' && this.sceneBundle) {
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

  private fireBossPlasmaOrb(): void {
    if (!this.bossArena || this.bossPlasmaOrbs.length === 0) return;
    const orb = this.bossPlasmaOrbs[this.bossOrbCursor];
    this.bossOrbCursor = (this.bossOrbCursor + 1) % this.bossPlasmaOrbs.length;
    const useLeft = this.bossOrbCursor % 2 === 0;
    const muzzle = useLeft ? this.bossArena.bossRig.leftMuzzle : this.bossArena.bossRig.rightMuzzle;
    muzzle.getWorldPosition(_bossMuzzleWorld);
    orb.pos.copy(_bossMuzzleWorld);
    orb.vel
      .set(this.playerX - orb.pos.x, this.playerY - 0.15 - orb.pos.y, this.playerZ - orb.pos.z)
      .normalize()
      .multiplyScalar(this.bossState.phase === 3 ? 22 : 18);
    orb.mat.color.setHex(0xff4b2b);
    orb.life = 4.6;
    orb.damage = 16000 + (this.bossState.phase - 1) * 6000 + (this.bossState.level - 1) * 3500;
    orb.mesh.position.copy(orb.pos);
    orb.mesh.scale.setScalar(1.15);
    orb.mesh.visible = true;
  }

  private fireEnemyPlasmaOrb(inst: ActiveEnemyInstance): void {
    if (this.bossPlasmaOrbs.length === 0) return;
    const orb = this.bossPlasmaOrbs[this.bossOrbCursor];
    this.bossOrbCursor = (this.bossOrbCursor + 1) % this.bossPlasmaOrbs.length;
    inst.visual.muzzlePoint.getWorldPosition(_bossMuzzleWorld);
    orb.pos.copy(_bossMuzzleWorld);
    orb.vel
      .set(this.playerX - orb.pos.x, this.playerY - 0.2 - orb.pos.y, this.playerZ - orb.pos.z)
      .normalize()
      .multiplyScalar(inst.state.projectileSpeed);
    orb.mat.color.setHex(getEnemyKindColor(inst.state.kind));
    orb.life = 3.8;
    orb.damage = inst.state.damage;
    orb.mesh.position.copy(orb.pos);
    orb.mesh.scale.setScalar(inst.state.isElite ? 0.9 : 0.65);
    orb.mesh.visible = true;
  }

  private stepBossPlasmaOrbs(dt: number): void {
    for (const orb of this.bossPlasmaOrbs) {
      if (orb.life <= 0) continue;
      orb.life -= dt;
      orb.pos.addScaledVector(orb.vel, dt);
      orb.mesh.position.copy(orb.pos);
      const dist = Math.hypot(
        orb.pos.x - this.playerX,
        orb.pos.y - this.playerY,
        orb.pos.z - this.playerZ,
      );
      if (dist <= 1.25 && this.runPhase === 'playing') {
        orb.life = 0;
        orb.mesh.visible = false;
        applyDamageToPlayer(
          this.playerSurvival,
          orb.damage,
          this.rogueliteMods.damageTakenMult,
        );
        this.sound.playPlayerHurt();
        this.cameraTrauma = Math.min(0.6, this.cameraTrauma + 0.22);
        this.lastEventLabel = `Trúng đạn năng lượng · -${orb.damage.toLocaleString('en-US')}`;
        this.hudDirty = true;
        continue;
      }
      if (orb.life <= 0 || orb.pos.y < 0.2) {
        orb.life = 0;
        orb.mesh.visible = false;
      }
    }
  }

  private animateBossRig(dt: number): void {
    if (!this.bossArena) return;
    const rig = this.bossArena.bossRig;
    const b = this.bossState;

    rig.root.position.set(b.x, 0, b.z);
    rig.root.rotation.y = b.yaw;
    this.bossArena.bossLight.position.set(b.x, 5.2, b.z + 1.8);
    this.bossArena.reactorRing.rotation.z += dt * 0.4;
    this.bossArena.skyRing.rotation.z -= dt * 0.15;

    // Telegraph ground ring for slam
    if (b.attackState === 'windup_slam') {
      const windupDur = b.phase === 3 ? 1.1 : 1.35;
      const prog = Math.min(1, b.stateTimerSec / windupDur);
      this.bossArena.slamWarningRing.visible = true;
      this.bossArena.slamWarningFill.visible = true;
      this.bossArena.slamWarningRing.position.set(b.slamTargetX, 0.05, b.slamTargetZ);
      this.bossArena.slamWarningFill.position.set(b.slamTargetX, 0.04, b.slamTargetZ);
      this.bossArena.slamWarningRing.scale.setScalar(b.slamRadius);
      this.bossArena.slamWarningFill.scale.setScalar(b.slamRadius * prog);
      this.bossArena.slamFillMat.opacity = 0.2 + prog * 0.38;
    } else {
      this.bossArena.slamWarningRing.visible = false;
      this.bossArena.slamWarningFill.visible = false;
    }

    // Core spin + phase color
    rig.coreCage.rotation.z += dt * (b.attackState === 'staggered' ? 6.0 : b.enraged ? 3.2 : 1.5);
    rig.coreMesh.rotation.y += dt * 2.2;
    rig.coreMesh.rotation.x += dt * 1.1;

    const coreHex =
      b.attackState === 'staggered'
        ? 0x5ff6ff
        : b.phase === 3
          ? 0xff2b5e
          : b.phase === 2
            ? 0xff7b29
            : 0xffb84d;
    rig.coreMat.emissive.setHex(b.hitFlashSec > 0 ? 0xffffff : coreHex);
    rig.coreMat.emissiveIntensity = b.hitFlashSec > 0 ? 3.5 : b.enraged ? 2.8 : 2.1;
    this.bossArena.bossLight.color.setHex(coreHex);

    if (b.attackState === 'defeated') {
      rig.torsoGroup.rotation.x = THREE.MathUtils.damp(rig.torsoGroup.rotation.x, 1.38, 4.5, dt);
      rig.torsoGroup.position.y = THREE.MathUtils.damp(rig.torsoGroup.position.y, 1.05, 4.5, dt);
      rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0.6, 5, dt);
      rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, 0.6, 5, dt);
      return;
    }

    // Leg walk stride
    const stride = b.attackState === 'strafe' ? Math.sin(b.walkPhase) * 0.32 : 0;
    rig.leftLeg.rotation.x = THREE.MathUtils.damp(rig.leftLeg.rotation.x, stride, 10, dt);
    rig.rightLeg.rotation.x = THREE.MathUtils.damp(rig.rightLeg.rotation.x, -stride, 10, dt);
    rig.torsoGroup.position.y = 2.45 + Math.abs(Math.sin(b.walkPhase)) * 0.14;

    if (b.attackState === 'staggered') {
      rig.torsoGroup.rotation.x = THREE.MathUtils.damp(rig.torsoGroup.rotation.x, -0.34, 8, dt);
      rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0.45, 8, dt);
      rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, 0.45, 8, dt);
    } else if (b.attackState === 'windup_slam') {
      rig.torsoGroup.rotation.x = THREE.MathUtils.damp(rig.torsoGroup.rotation.x, -0.22, 8, dt);
      rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -1.65, 8, dt);
      rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -1.65, 8, dt);
    } else if (b.attackState === 'slam_recover') {
      rig.torsoGroup.rotation.x = THREE.MathUtils.damp(rig.torsoGroup.rotation.x, 0.4, 12, dt);
      rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, 0.72, 12, dt);
      rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, 0.72, 12, dt);
    } else if (b.attackState === 'windup_barrage') {
      rig.torsoGroup.rotation.x = THREE.MathUtils.damp(rig.torsoGroup.rotation.x, 0.08, 8, dt);
      rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, -0.42, 8, dt);
      rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -0.42, 8, dt);
    } else {
      rig.torsoGroup.rotation.x = THREE.MathUtils.damp(rig.torsoGroup.rotation.x, 0, 7, dt);
      rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, Math.sin(this.elapsedSec * 2) * 0.08, 7, dt);
      rig.rightArm.rotation.x = THREE.MathUtils.damp(rig.rightArm.rotation.x, -Math.sin(this.elapsedSec * 2) * 0.08, 7, dt);
    }

    // Brief white emissive hit flash on armor
    const flash = b.hitFlashSec > 0;
    for (const m of rig.armorMats) {
      m.emissive.setHex(flash ? 0x663010 : 0x000000);
      m.emissiveIntensity = flash ? 0.55 : 0;
    }
  }

  private stepFloatingDamages(dt: number): void {
    for (let i = this.floatingDamageItems.length - 1; i >= 0; i--) {
      const item = this.floatingDamageItems[i];
      item.ageSec += dt;
      const burst = item.ageSec < 0.2 ? 1.65 : 0.78;
      const baseVy = item.critTier === 2 ? 2.65 : item.isCrit || item.isOrb ? 2.25 : 1.75;
      item.worldY += dt * baseVy * burst;
      item.worldX += item.driftX * dt;
      if (item.ageSec >= item.maxAgeSec) {
        this.floatingDamageItems.splice(i, 1);
      }
    }
    this.renderDamageDomPool();
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    // Hard throttle React HUD updates to ~11 Hz max to eliminate frame lag
    if (!force && now - this.lastHudEmitMs < 90) return;
    if (!force && now - this.lastHudEmitMs < 140 && !this.hudDirty) return;
    this.lastHudEmitMs = now;
    this.hudDirty = false;

    const spreadRad = computeWeaponSpreadRad(this.weapon, this.config, this.adsHeld);
    const dur = Math.max(200, this.config.reloadDurationMs);
    const bossHud: BossHudSnapshot | null =
      this.arenaMode === 'boss'
        ? {
            name: this.bossState.name,
            level: this.bossState.level,
            hp: this.bossState.hp,
            maxHp: this.bossState.maxHp,
            phase: this.bossState.phase,
            attackState: this.bossState.attackState,
            enraged: this.bossState.enraged,
            staggered: this.bossState.attackState === 'staggered',
            player: {...this.playerSurvival},
            stats: {...this.bossStats},
            dps:
              this.bossStats.elapsedSec > 0.5
                ? Math.round(this.bossStats.totalDamage / this.bossStats.elapsedSec)
                : 0,
            critRatePct:
              this.bossStats.totalHits > 0
                ? Math.round((this.bossStats.critHits / this.bossStats.totalHits) * 100)
                : 0,
          }
        : null;

    const normalAlive = this.activeEnemies.filter((e) => e.state.alive && !e.state.isElite).length;
    const eliteAlive = this.activeEnemies.filter((e) => e.state.alive && e.state.isElite).length;
    const bossAlive = this.stageConfig.isBossStage && this.bossState.attackState !== 'defeated' ? 1 : 0;
    const enemiesRemaining = normalAlive + eliteAlive + this.enemyQueue.length + bossAlive;

    const rogueliteHud: RogueliteHudSnapshot | null =
      this.arenaMode === 'boss'
        ? {
            stage: this.currentStage,
            totalStages: TOTAL_STAGES,
            sectorName: this.stageConfig.sectorName,
            stageTitle: this.stageConfig.title,
            isBossStage: this.stageConfig.isBossStage,
            runPhase: this.runPhase,
            enemiesRemaining,
            enemiesTotalInStage: this.stageEnemiesTotal,
            normalAlive,
            eliteAlive,
            enemiesKilledTotal: this.enemiesKilledTotal,
            elitesKilledTotal: this.elitesKilledTotal,
            cardsPickedCount: this.pickedCardNames.length,
            pickedCardNames: [...this.pickedCardNames],
            draftCards: this.draftCards,
            rerollsRemaining: this.rerollsRemaining,
            arenaRadius: BOSS_ARENA_RADIUS,
          }
        : null;

    this.onHudUpdate({
      arenaMode: this.arenaMode,
      ammoInMag: this.weapon.ammoInMag,
      magazineSize: PHANTOM_SMG2_VERIFIED.magazineSize + this.rogueliteMods.magSizeAdd,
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
      skillOrbShots: this.skillOrbChargeShots,
      skillOrbShotsRequired: Math.max(1, Math.round(this.config.skillOrbShotsRequired)),
      skillShotsFired: this.weapon.skillShotsFired,
      skillAmmoLimit: Math.max(1, Math.round(this.config.skillAmmoLimit)),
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
      bossHud,
      rogueliteHud,
      floatingDamages: [],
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
    this.clearActiveEnemies();
    this.enemyRigFactory?.dispose();
    this.vfx.dispose();
    this.leftRig.dispose();
    this.rig.dispose();
    this.sceneBundle?.dispose();
    this.bossArena?.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.damageLayerEl?.parentNode === this.container) {
      this.container.removeChild(this.damageLayerEl);
    }
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
