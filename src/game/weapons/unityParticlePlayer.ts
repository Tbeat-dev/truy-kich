import * as THREE from 'three';
import {OBJLoader} from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  PHANTOM_PACK_SUBPATH,
  getPhantomAssetManifest,
  resolvePublicAssetUrl,
} from './phantomAssetManifest';
import {
  GameplayVfxEvent,
  InventoryEntry,
  ResolvedParticleBinding,
  ResolvedVfxBindingsSummary,
  UNITY_CONVERTED_JSON_REL_PATH,
  UnityConvertedVfxJson,
  UnityParticleDescriptor,
  UnityParticleSystemDescriptor,
  buildInventoryLookup,
  buildSystemDisplayLabel,
  computeSpriteSheetUv,
  evalAlphaCurve,
  evalColorCurve,
  evalOneDValue,
  evalSizeCurve,
  evalUvOffset,
  hashUnit,
  mapGameplayEventToSystemNames,
  resolveParticleBindings,
  sampleParticleShape,
} from './unityParticleRuntime';

export type UnitySystemRenderState = 'idle' | 'active' | 'rendered';

export interface UnitySystemStatus {
  name: string;
  label: string;
  particleCount: number;
  loop: boolean;
  activeInstances: number;
  spawnedCount: number;
  renderedFrames: number;
  state: UnitySystemRenderState;
}

export interface UnityParticleStatus {
  assetLoaded: {
    jsonLoaded: boolean;
    inventoryLoaded: boolean;
    sourceEngine: string;
    particlesTotal: number;
    systemsTotal: number;
    muzzleComponentsTotal: number;
    transformsTotal: number;
    materialsResolved: number;
    materialsMissing: number;
    customMeshesLoaded: number;
    customMeshesResolvedRefs: number;
    customMeshesTotal: number;
    customMeshesMissing: number;
    quadMeshes: number;
    exactPng: number;
    fuzzyPng: number;
    fallbackPng: number;
    texturesLoaded: number;
    shaderLimitationNote: string;
    warnings: string[];
  };
  effectRendered: {
    activeParticles: number;
    maxActiveParticles: number;
    totalSpawned: number;
    totalRenderedFrames: number;
    systems: UnitySystemStatus[];
  };
}

interface SystemRuntimeRecord {
  desc: UnityParticleSystemDescriptor;
  label: string;
  particles: UnityParticleDescriptor[];
  loop: boolean;
  activeInstances: number;
  spawnedCount: number;
  renderedFrames: number;
  hasEverRendered: boolean;
  loopEnabled: boolean;
  loopAnchor: THREE.Object3D | null;
  loopRespawnTimer: number;
  loopScaleBoost: number;
}

interface PooledParticleSlot {
  active: boolean;
  mesh: THREE.Mesh;
  quadGeo: THREE.PlaneGeometry;
  mat: THREE.MeshBasicMaterial;
  desc: UnityParticleDescriptor | null;
  binding: ResolvedParticleBinding | null;
  systemName: string;
  anchor: THREE.Object3D | null;
  age: number;
  lifeTime: number;
  seed: number;
  baseSizeX: number;
  baseSizeY: number;
  baseSizeZ: number;
  baseAlpha: number;
  localOffset: THREE.Vector3;
  velocity: THREE.Vector3;
  gravityDir: THREE.Vector3;
  gravity: number;
  initRotZ: number;
  rotVelZ: number;
  billboardType: number;
  hasSpriteSheet: boolean;
  rows: number;
  columns: number;
  hasUvEffector: boolean;
  isObjMesh: boolean;
  scaleFactor: number;
  lastFrameIdx: number;
  spawnWorldPos: THREE.Vector3;
  spawnWorldQuat: THREE.Quaternion;
  isLoopParticle: boolean;
  hasTickedOnce: boolean;
}

const MAX_ACTIVE_PARTICLES = 240;
const PER_PARTICLE_CAP_ONESHOT = 12;
const PER_PARTICLE_CAP_LOOP = 3;

const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpEuler = new THREE.Euler();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _sideAxis = new THREE.Vector3();
const _fwdAxis = new THREE.Vector3();

function setQuadUvRegion(
  geo: THREE.PlaneGeometry,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
): void {
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
}

/** Calibrates Wooduan SSJJParticle authoring units (cm-scale for world, smaller for muzzle) into Three.js FPS meters. */
function getSystemScaleProfile(systemName: string): {
  quadScale: number;
  objScale: number;
  posScale: number;
  velScale: number;
  maxSizeM: number;
  minSizeM: number;
  anchorBiasZ: number;
  maxOpacity: number;
} {
  if (/qiangkou/i.test(systemName)) {
    return {
      quadScale: 0.0085,
      objScale: 0.055,
      posScale: 0.005,
      velScale: 0.011,
      maxSizeM: 0.22,
      minSizeM: 0.025,
      anchorBiasZ: -0.02,
      maxOpacity: 0.85,
    };
  }
  if (/qiangshen/i.test(systemName)) {
    return {
      quadScale: 0.0045,
      objScale: 0.036,
      posScale: 0.004,
      velScale: 0.004,
      maxSizeM: 0.16,
      minSizeM: 0.02,
      anchorBiasZ: 0.24,
      maxOpacity: 0.65,
    };
  }
  if (/dianhu_/i.test(systemName)) {
    return {
      quadScale: 0.012,
      objScale: 0.06,
      posScale: 0.004,
      velScale: 0.012,
      maxSizeM: 0.45,
      minSizeM: 0.05,
      anchorBiasZ: 0,
      maxOpacity: 0.88,
    };
  }
  if (/dianhubaozha|dianhuduandian/i.test(systemName)) {
    return {
      quadScale: 0.0022,
      objScale: 0.075,
      posScale: 0.0028,
      velScale: 0.0085,
      maxSizeM: 1.05,
      minSizeM: 0.06,
      anchorBiasZ: 0,
      maxOpacity: 0.9,
    };
  }
  if (/huisu/i.test(systemName)) {
    return {
      quadScale: 0.0014,
      objScale: 0.05,
      posScale: 0.0022,
      velScale: 0.006,
      maxSizeM: 0.36,
      minSizeM: 0.025,
      anchorBiasZ: 0.18,
      maxOpacity: 0.82,
    };
  }
  if (/dianqiu/i.test(systemName)) {
    return {
      quadScale: 0.0038,
      objScale: 0.095,
      posScale: 0.0032,
      velScale: 0.009,
      maxSizeM: 0.95,
      minSizeM: 0.05,
      anchorBiasZ: 0,
      maxOpacity: 0.92,
    };
  }
  // yishang_gaoji / yishang_diji (compact weapon-side glow mark)
  return {
    quadScale: 0.001,
    objScale: 0.032,
    posScale: 0.002,
    velScale: 0.003,
    maxSizeM: 0.15,
    minSizeM: 0.02,
    anchorBiasZ: 0.28,
    maxOpacity: 0.55,
  };
}

/** Skips dark-matte backing planes & raw body-space wireframe decals that clip/obscure bright FPS daylight scenes. */
function shouldSkipParticleVisual(gameObjectName: string, systemName: string): boolean {
  const g = gameObjectName.toLowerCase();
  if (/^anse/.test(g)) return true; // Dark backing quads (暗色) designed for Unity dark multiply/alpha-blend shaders
  if (/w_meiying_p2_l_001|w_my_tx1/.test(g)) return true; // Full weapon body duplicate mesh/decal already loaded as OBJ
  if (/qiangshen|yishang/i.test(systemName) && /wenli|keji|lingxing|biaoji/.test(g)) return true; // Root-space flat decals float off-axis at muzzle anchor
  return false;
}

/** Inspects a loaded texture on a tiny canvas to detect opaque black backgrounds (must use AdditiveBlending). */
function detectTextureHasTransparentBg(tex: THREE.Texture): boolean {
  try {
    const img = tex.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
    if (!img) return false;
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) return false;
    ctx.drawImage(img as CanvasImageSource, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    const cornerIndices = [0, 15, 15 * 16, 15 * 16 + 15];
    let transparentCorners = 0;
    for (const idx of cornerIndices) {
      const a = data[idx * 4 + 3];
      if (a < 40) transparentCorners += 1;
    }
    return transparentCorners >= 3;
  } catch {
    return false;
  }
}

export function createInitialUnityParticleStatus(): UnityParticleStatus {
  return {
    assetLoaded: {
      jsonLoaded: false,
      inventoryLoaded: false,
      sourceEngine: 'Wooduan SSJJParticle',
      particlesTotal: 0,
      systemsTotal: 0,
      muzzleComponentsTotal: 0,
      transformsTotal: 0,
      materialsResolved: 0,
      materialsMissing: 0,
      customMeshesLoaded: 0,
      customMeshesResolvedRefs: 0,
      customMeshesTotal: 0,
      customMeshesMissing: 0,
      quadMeshes: 0,
      exactPng: 0,
      fuzzyPng: 0,
      fallbackPng: 0,
      texturesLoaded: 0,
      shaderLimitationNote:
        'Shader gốc SSJJParticle và liên kết _MainTex nằm trong bundle #2 nén nhị phân nên không chạy trực tiếp trên trình duyệt; runtime dùng lại thông số/curve/transform từ JSON chuyển đổi và map gần nhất sang PNG/OBJ cùng gói.',
      warnings: [],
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

/**
 * Runtime player Three.js cho 14 `SSJJParticleSystem` (133 `SSJJParticle`) từ
 * `public/assets/weapon/phantom_smg2_clone/vfx-converted/phantom-vfx-unity-converted.json`.
 *
 * - Tái sử dụng Texture PNG và Geometry OBJ đã nạp (có cache).
 * - Pool cố định MAX_ACTIVE_PARTICLES để tránh GC & rò bộ nhớ.
 * - Phân biệt trung thực `assetLoaded` vs `effectRendered`.
 */
export class UnityParticlePlayer {
  private scene: THREE.Scene;
  private maxAnisotropy: number;
  private onStatusChange?: () => void;
  private disposed = false;

  private jsonLoaded = false;
  private inventoryLoaded = false;
  private sourceEngine = 'Wooduan SSJJParticle';
  private muzzleComponentsTotal = 0;
  private transformsTotal = 0;
  private bindingsSummary: ResolvedVfxBindingsSummary | null = null;
  private warnings: string[] = [];

  private systems = new Map<string, SystemRuntimeRecord>();
  private textureCache = new Map<string, THREE.Texture>();
  private textureHasAlpha = new Map<string, boolean>();
  private objGeoCache = new Map<string, THREE.BufferGeometry>();
  private objLoadFailed = new Set<string>();
  private fallbackDotTex: THREE.CanvasTexture;

  private pool: PooledParticleSlot[] = [];
  private poolCursor = 0;
  private totalSpawned = 0;
  private totalRenderedFrames = 0;
  private statusEmitAccum = 0;
  private statusDirty = false;
  private spawnCounter = 1;

  constructor(
    scene: THREE.Scene,
    maxAnisotropy: number,
    onStatusChange?: () => void,
  ) {
    this.scene = scene;
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.onStatusChange = onStatusChange;
    this.fallbackDotTex = this.createFallbackSprite();

    // Pre-allocate capped mesh pool
    for (let i = 0; i < MAX_ACTIVE_PARTICLES; i++) {
      const quadGeo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({
        map: this.fallbackDotTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(quadGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);

      this.pool.push({
        active: false,
        mesh,
        quadGeo,
        mat,
        desc: null,
        binding: null,
        systemName: '',
        anchor: null,
        age: 0,
        lifeTime: 0.2,
        seed: 0.5,
        baseSizeX: 0.1,
        baseSizeY: 0.1,
        baseSizeZ: 0.1,
        baseAlpha: 1,
        localOffset: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        gravityDir: new THREE.Vector3(0, -1, 0),
        gravity: 0,
        initRotZ: 0,
        rotVelZ: 0,
        billboardType: 0,
        hasSpriteSheet: false,
      rows: 1,
      columns: 1,
      hasUvEffector: false,
      isObjMesh: false,
      scaleFactor: 1,
      lastFrameIdx: -1,
      spawnWorldPos: new THREE.Vector3(),
      spawnWorldQuat: new THREE.Quaternion(),
      isLoopParticle: false,
      hasTickedOnce: false,
      });
    }

    void this.initialize();
  }

  private createFallbackSprite(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.4, 'rgba(180,220,255,0.65)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private async initialize(): Promise<void> {
    const manifest = getPhantomAssetManifest();
    const jsonUrl = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${UNITY_CONVERTED_JSON_REL_PATH}`);
    const invUrl = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/inventory.json`);

    let json: UnityConvertedVfxJson | null = null;
    let invEntries: InventoryEntry[] = [];

    try {
      const res = await fetch(jsonUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      json = (await res.json()) as UnityConvertedVfxJson;
      this.jsonLoaded = true;
      this.sourceEngine = json.sourceEngine || this.sourceEngine;
      this.muzzleComponentsTotal = Array.isArray(json.muzzleComponents)
        ? json.muzzleComponents.length
        : 0;
      this.transformsTotal = Array.isArray(json.transforms) ? json.transforms.length : 0;
    } catch (err) {
      const msg = `Thiếu hoặc lỗi đọc JSON particle chuyển đổi (${UNITY_CONVERTED_JSON_REL_PATH}): ${
        err instanceof Error ? err.message : String(err)
      }`;
      this.warnings.push(msg);
      console.error(`[UnityParticlePlayer] ${msg}`);
      this.onStatusChange?.();
      return;
    }

    try {
      const res = await fetch(invUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = await res.json();
      if (Array.isArray(raw)) {
        invEntries = raw as InventoryEntry[];
        this.inventoryLoaded = true;
      }
    } catch (err) {
      const msg = `Thiếu inventory.json để tra cứu chéo bundle #2: ${
        err instanceof Error ? err.message : String(err)
      }`;
      this.warnings.push(msg);
      console.warn(`[UnityParticlePlayer] ${msg}`);
    }

    if (this.disposed) return;

    const lookup = buildInventoryLookup(invEntries);
    const summary = resolveParticleBindings(json, lookup, manifest.files);
    this.bindingsSummary = summary;
    for (const w of summary.warnings) {
      this.warnings.push(w);
      console.warn(`[UnityParticlePlayer] ${w}`);
    }

    // Build particle map and system runtime records
    const particleById = new Map<number, UnityParticleDescriptor>();
    for (const p of json.particles) {
      particleById.set(p.pathId, p);
    }

    for (const sysDesc of json.systems) {
      const parts: UnityParticleDescriptor[] = [];
      let anyLoop = false;
      for (const ref of sysDesc.settings.ssjjpaList ?? []) {
        const p = particleById.get(ref.m_PathID);
        if (p && (p.settings.m_Enabled ?? 1) !== 0) {
          parts.push(p);
          if ((p.settings.loop ?? 0) !== 0) anyLoop = true;
        }
      }
      this.systems.set(sysDesc.gameObject, {
        desc: sysDesc,
        label: buildSystemDisplayLabel(sysDesc.gameObject),
        particles: parts,
        loop: anyLoop,
        activeInstances: 0,
        spawnedCount: 0,
        renderedFrames: 0,
        hasEverRendered: false,
        loopEnabled: false,
        loopAnchor: null,
        loopRespawnTimer: 0,
        loopScaleBoost: 1,
      });
    }

    // Preload unique PNG textures referenced by resolved bindings
    const uniqueTexFiles = new Set<string>();
    const uniqueObjFiles = new Set<string>();
    for (const b of summary.bindingsByParticleId.values()) {
      if (b.textureFile) uniqueTexFiles.add(b.textureFile);
      if (b.meshKind === 'bundle_obj' && b.meshFile) uniqueObjFiles.add(b.meshFile);
    }

    const texLoader = new THREE.TextureLoader();
    await Promise.all(
      [...uniqueTexFiles].map(async (relFile) => {
        const url = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${relFile}`);
        try {
          const tex = await texLoader.loadAsync(url);
          if (this.disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = this.maxAnisotropy;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.needsUpdate = true;
          this.textureCache.set(relFile, tex);
          this.textureHasAlpha.set(relFile, detectTextureHasTransparentBg(tex));
        } catch (err) {
          const msg = `Lỗi nạp PNG particle (${relFile}): ${
            err instanceof Error ? err.message : String(err)
          }`;
          this.warnings.push(msg);
          console.warn(`[UnityParticlePlayer] ${msg}`);
        }
      }),
    );

    if (this.disposed) return;

    // Lazily parse unique bundle-#2 custom VFX OBJ meshes (cached across all particles)
    const objLoader = new OBJLoader();
    await Promise.all(
      [...uniqueObjFiles].map(async (relFile) => {
        const url = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${relFile}`);
        try {
          const obj = await objLoader.loadAsync(url);
          if (this.disposed) return;
          let foundGeo: THREE.BufferGeometry | null = null;
          obj.traverse((child) => {
            if (!foundGeo && child instanceof THREE.Mesh && child.geometry) {
              foundGeo = child.geometry.clone();
            }
          });
          if (foundGeo) {
            (foundGeo as THREE.BufferGeometry).computeBoundingBox();
            const bb = (foundGeo as THREE.BufferGeometry).boundingBox;
            if (bb) {
              const size = new THREE.Vector3();
              bb.getSize(size);
              const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
              // Normalize extreme authoring mesh bounds cleanly around 1 unit
              if (maxDim > 8 || maxDim < 0.05) {
                (foundGeo as THREE.BufferGeometry).scale(1 / maxDim, 1 / maxDim, 1 / maxDim);
              }
            }
            this.objGeoCache.set(relFile, foundGeo);
          } else {
            this.objLoadFailed.add(relFile);
          }
        } catch (err) {
          this.objLoadFailed.add(relFile);
          const msg = `Không nạp được VFX OBJ (${relFile}) — fallback Quad: ${
            err instanceof Error ? err.message : String(err)
          }`;
          this.warnings.push(msg);
          console.warn(`[UnityParticlePlayer] ${msg}`);
        }
      }),
    );

    if (this.disposed) return;
    console.info(
      `[UnityParticlePlayer] Đã nạp JSON (${json.particles.length} particles / ${json.systems.length} systems), ` +
        `${this.textureCache.size} PNG cache, ${this.objGeoCache.size} VFX OBJ cache. ` +
        `(Lưu ý: shader gốc SSJJParticle & _MainTex bundle #2 nén cần tái dựng trên Three.js)`,
    );
    this.statusDirty = true;
    this.onStatusChange?.();
  }

  public setLoopingSystemActive(
    systemName: string,
    active: boolean,
    anchor: THREE.Object3D | null,
    scaleBoost = 1,
  ): void {
    const rec = this.systems.get(systemName);
    if (!rec) return;
    rec.loopEnabled = active;
    rec.loopAnchor = anchor;
    rec.loopScaleBoost = scaleBoost;
    if (!active) {
      for (const slot of this.pool) {
        if (slot.active && slot.systemName === systemName && slot.isLoopParticle) {
          this.deactivateSlot(slot);
        }
      }
      this.statusDirty = true;
    } else if (rec.activeInstances === 0 && this.jsonLoaded && anchor) {
      this.spawnSystem(systemName, _tmpVecA.set(0, 0, 0), anchor, scaleBoost, true);
    }
  }

  public triggerEvent(
    event: GameplayVfxEvent,
    worldPos: THREE.Vector3,
    anchor?: THREE.Object3D | null,
    scaleBoost = 1,
  ): void {
    if (!this.jsonLoaded) return;
    const sysNames = mapGameplayEventToSystemNames(event);
    if (sysNames.length === 0) {
      console.warn(`[UnityParticlePlayer] Event VFX chưa ánh xạ: ${event}`);
      return;
    }
    for (const name of sysNames) {
      this.spawnSystem(name, worldPos, anchor ?? null, scaleBoost, false);
    }
  }

  private spawnSystem(
    systemName: string,
    worldPos: THREE.Vector3,
    anchor: THREE.Object3D | null,
    scaleBoost: number,
    isLoopPass: boolean,
  ): void {
    const rec = this.systems.get(systemName);
    const summary = this.bindingsSummary;
    if (!rec || !summary) return;

    const prof = getSystemScaleProfile(systemName);

    for (const p of rec.particles) {
      const s = p.settings;
      if ((s.isShow ?? 1) === 0 || (s.m_Enabled ?? 1) === 0) continue;
      if (isLoopPass && (s.loop ?? 0) === 0) continue;
      if (shouldSkipParticleVisual(p.gameObject, systemName)) continue;

      const binding = summary.bindingsByParticleId.get(`${p.pathId}`);
      if (!binding) continue;

      const requested = Math.max(1, Math.floor(s.ParticleNumber ?? 1));
      const count = Math.min(
        requested,
        isLoopPass ? PER_PARTICLE_CAP_LOOP : PER_PARTICLE_CAP_ONESHOT,
      );

      for (let i = 0; i < count; i++) {
        this.spawnSingleParticle(rec, p, binding, prof, worldPos, anchor, scaleBoost, isLoopPass);
      }
    }
    this.statusDirty = true;
  }

  private acquireSlot(): PooledParticleSlot {
    for (let k = 0; k < this.pool.length; k++) {
      const idx = (this.poolCursor + k) % this.pool.length;
      if (!this.pool[idx].active) {
        this.poolCursor = (idx + 1) % this.pool.length;
        return this.pool[idx];
      }
    }
    // Pool full: recycle oldest slot cleanly to maintain strict cap
    const slot = this.pool[this.poolCursor];
    this.deactivateSlot(slot);
    this.poolCursor = (this.poolCursor + 1) % this.pool.length;
    return slot;
  }

  private deactivateSlot(slot: PooledParticleSlot): void {
    if (!slot.active) return;
    slot.active = false;
    slot.mesh.visible = false;
    slot.desc = null;
    slot.binding = null;
    slot.anchor = null;
    slot.hasTickedOnce = false;
    const rec = this.systems.get(slot.systemName);
    if (rec && rec.activeInstances > 0) {
      rec.activeInstances -= 1;
    }
    slot.systemName = '';
  }

  private spawnSingleParticle(
    rec: SystemRuntimeRecord,
    p: UnityParticleDescriptor,
    binding: ResolvedParticleBinding,
    prof: ReturnType<typeof getSystemScaleProfile>,
    worldPos: THREE.Vector3,
    anchor: THREE.Object3D | null,
    scaleBoost: number,
    isLoopPass: boolean,
  ): void {
    const s = p.settings;
    const seed = hashUnit(this.spawnCounter++ * 1.37 + p.pathId * 0.001);
    const slot = this.acquireSlot();

    const lifeRaw = evalOneDValue(s.lifeTime, 0.25, seed, 0);
    const lifeTime = isLoopPass
      ? Math.max(0.45, Math.min(2.4, lifeRaw > 0.05 ? lifeRaw : 0.9))
      : Math.max(0.08, Math.min(1.6, lifeRaw > 0.02 ? lifeRaw : 0.22));

    const tex =
      (binding.textureFile && this.textureCache.get(binding.textureFile)) || this.fallbackDotTex;
    const cachedObjGeo =
      binding.meshKind === 'bundle_obj' && binding.meshFile
        ? this.objGeoCache.get(binding.meshFile)
        : undefined;

    if (cachedObjGeo) {
      slot.mesh.geometry = cachedObjGeo;
      slot.isObjMesh = true;
    } else {
      slot.mesh.geometry = slot.quadGeo;
      slot.isObjMesh = false;
    }

    // ALWAYS use AdditiveBlending for black-background textures so zero black rectangles ever appear
    const hasAlpha = binding.textureFile ? (this.textureHasAlpha.get(binding.textureFile) ?? false) : false;
    const preferNormal = hasAlpha && /w_my_tx|biaoji/.test(p.gameObject.toLowerCase());
    slot.mat.map = tex;
    slot.mat.blending = preferNormal ? THREE.NormalBlending : THREE.AdditiveBlending;
    slot.mat.opacity = 0;
    slot.mat.needsUpdate = true;

    const uniform = Math.max(0.01, s.uniformScale_ ?? 1);
    const unitScale = slot.isObjMesh ? prof.objScale : prof.quadScale;
    const rawSx = Math.abs(evalOneDValue(s.sizeX, 1, seed, 0)) || 1;
    const rawSy = Math.abs(evalOneDValue(s.sizeY, rawSx, hashUnit(seed + 4.1), 0)) || rawSx;
    const rawSz = Math.abs(evalOneDValue(s.sizeZ, 1, hashUnit(seed + 8.3), 0)) || 1;

    const clampDim = (raw: number) =>
      Math.max(
        prof.minSizeM,
        Math.min(prof.maxSizeM, raw * uniform * unitScale * scaleBoost),
      );

    slot.baseSizeX = clampDim(rawSx);
    slot.baseSizeY = clampDim(rawSy);
    slot.baseSizeZ = clampDim(rawSz);
    slot.baseAlpha = Math.max(
      0.08,
      Math.min(prof.maxOpacity, evalOneDValue(s.alpha, 0.78, seed, 0)),
    );

    const shapeSample = sampleParticleShape(s.shape, seed * 100 + this.spawnCounter);
    const localScaleX = Math.max(0.1, Math.min(2.2, Math.abs(binding.localScale.x || 1)));
    const lp = binding.localPosition;
    slot.localOffset.set(
      (lp.x + shapeSample.position.x) * prof.posScale * localScaleX,
      (lp.y + shapeSample.position.y) * prof.posScale * localScaleX,
      (lp.z + shapeSample.position.z) * prof.posScale * localScaleX + (anchor ? prof.anchorBiasZ : 0),
    );

    const speedRaw = Math.max(0, evalOneDValue(s.velocity, 0, hashUnit(seed + 2.7), 0));
    const speedM = Math.min(5.5, speedRaw * prof.velScale);
    slot.velocity.set(
      shapeSample.direction.x * speedM,
      shapeSample.direction.y * speedM,
      shapeSample.direction.z * speedM,
    );

    slot.gravity = (s.hasGravityEffector ?? 0) !== 0 ? Math.min(9.8, Math.abs(s.gravity ?? 0)) : 0;
    if (s.gravityDir) {
      slot.gravityDir.set(s.gravityDir.x, s.gravityDir.y, s.gravityDir.z).normalize();
    } else {
      slot.gravityDir.set(0, -1, 0);
    }

    slot.initRotZ = (evalOneDValue(s.rot, 0, hashUnit(seed + 6.2), 0) * Math.PI) / 180;
    slot.rotVelZ = (evalOneDValue(s.rotvelocity, 0, hashUnit(seed + 9.4), 0) * Math.PI) / 180;
    slot.billboardType = s.billboardType ?? 0;

    const rows = Math.max(1, Math.floor(s.rows ?? 1));
    const cols = Math.max(1, Math.floor(s.columns ?? 1));
    slot.hasSpriteSheet = (s.hasSpriteSheetEffector ?? 0) !== 0 && rows * cols > 1;
    slot.rows = rows;
    slot.columns = cols;
    slot.hasUvEffector = (s.hasUVEffector ?? 0) !== 0;
    slot.lastFrameIdx = -1;
    if (!slot.isObjMesh && !slot.hasSpriteSheet && !slot.hasUvEffector) {
      setQuadUvRegion(slot.quadGeo, 0, 0, 1, 1);
    }

    slot.active = true;
    slot.desc = p;
    slot.binding = binding;
    slot.systemName = rec.desc.gameObject;
    slot.anchor = anchor && (s.isWorldParticle ?? 0) === 0 ? anchor : null;
    slot.age = isLoopPass ? seed * lifeTime * 0.65 : 0;
    slot.lifeTime = lifeTime;
    slot.seed = seed;
    slot.scaleFactor = scaleBoost;
    slot.isLoopParticle = isLoopPass;
    slot.hasTickedOnce = false;

    if (slot.anchor) {
      slot.anchor.getWorldPosition(slot.spawnWorldPos);
      slot.anchor.getWorldQuaternion(slot.spawnWorldQuat);
    } else {
      slot.spawnWorldPos.copy(worldPos);
      slot.spawnWorldQuat.identity();
    }

    slot.mesh.visible = true;
    rec.activeInstances += 1;
    rec.spawnedCount += 1;
    this.totalSpawned += 1;
  }

  public update(dt: number, camera: THREE.Camera): void {
    if (this.disposed) return;

    // Keep looping systems alive when enabled and anchored
    if (this.jsonLoaded) {
      for (const rec of this.systems.values()) {
        if (!rec.loopEnabled || !rec.loopAnchor || !rec.loopAnchor.parent) continue;
        rec.loopRespawnTimer -= dt;
        if (rec.loopRespawnTimer <= 0 && rec.activeInstances < Math.min(20, rec.particles.length)) {
          rec.loopRespawnTimer = 0.24;
          rec.loopAnchor.getWorldPosition(_tmpVecA);
          this.spawnSystem(rec.desc.gameObject, _tmpVecA, rec.loopAnchor, rec.loopScaleBoost, true);
        }
      }
    }

    const touchedSystems = new Set<string>();

    for (const slot of this.pool) {
      if (!slot.active || !slot.desc) continue;
      slot.age += dt;
      if (slot.age >= slot.lifeTime) {
        this.deactivateSlot(slot);
        this.statusDirty = true;
        continue;
      }

      const t = slot.age / Math.max(0.001, slot.lifeTime);
      const s = slot.desc.settings;

      // Compute world position from anchor or spawn origin + local offset + velocity/gravity
      if (slot.anchor && slot.anchor.parent) {
        slot.anchor.getWorldPosition(slot.spawnWorldPos);
        slot.anchor.getWorldQuaternion(slot.spawnWorldQuat);
      }

      _tmpVecA.copy(slot.localOffset);
      _tmpVecA.addScaledVector(slot.velocity, slot.age);
      if (slot.gravity > 0) {
        _tmpVecA.addScaledVector(slot.gravityDir, 0.5 * slot.gravity * slot.age * slot.age * 0.08);
      }
      _tmpVecA.applyQuaternion(slot.spawnWorldQuat);
      slot.mesh.position.copy(slot.spawnWorldPos).add(_tmpVecA);

      // Evaluate curves from converted JSON
      const [sx, sy, sz] = evalSizeCurve(s, t);
      slot.mesh.scale.set(
        Math.max(0.002, slot.baseSizeX * sx),
        Math.max(0.002, slot.baseSizeY * sy),
        Math.max(0.002, slot.baseSizeZ * sz),
      );

      const alpha = evalAlphaCurve(s, t, slot.baseAlpha);
      // Smooth edge fade for short bursts so nothing pops harshly
      const edgeFade = t < 0.08 ? t / 0.08 : t > 0.85 ? (1 - t) / 0.15 : 1;
      slot.mat.opacity = Math.max(0, Math.min(1, alpha * edgeFade));

      const [cr, cg, cb] = evalColorCurve(s, t, slot.seed);
      slot.mat.color.setRGB(cr, cg, cb);

      // Sprite-sheet animation and UV scrolling on quads (never mutate shared OBJ UVs)
      if (!slot.isObjMesh && (slot.hasSpriteSheet || slot.hasUvEffector)) {
        let u0 = 0;
        let v0 = 0;
        let u1 = 1;
        let v1 = 1;
        if (slot.hasSpriteSheet) {
          const total = slot.rows * slot.columns;
          const idx = Math.min(total - 1, Math.floor(t * total));
          [u0, v0, u1, v1] = computeSpriteSheetUv(slot.rows, slot.columns, idx);
        }
        if (slot.hasUvEffector) {
          const [du, dv] = evalUvOffset(s, t);
          u0 += du;
          u1 += du;
          v0 += dv;
          v1 += dv;
        }
        setQuadUvRegion(slot.quadGeo, u0, v0, u1, v1);
      }

      // Billboard orientation matching Unity billboardType (0=camera, 1=stretched, 4=mesh-locked)
      const rotZ = slot.initRotZ + slot.rotVelZ * slot.age;
      if (slot.billboardType === 0) {
        slot.mesh.quaternion.copy(camera.quaternion);
        if (Math.abs(rotZ) > 0.001) slot.mesh.rotateZ(rotZ);
      } else if (slot.billboardType === 1 && slot.velocity.lengthSq() > 0.0001) {
        _fwdAxis.copy(slot.velocity).applyQuaternion(slot.spawnWorldQuat).normalize();
        _tmpVecB.subVectors(camera.position, slot.mesh.position).normalize();
        _sideAxis.crossVectors(_fwdAxis, _tmpVecB);
        if (_sideAxis.lengthSq() < 0.001) _sideAxis.crossVectors(_fwdAxis, _upAxis);
        _sideAxis.normalize();
        _tmpVecB.crossVectors(_sideAxis, _fwdAxis).normalize();
        _lookMat.makeBasis(_fwdAxis, _sideAxis, _tmpVecB);
        slot.mesh.quaternion.setFromRotationMatrix(_lookMat);
      } else {
        const q = slot.binding?.localRotation;
        if (q) {
          _tmpQuat.set(q.x, q.y, q.z, q.w);
          slot.mesh.quaternion.copy(slot.spawnWorldQuat).multiply(_tmpQuat);
        } else {
          slot.mesh.quaternion.copy(slot.spawnWorldQuat);
        }
        if (Math.abs(rotZ) > 0.001) {
          _tmpEuler.set(0, 0, rotZ);
          _tmpQuat.setFromEuler(_tmpEuler);
          slot.mesh.quaternion.multiply(_tmpQuat);
        }
      }

      slot.hasTickedOnce = true;
      touchedSystems.add(slot.systemName);
    }

    if (touchedSystems.size > 0) {
      this.totalRenderedFrames += 1;
      for (const name of touchedSystems) {
        const rec = this.systems.get(name);
        if (rec) {
          rec.renderedFrames += 1;
          rec.hasEverRendered = true;
        }
      }
      this.statusDirty = true;
    }

    // Throttle React HUD status emission (~4 Hz) to keep FPS smooth
    this.statusEmitAccum += dt;
    if (this.statusDirty && this.statusEmitAccum >= 0.25) {
      this.statusEmitAccum = 0;
      this.statusDirty = false;
      this.onStatusChange?.();
    }
  }

  public getStatus(): UnityParticleStatus {
    let activeParticles = 0;
    const systemsList: UnitySystemStatus[] = [];
    for (const rec of this.systems.values()) {
      activeParticles += rec.activeInstances;
      systemsList.push({
        name: rec.desc.gameObject,
        label: rec.label,
        particleCount: rec.particles.length,
        loop: rec.loop,
        activeInstances: rec.activeInstances,
        spawnedCount: rec.spawnedCount,
        renderedFrames: rec.renderedFrames,
        state:
          rec.activeInstances > 0
            ? 'active'
            : rec.hasEverRendered
              ? 'rendered'
              : 'idle',
      });
    }

    const s = this.bindingsSummary;
    const customMeshesTotal = s ? s.customMeshesResolved + s.customMeshesMissing : 0;

    return {
      assetLoaded: {
        jsonLoaded: this.jsonLoaded,
        inventoryLoaded: this.inventoryLoaded,
        sourceEngine: this.sourceEngine,
        particlesTotal: s?.totalParticles ?? 0,
        systemsTotal: this.systems.size,
        muzzleComponentsTotal: this.muzzleComponentsTotal,
        transformsTotal: this.transformsTotal,
        materialsResolved: s?.materialsResolved ?? 0,
        materialsMissing: s?.materialsMissing ?? 0,
        customMeshesLoaded: this.objGeoCache.size,
        customMeshesResolvedRefs: s?.customMeshesResolved ?? 0,
        customMeshesTotal,
        customMeshesMissing: (s?.customMeshesMissing ?? 0) + this.objLoadFailed.size,
        quadMeshes: s?.quadMeshes ?? 0,
        exactPng: s?.exactPngCount ?? 0,
        fuzzyPng: s?.fuzzyPngCount ?? 0,
        fallbackPng: s?.fallbackPngCount ?? 0,
        texturesLoaded: this.textureCache.size,
        shaderLimitationNote:
          'Shader gốc SSJJParticle và liên kết _MainTex nằm trong bundle #2 nén nhị phân nên không chạy trực tiếp trên trình duyệt; runtime dùng lại thông số/curve/transform từ JSON chuyển đổi và map gần nhất sang PNG/OBJ cùng gói.',
        warnings: [...this.warnings],
      },
      effectRendered: {
        activeParticles,
        maxActiveParticles: MAX_ACTIVE_PARTICLES,
        totalSpawned: this.totalSpawned,
        totalRenderedFrames: this.totalRenderedFrames,
        systems: systemsList,
      },
    };
  }

  public dispose(): void {
    this.disposed = true;
    for (const slot of this.pool) {
      slot.mesh.removeFromParent();
      slot.quadGeo.dispose();
      slot.mat.dispose();
    }
    for (const geo of this.objGeoCache.values()) geo.dispose();
    this.objGeoCache.clear();
    for (const tex of this.textureCache.values()) tex.dispose();
    this.textureCache.clear();
    this.textureHasAlpha.clear();
    this.fallbackDotTex.dispose();
    this.systems.clear();
  }
}
