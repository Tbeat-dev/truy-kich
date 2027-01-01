import * as THREE from 'three';
import {
  PHANTOM_PACK_SUBPATH,
  getPhantomAssetManifest,
  resolvePublicAssetUrl,
} from './phantomAssetManifest';

export interface UnitySystemRenderStatus {
  name: string;
  label: string;
  particleCount: number;
  loop: boolean;
  state: 'idle' | 'active' | 'rendered';
  activeInstances: number;
  renderedFrames: number;
}

export interface UnityParticleStatus {
  assetLoaded: {
    jsonLoaded: boolean;
    particlesTotal: number;
    systemsTotal: number;
    muzzleComponentsTotal: number;
    transformsTotal: number;
    materialsResolved: number;
    customMeshesResolvedRefs: number;
    customMeshesTotal: number;
    customMeshesLoaded: number;
    texturesLoaded: number;
    quadMeshes: number;
    exactPng: number;
    fuzzyPng: number;
    fallbackPng: number;
    shaderLimitationNote: string;
  };
  effectRendered: {
    activeParticles: number;
    maxActiveParticles: number;
    totalSpawned: number;
    totalRenderedFrames: number;
    systems: UnitySystemRenderStatus[];
  };
}

interface ConvertedUnityJson {
  counts?: {
    particles?: number;
    systems?: number;
    muzzleComponents?: number;
    transforms?: number;
  };
  systems?: Array<{
    gameObject?: string;
    name?: string;
    settings?: {
      loop?: number;
      Loop?: number;
      particleCount?: number;
    };
  }>;
  particles?: Array<{
    gameObject?: string;
    settings?: {
      ParticleNumber?: number;
      mater?: {pathId?: number; name?: string};
      mesh?: {pathId?: number; name?: string};
    };
  }>;
}

interface ActiveBurst {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  systemName: string;
}

interface LoopState {
  active: boolean;
  anchor: THREE.Object3D | null;
  scale: number;
  timer: number;
}

const MAX_ACTIVE_PARTICLES = 64;

export function createInitialUnityParticleStatus(): UnityParticleStatus {
  return {
    assetLoaded: {
      jsonLoaded: false,
      particlesTotal: 0,
      systemsTotal: 0,
      muzzleComponentsTotal: 0,
      transformsTotal: 0,
      materialsResolved: 0,
      customMeshesResolvedRefs: 0,
      customMeshesTotal: 0,
      customMeshesLoaded: 0,
      texturesLoaded: 0,
      quadMeshes: 0,
      exactPng: 0,
      fuzzyPng: 0,
      fallbackPng: 0,
      shaderLimitationNote:
        'Shader Unity gốc được ánh xạ sang Additive MeshBasicMaterial trong WebGL.',
    },
    effectRendered: {
      activeParticles: 0,
      maxActiveParticles: MAX_ACTIVE_PARTICLES,
      totalSpawned: 0,
      totalRenderedFrames: 0,
      systems: [],
    },
  };
}

const EVENT_TO_SYSTEM_HINTS: Record<string, {name: string; color: number; count: number}> = {
  muzzle_right: {name: 'w_meiying_qiangshen_lv2_R', color: 0xa86bff, count: 2},
  muzzle_left: {name: 'w_meiying_qiangshen_lv2_L', color: 0xff4c7f, count: 2},
  tracer_right: {name: 'w_meiying_dandao_R', color: 0x76e8ff, count: 1},
  tracer_left: {name: 'w_meiying_dandao_L', color: 0x6dff7e, count: 1},
  hit_right: {name: 'w_meiying_hit_R', color: 0xc26eff, count: 3},
  hit_left: {name: 'w_meiying_hit_L', color: 0xff5a8a, count: 3},
  reload: {name: 'w_meiying_reload', color: 0xe8962e, count: 2},
  skill_activate: {name: 'w_meiying_yishang_gaoji', color: 0x62f2ff, count: 4},
  electric_ball: {name: 'w_meiying_qiugaoji', color: 0x5ff6ff, count: 4},
};

function makeSoftGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(180,240,255,0.65)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Runtime player for converted Unity SSJJParticle descriptors.
 * Loads metadata from vfx-converted/phantom-vfx-unity-converted.json when available
 * and renders lightweight additive pooled sprites for weapon VFX events.
 */
export class UnityParticlePlayer {
  private scene: THREE.Scene;
  private onStatusChange?: () => void;
  private status: UnityParticleStatus = createInitialUnityParticleStatus();
  private spriteGeo: THREE.PlaneGeometry;
  private spriteTex: THREE.CanvasTexture;
  private pool: ActiveBurst[] = [];
  private cursor = 0;
  private loops = new Map<string, LoopState>();
  private systemsMap = new Map<string, UnitySystemRenderStatus>();
  private tmpPos = new THREE.Vector3();
  private disposed = false;

  constructor(
    scene: THREE.Scene,
    _maxAnisotropy: number,
    onStatusChange?: () => void,
  ) {
    this.scene = scene;
    this.onStatusChange = onStatusChange;
    this.spriteGeo = new THREE.PlaneGeometry(1, 1);
    this.spriteTex = makeSoftGlowTexture();

    for (let i = 0; i < MAX_ACTIVE_PARTICLES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.spriteTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.spriteGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.pool.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.25,
        startScale: 0.08,
        endScale: 0.26,
        systemName: '',
      });
    }

    this.status.assetLoaded.quadMeshes = 1;
    this.status.assetLoaded.fallbackPng = 1;

    void this.loadConvertedJson();
  }

  private ensureSystem(name: string, label?: string, particleCount = 1, loop = false) {
    let sys = this.systemsMap.get(name);
    if (!sys) {
      sys = {
        name,
        label: label || name,
        particleCount,
        loop,
        state: 'idle',
        activeInstances: 0,
        renderedFrames: 0,
      };
      this.systemsMap.set(name, sys);
      this.status.effectRendered.systems = Array.from(this.systemsMap.values());
    }
    return sys;
  }

  private async loadConvertedJson(): Promise<void> {
    const manifest = getPhantomAssetManifest();
    const match = manifest.files.find((f) =>
      f.toLowerCase().endsWith('phantom-vfx-unity-converted.json'),
    );
    if (!match) return;

    try {
      const url = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${match}`);
      const res = await fetch(url);
      if (!res.ok || this.disposed) return;
      const data = (await res.json()) as ConvertedUnityJson;
      if (this.disposed) return;

      const particles = Array.isArray(data.particles) ? data.particles : [];
      const systems = Array.isArray(data.systems) ? data.systems : [];
      const customMeshes = particles.filter((p) => (p.settings?.mesh?.pathId ?? 0) !== 0);

      this.status.assetLoaded.jsonLoaded = true;
      this.status.assetLoaded.particlesTotal = data.counts?.particles ?? particles.length;
      this.status.assetLoaded.systemsTotal = data.counts?.systems ?? systems.length;
      this.status.assetLoaded.muzzleComponentsTotal = data.counts?.muzzleComponents ?? 0;
      this.status.assetLoaded.transformsTotal = data.counts?.transforms ?? 0;
      this.status.assetLoaded.materialsResolved = particles.filter(
        (p) => (p.settings?.mater?.pathId ?? 0) !== 0,
      ).length;
      this.status.assetLoaded.customMeshesTotal = customMeshes.length;
      this.status.assetLoaded.customMeshesResolvedRefs = 0;
      this.status.assetLoaded.customMeshesLoaded = 0;
      this.status.assetLoaded.texturesLoaded = 1;

      for (const s of systems) {
        const name = s.gameObject || s.name || 'unity_system';
        const loop = Boolean(s.settings?.loop || s.settings?.Loop);
        this.ensureSystem(name, name, s.settings?.particleCount ?? 1, loop);
      }

      this.onStatusChange?.();
    } catch {
      // Keep graceful fallback status
    }
  }

  public getStatus(): UnityParticleStatus {
    return {
      assetLoaded: {...this.status.assetLoaded},
      effectRendered: {
        ...this.status.effectRendered,
        systems: this.status.effectRendered.systems.map((s) => ({...s})),
      },
    };
  }

  private spawnSprite(
    systemName: string,
    pos: THREE.Vector3,
    colorHex: number,
    scale: number,
    lifeSec: number,
  ): void {
    const slot = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % this.pool.length;

    slot.mesh.position.copy(pos);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.72;
    slot.vel.set(
      (Math.random() - 0.5) * 0.75,
      (Math.random() - 0.35) * 0.75,
      (Math.random() - 0.5) * 0.75,
    );
    slot.life = lifeSec;
    slot.maxLife = lifeSec;
    slot.startScale = 0.06 * scale;
    slot.endScale = 0.22 * scale;
    slot.systemName = systemName;
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mesh.visible = true;

    this.ensureSystem(systemName);
    this.status.effectRendered.totalSpawned += 1;
  }

  public triggerEvent(
    eventName: string,
    worldPos: THREE.Vector3,
    _anchor: THREE.Object3D | null,
    scale = 1,
  ): void {
    if (this.disposed) return;
    const hint = EVENT_TO_SYSTEM_HINTS[eventName] ?? {
      name: eventName,
      color: 0x62f2ff,
      count: 1,
    };
    this.ensureSystem(hint.name, eventName, hint.count, false);
    for (let i = 0; i < hint.count; i++) {
      this.spawnSprite(hint.name, worldPos, hint.color, scale, 0.16 + Math.random() * 0.12);
    }
  }

  public setLoopingSystemActive(
    systemName: string,
    active: boolean,
    anchor: THREE.Object3D | null,
    scale = 1,
  ): void {
    if (this.disposed) return;
    const existing = this.loops.get(systemName);
    if (!active) {
      if (existing) existing.active = false;
      return;
    }
    if (existing) {
      existing.active = true;
      existing.anchor = anchor;
      existing.scale = scale;
    } else {
      this.loops.set(systemName, {active: true, anchor, scale, timer: 0});
    }
    this.ensureSystem(systemName, systemName, 1, true);
  }

  public update(dt: number, camera: THREE.Camera): void {
    if (this.disposed) return;

    for (const [name, loop] of this.loops.entries()) {
      if (!loop.active || !loop.anchor) continue;
      loop.timer -= dt;
      if (loop.timer <= 0) {
        loop.timer = 0.22;
        loop.anchor.getWorldPosition(this.tmpPos);
        const color = name.endsWith('_L') ? 0xff4c7f : 0x7a6bff;
        this.spawnSprite(name, this.tmpPos, color, loop.scale * 0.72, 0.26);
      }
    }

    for (const sys of this.systemsMap.values()) {
      sys.activeInstances = 0;
    }

    let activeCount = 0;
    for (const slot of this.pool) {
      if (slot.life <= 0) continue;
      slot.life -= dt;
      if (slot.life <= 0) {
        slot.life = 0;
        slot.mesh.visible = false;
        slot.mat.opacity = 0;
        continue;
      }
      activeCount += 1;
      const t = 1 - slot.life / slot.maxLife;
      slot.mesh.position.addScaledVector(slot.vel, dt);
      slot.mesh.quaternion.copy(camera.quaternion);
      const sc = THREE.MathUtils.lerp(slot.startScale, slot.endScale, t);
      slot.mesh.scale.setScalar(sc);
      slot.mat.opacity = (1 - t) * 0.65;

      const sys = this.systemsMap.get(slot.systemName);
      if (sys) {
        sys.activeInstances += 1;
        sys.state = 'active';
      }
    }

    for (const sys of this.systemsMap.values()) {
      if (sys.activeInstances > 0) {
        sys.renderedFrames += 1;
      } else if (sys.state === 'active') {
        sys.state = 'rendered';
      }
    }

    this.status.effectRendered.activeParticles = activeCount;
    if (activeCount > 0) {
      this.status.effectRendered.totalRenderedFrames += 1;
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const slot of this.pool) {
      slot.mesh.removeFromParent();
      slot.mat.dispose();
    }
    this.pool = [];
    this.spriteGeo.dispose();
    this.spriteTex.dispose();
    this.loops.clear();
  }
}
