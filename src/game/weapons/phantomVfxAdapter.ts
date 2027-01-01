import * as THREE from 'three';
import {
  PHANTOM_PACK_SUBPATH,
  getPhantomAssetManifest,
  resolvePublicAssetUrl,
} from './phantomAssetManifest';
import {
  PHANTOM_VFX_CONFIG_FILES,
  PHANTOM_VFX_SPRITE_DEFS,
  ParsedVfxConfigs,
  VfxSpriteDefinition,
  VfxSpriteRole,
  buildEmptyParsedVfxConfigs,
  countMissingSoundClips,
  parseEffectConfigXml,
  parseParticleEffectConfigXml,
  parseParticleLogicXml,
  parseParticleRelativeXml,
  parseSoundConfigXml,
} from './phantomVfxConfig';
import {
  UnityParticlePlayer,
  UnityParticleStatus,
} from './unityParticlePlayer';

export type EffectHand = 'right' | 'left';

export interface VfxEffectStatusItem {
  id: string;
  label: string;
  configRef: string;
  assetState: 'png_reconstructed' | 'procedural_only' | 'missing_asset';
  assetNote: string;
  runtimeState: 'idle' | 'active' | 'played';
  playCount: number;
}

export interface PhantomVfxCounters {
  muzzleTracers: number;
  leftMuzzleTracers: number;
  hitBursts: number;
  electricOrbsLaunched: number;
  electricOrbsExploded: number;
  skillBursts: number;
  reloads: number;
  modeSwitches: number;
}

export interface PhantomVfxStatus {
  mode: 'loading' | 'ready' | 'partial' | 'fallback';
  reconstructedLabel: string;
  configsLoaded: string[];
  parsedEffectCount: number;
  uf3dPrefabCount: number;
  missingAudioEventIds: string[];
  spritesLoaded: number;
  spritesTotal: number;
  loadedSpriteLabels: string[];
  warnings: string[];
  counters: PhantomVfxCounters;
  effects: VfxEffectStatusItem[];
  orbCooldownRemainingSec: number;
  activeOrbs: number;
  unityRuntime: UnityParticleStatus;
}

interface MuzzleAssembly {
  anchor: THREE.Group;
  quadA: THREE.Mesh;
  quadB: THREE.Mesh;
  disc: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  timer: number;
  auraGroup: THREE.Group;
  auraPlanes: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    phase: number;
    frameIndex: number;
    frameTimer: number;
  }>;
  glowMeshes: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseScale: number;
    baseOpacity: number;
    phase: number;
  }>;
  finMeshes: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseY: number;
    baseOpacity: number;
    phase: number;
  }>;
}

interface PooledTracerArc {
  group: THREE.Group;
  quadA: THREE.Mesh;
  quadB: THREE.Mesh;
  laserPlane: THREE.Mesh;
  laserMat: THREE.MeshBasicMaterial;
  mat: THREE.MeshBasicMaterial;
  coreLine: THREE.Line;
  corePosAttr: THREE.BufferAttribute;
  coreMat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
  frameTimer: number;
  frameIndex: number;
}

interface PooledSpriteBurst {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  cols: number;
  rows: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  spinSpeed: number;
  baseOpacity: number;
  frameIndex: number;
  cycleFrames: boolean;
}

interface PooledSparkSprite {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface PooledElectricOrb {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  arcMeshA: THREE.Mesh;
  arcMeshB: THREE.Mesh;
  arcMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  trailTimer: number;
  frameTimer: number;
  frameIndex: number;
}

export interface OrbExplosionHit {
  position: THREE.Vector3;
  radius: number;
}

const ELECTRIC_ORB_COOLDOWN_SEC = 1.6;
const ELECTRIC_ORB_SPEED = 18;
const ELECTRIC_ORB_MAX_LIFE = 3.2;
const ELECTRIC_ORB_SPLASH_RADIUS = 4.2;
const MUZZLE_FLASH_DURATION = 0.115;

const _dir = new THREE.Vector3();
const _upRef = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();
const _mid = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _stepRay = new THREE.Raycaster();
const _stepDir = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _leftMuzzleWorld = new THREE.Vector3();

function setQuadUvFrame(
  geo: THREE.BufferGeometry,
  cols: number,
  rows: number,
  frameIndex: number,
): void {
  const safeTotal = Math.max(1, cols * rows);
  const idx = ((frameIndex % safeTotal) + safeTotal) % safeTotal;
  const col = idx % cols;
  const row = Math.floor(idx / cols);
  const u0 = col / cols;
  const u1 = (col + 1) / cols;
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
}

function createProceduralDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(160,235,255,0.8)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createProceduralLineTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d8f8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    for (let x = 16; x < w; x += 16) {
      ctx.lineTo(x, h / 2 + (Math.random() - 0.5) * 14);
    }
    ctx.lineTo(w, h / 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createEnergyBladeFinTexture(isLeft: boolean): THREE.CanvasTexture {
  const w = 96;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(w * 0.16, h * 0.98);
    ctx.lineTo(w * 0.78, h * 0.98);
    ctx.lineTo(w * 0.92, h * 0.14);
    ctx.lineTo(w * 0.56, h * 0.04);
    ctx.lineTo(w * 0.08, h * 0.22);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, h, 0, 0);
    if (isLeft) {
      grad.addColorStop(0, 'rgba(130, 255, 110, 0.96)');
      grad.addColorStop(0.28, 'rgba(54, 240, 74, 0.90)');
      grad.addColorStop(0.70, 'rgba(28, 212, 82, 0.66)');
      grad.addColorStop(1, 'rgba(20, 190, 70, 0.18)');
    } else {
      grad.addColorStop(0, 'rgba(128, 108, 255, 0.85)');
      grad.addColorStop(0.35, 'rgba(66, 86, 255, 0.62)');
      grad.addColorStop(0.80, 'rgba(218, 52, 210, 0.30)');
      grad.addColorStop(1, 'rgba(92, 92, 255, 0.06)');
    }
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.94);
    ctx.lineTo(w * 0.60, h * 0.94);
    ctx.lineTo(w * 0.72, h * 0.14);
    ctx.lineTo(w * 0.44, h * 0.18);
    ctx.closePath();
    ctx.fillStyle = isLeft ? 'rgba(220, 255, 165, 0.78)' : 'rgba(215, 195, 255, 0.55)';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.16, h * 0.98);
    ctx.lineTo(w * 0.78, h * 0.98);
    ctx.lineTo(w * 0.92, h * 0.14);
    ctx.lineTo(w * 0.56, h * 0.04);
    ctx.lineTo(w * 0.08, h * 0.22);
    ctx.closePath();
    ctx.strokeStyle = isLeft ? 'rgba(18, 168, 42, 0.92)' : 'rgba(84, 62, 240, 0.78)';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createInitialEffectsRegistry(): VfxEffectStatusItem[] {
  return [
    {
      id: 'muzzle_r',
      label: 'Muzzle flash (phải)',
      configRef: 'weapon_particle_fire_effect · qiangkou_R.uf3d',
      assetState: 'png_reconstructed',
      assetNote: 'fire_7_4.png (tái dựng từ .uf3d)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'muzzle_l',
      label: 'Muzzle flash (trái · dual)',
      configRef: 'weapon_left_particle_fire_effect · qiangkou_L.uf3d',
      assetState: 'png_reconstructed',
      assetNote: 'fire_7_4.png (tái dựng khi bật Skill)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'aura_r',
      label: 'Hào quang điện xanh/tím (phải)',
      configRef: 'weapon_particle_effect · TX_XL_SD_001_8 / H_glow_29_2',
      assetState: 'png_reconstructed',
      assetNote: 'TX_XL_SD_001_8 + H_glow_29_2 (tái dựng theo ảnh mẫu)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'aura_l',
      label: 'Vây xanh lá & sét đỏ (trái · dual)',
      configRef: 'weapon_left_particle_effect · TX_XL_SD_004_7 + fins',
      assetState: 'png_reconstructed',
      assetNote: 'TX_XL_SD_004_7 + H_glow_29_2 + fin procedural',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'tracer_r',
      label: 'Tia điện tracer (phải)',
      configRef: 'lineLinkType=2002 · dianhu_R',
      assetState: 'png_reconstructed',
      assetNote: 'TX_SD_401_3.png (tái dựng từ .uf3d)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'tracer_l',
      label: 'Tia điện tracer (trái · dual)',
      configRef: 'lineLinkType=2003/2004 · dianhu_L',
      assetState: 'png_reconstructed',
      assetNote: 'TX_SD_401_3.png (tái dựng khi dual)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'hit_r',
      label: 'Impact sét trúng đích (phải)',
      configRef: 'eventId=100182 · dianhubaozha_R',
      assetState: 'png_reconstructed',
      assetNote: 'leidian015_1 + lizi008_6 (tái dựng)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'hit_l',
      label: 'Impact sét trúng đích (trái)',
      configRef: 'eventId=100186 · dianhubaozha_L',
      assetState: 'png_reconstructed',
      assetNote: 'leidian015_1 + H_kuosan_012_10 (tái dựng)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'skill_burst',
      label: 'Kích hoạt Skill / Dual Wield',
      configRef: 'eventId=100184 · huisu / status=1600106',
      assetState: 'png_reconstructed',
      assetNote: 'H_kuosan_012_10 + leidian015_1 (tái dựng)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'electric_ball',
      label: 'Cầu điện phụ [V]',
      configRef: 'moveEntity=PHANTOM_SMG_ELECTRIC_BALL · dianqiu',
      assetState: 'png_reconstructed',
      assetNote: 'glow_57_11 + leidian015_1 (tái dựng)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'sound_100185',
      label: 'Âm thanh bắn',
      configRef: 'eventId=100185 · phantom_smg_fire3.mp3',
      assetState: 'missing_asset',
      assetNote: 'Thiếu .mp3 → Web Audio tổng hợp',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'sound_100183',
      label: 'Âm thanh nổ cầu điện',
      configRef: 'eventId=100183 · phantom_smg_explode.mp3',
      assetState: 'missing_asset',
      assetNote: 'Thiếu .mp3 → Web Audio tổng hợp',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'sound_100187',
      label: 'Âm thanh bắn biến thể',
      configRef: 'eventId=100187 · phantom_smg_fire4..mp3',
      assetState: 'missing_asset',
      assetNote: 'Thiếu .mp3 (lỗi .. trong XML) → Web Audio',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'anim_reload',
      label: 'Animation nạp đạn [R]',
      configRef: 'action=phantom_smg_reload (TORSO_RELOAD)',
      assetState: 'procedural_only',
      assetNote: 'Tái dựng procedural (chưa có clip web)',
      runtimeState: 'idle',
      playCount: 0,
    },
    {
      id: 'anim_mode',
      label: 'Animation đổi chế độ/dual [B/E]',
      configRef: 'action=phantom_smg_change / change2',
      assetState: 'procedural_only',
      assetNote: 'Tái dựng procedural (chưa có clip web)',
      runtimeState: 'idle',
      playCount: 0,
    },
  ];
}

/**
 * Effect adapter cho Phantom II trên Three.js renderer (hỗ trợ Dual Wield khi bật Skill E/Q).
 * - Tái sử dụng toàn bộ Texture PNG đã nạp (không tạo lại texture mỗi phát bắn)
 * - Pool cố định cho tracer, hit burst, shockwave, sparks, electric orbs và tự dọn sau lifetime
 * - Theo dõi trung thực từng effect (chỉ báo 'active'/'played' sau khi thực sự phát trong game)
 */
export class PhantomVfxAdapter {
  private scene: THREE.Scene;
  private maxAnisotropy: number;
  private onStatusChange?: (status: PhantomVfxStatus) => void;
  private disposed = false;

  private loadedTextures = new Map<VfxSpriteRole, THREE.Texture>();
  private fallbackDotTex: THREE.CanvasTexture;
  private fallbackLineTex: THREE.CanvasTexture;
  private leftFinTex: THREE.CanvasTexture;
  private rightFinTex: THREE.CanvasTexture;
  private configs: ParsedVfxConfigs = buildEmptyParsedVfxConfigs();
  private configsLoaded: string[] = [];
  private missingAudioEventIds: string[] = [];
  private warnings: string[] = [];
  private loadedSpriteLabels: string[] = [];
  private adapterMode: PhantomVfxStatus['mode'] = 'loading';
  private effectsMap = new Map<string, VfxEffectStatusItem>();
  private effectsList: VfxEffectStatusItem[] = [];

  private counters: PhantomVfxCounters = {
    muzzleTracers: 0,
    leftMuzzleTracers: 0,
    hitBursts: 0,
    electricOrbsLaunched: 0,
    electricOrbsExploded: 0,
    skillBursts: 0,
    reloads: 0,
    modeSwitches: 0,
  };

  // Dual muzzle/aura assemblies (right = normal & skill, left = skill dual wield only)
  private rightMuzzle: MuzzleAssembly;
  private leftMuzzle: MuzzleAssembly;

  // Pooled effect layers
  private tracers: PooledTracerArc[] = [];
  private tracerCursor = 0;
  private hitBursts: PooledSpriteBurst[] = [];
  private hitBurstCursor = 0;
  private shockwaves: PooledSpriteBurst[] = [];
  private shockwaveCursor = 0;
  private sparks: PooledSparkSprite[] = [];
  private sparkCursor = 0;
  private orbs: PooledElectricOrb[] = [];
  private orbCursor = 0;
  private orbCooldownSec = 0;

  // Skill activation light burst
  private skillLight: THREE.PointLight;
  private skillLightTimer = 0;

  // Converted Unity SSJJParticle runtime player
  private unityPlayer: UnityParticlePlayer;

  private disposableGeos: THREE.BufferGeometry[] = [];
  private disposableMats: THREE.Material[] = [];

  constructor(
    scene: THREE.Scene,
    rightMuzzleParent: THREE.Object3D,
    leftMuzzleParent: THREE.Object3D | null,
    maxAnisotropy: number,
    onStatusChange?: (status: PhantomVfxStatus) => void,
  ) {
    this.scene = scene;
    this.maxAnisotropy = Math.max(1, maxAnisotropy);
    this.onStatusChange = onStatusChange;

    this.effectsList = createInitialEffectsRegistry();
    for (const item of this.effectsList) {
      this.effectsMap.set(item.id, item);
    }

    this.fallbackDotTex = createProceduralDotTexture();
    this.fallbackLineTex = createProceduralLineTexture();
    this.leftFinTex = createEnergyBladeFinTexture(true);
    this.rightFinTex = createEnergyBladeFinTexture(false);

    this.rightMuzzle = this.createMuzzleAssembly(false);
    this.leftMuzzle = this.createMuzzleAssembly(true);
    this.leftMuzzle.auraGroup.visible = false; // Left aura OFF until Skill Dual Wield turns ON

    this.skillLight = new THREE.PointLight(0x4bf0ff, 0, 8.5);
    this.rightMuzzle.anchor.add(this.skillLight);

    this.attachMuzzleParent(rightMuzzleParent);
    if (leftMuzzleParent) {
      this.attachLeftMuzzleParent(leftMuzzleParent);
    }

    // Pooled tracer electric arc ribbons + core lines (16 slots for rapid dual-wield fire)
    for (let i = 0; i < 16; i++) {
      const group = new THREE.Group();
      group.visible = false;
      group.frustumCulled = false;

      const ribbonGeoA = new THREE.PlaneGeometry(1, 0.13);
      setQuadUvFrame(ribbonGeoA, 1, 4, i % 4);
      const ribbonGeoB = new THREE.PlaneGeometry(1, 0.13);
      setQuadUvFrame(ribbonGeoB, 1, 4, (i + 1) % 4);
      this.disposableGeos.push(ribbonGeoA, ribbonGeoB);

      const mat = new THREE.MeshBasicMaterial({
        map: this.fallbackLineTex,
        color: 0xffe49e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(mat);

      const quadA = new THREE.Mesh(ribbonGeoA, mat);
      const quadB = new THREE.Mesh(ribbonGeoB, mat);
      quadB.rotation.x = Math.PI / 2;

      const laserGeo = new THREE.PlaneGeometry(1, 0.026);
      this.disposableGeos.push(laserGeo);
      const laserMat = new THREE.MeshBasicMaterial({
        color: 0x6dff5c,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(laserMat);
      const laserPlane = new THREE.Mesh(laserGeo, laserMat);
      laserPlane.rotation.x = Math.PI / 4;

      group.add(quadA, quadB, laserPlane);
      this.scene.add(group);

      const coreArr = new Float32Array(6);
      const corePosAttr = new THREE.BufferAttribute(coreArr, 3);
      const coreGeo = new THREE.BufferGeometry();
      coreGeo.setAttribute('position', corePosAttr);
      this.disposableGeos.push(coreGeo);
      const coreMat = new THREE.LineBasicMaterial({
        color: 0xffd07a,
        transparent: true,
        opacity: 0,
      });
      this.disposableMats.push(coreMat);
      const coreLine = new THREE.Line(coreGeo, coreMat);
      coreLine.visible = false;
      coreLine.frustumCulled = false;
      this.scene.add(coreLine);

      this.tracers.push({
        group,
        quadA,
        quadB,
        laserPlane,
        laserMat,
        mat,
        coreLine,
        corePosAttr,
        coreMat,
        life: 0,
        maxLife: 0.17,
        frameTimer: 0,
        frameIndex: i % 4,
      });
    }

    // Pooled target hit electric bursts (leidian015_1.png, 2x2 transparent)
    for (let i = 0; i < 12; i++) {
      const geo = new THREE.PlaneGeometry(1, 1);
      setQuadUvFrame(geo, 2, 2, i % 4);
      this.disposableGeos.push(geo);
      const mat = new THREE.MeshBasicMaterial({
        map: this.fallbackDotTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.hitBursts.push({
        mesh,
        mat,
        cols: 2,
        rows: 2,
        life: 0,
        maxLife: 0.24,
        startScale: 0.35,
        endScale: 0.95,
        spinSpeed: 2.2,
        baseOpacity: 0.98,
        frameIndex: i % 4,
        cycleFrames: true,
      });
    }

    // Pooled shockwave rings (H_kuosan_012_10.png, additive starburst)
    for (let i = 0; i < 6; i++) {
      const geo = new THREE.PlaneGeometry(1, 1);
      this.disposableGeos.push(geo);
      const mat = new THREE.MeshBasicMaterial({
        map: this.fallbackDotTex,
        color: 0xff5ca8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({
        mesh,
        mat,
        cols: 1,
        rows: 1,
        life: 0,
        maxLife: 0.32,
        startScale: 0.25,
        endScale: 1.5,
        spinSpeed: 1.5,
        baseOpacity: 0.95,
        frameIndex: 0,
        cycleFrames: false,
      });
    }

    // Pooled gravity sparks (lizi008_6.png, additive)
    for (let i = 0; i < 56; i++) {
      const geo = new THREE.PlaneGeometry(0.11, 0.11);
      this.disposableGeos.push(geo);
      const mat = new THREE.MeshBasicMaterial({
        map: this.fallbackDotTex,
        color: 0xffc66e,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.28,
        baseScale: 1,
      });
    }

    // Pooled secondary fire electric orbs (PHANTOM_SMG_ELECTRIC_BALL / glow_57_11.png)
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const coreGeo = new THREE.PlaneGeometry(0.84, 0.84);
      this.disposableGeos.push(coreGeo);
      const coreMat = new THREE.MeshBasicMaterial({
        map: this.fallbackDotTex,
        color: 0x8beeff,
        transparent: true,
        opacity: 0.96,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(coreMat);
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);

      const arcGeo = new THREE.PlaneGeometry(1.14, 1.14);
      setQuadUvFrame(arcGeo, 2, 2, 0);
      this.disposableGeos.push(arcGeo);
      const arcMat = new THREE.MeshBasicMaterial({
        map: this.fallbackDotTex,
        color: 0xdff8ff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(arcMat);
      const arcMeshA = new THREE.Mesh(arcGeo, arcMat);
      const arcMeshB = new THREE.Mesh(arcGeo, arcMat);

      const light = new THREE.PointLight(0x45d8ff, 3.2, 9);
      group.add(coreMesh, arcMeshA, arcMeshB, light);
      this.scene.add(group);

      this.orbs.push({
        group,
        coreMesh,
        coreMat,
        arcMeshA,
        arcMeshB,
        arcMat,
        light,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: ELECTRIC_ORB_MAX_LIFE,
        trailTimer: 0,
        frameTimer: 0,
        frameIndex: 0,
      });
    }

    this.unityPlayer = new UnityParticlePlayer(this.scene, this.maxAnisotropy, () => {
      if (!this.disposed) this.emitStatus();
    });

    void this.loadDecodedConfigsAndSprites();
  }

  private createMuzzleAssembly(isLeft: boolean): MuzzleAssembly {
    const anchor = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      map: this.fallbackDotTex,
      color: 0xffd27a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposableMats.push(mat);

    const muzzleGeo = new THREE.PlaneGeometry(0.28, 0.28);
    this.disposableGeos.push(muzzleGeo);
    setQuadUvFrame(muzzleGeo, 2, 2, 0);

    const quadA = new THREE.Mesh(muzzleGeo, mat);
    quadA.rotation.y = Math.PI / 2;
    quadA.position.z = -0.05;
    quadA.visible = false;

    const quadB = new THREE.Mesh(muzzleGeo, mat);
    quadB.rotation.set(Math.PI / 2, 0, Math.PI / 4);
    quadB.position.z = -0.05;
    quadB.visible = false;

    const discGeo = new THREE.PlaneGeometry(0.24, 0.24);
    this.disposableGeos.push(discGeo);
    setQuadUvFrame(discGeo, 2, 2, 0);
    const disc = new THREE.Mesh(discGeo, mat);
    disc.position.z = -0.025;
    disc.visible = false;

    const light = new THREE.PointLight(0xffb85c, 0, 3.2);
    anchor.add(quadA, quadB, disc, light);

    const auraGroup = new THREE.Group();
    const xSign = isLeft ? -1 : 1;
    const auraOffsets: Array<{pos: [number, number, number]; rot: [number, number, number]; scale: [number, number]}> = [
      {pos: [-0.068 * xSign, 0.01, 0.16], rot: [0, Math.PI / 2, 0.08 * xSign], scale: [0.48, 0.18]},
      {pos: [0.062 * xSign, 0.015, 0.24], rot: [0, Math.PI / 2, -0.06 * xSign], scale: [0.44, 0.17]},
      {pos: [0, 0.08, 0.22], rot: [Math.PI / 2.2, 0, Math.PI / 2], scale: [0.44, 0.16]},
      {pos: [-0.04 * xSign, -0.03, 0.36], rot: [0, Math.PI / 2, 0.14 * xSign], scale: [0.38, 0.15]},
    ];
    const auraPlanes: MuzzleAssembly['auraPlanes'] = [];
    for (let i = 0; i < auraOffsets.length; i++) {
      const cfg = auraOffsets[i];
      const geo = new THREE.PlaneGeometry(cfg.scale[0], cfg.scale[1]);
      setQuadUvFrame(geo, 1, 4, i % 4);
      this.disposableGeos.push(geo);
      const auraMat = new THREE.MeshBasicMaterial({
        map: this.fallbackLineTex,
        color: isLeft ? 0xff4c91 : 0x6f7dff,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(auraMat);
      const mesh = new THREE.Mesh(geo, auraMat);
      mesh.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      mesh.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
      auraGroup.add(mesh);
      auraPlanes.push({
        mesh,
        mat: auraMat,
        phase: i * 1.9 + (isLeft ? 2.4 : 0),
        frameIndex: i % 4,
        frameTimer: i * 0.03,
      });
    }

    const glowDefs: Array<{pos: [number, number, number]; scale: number; color: number; opacity: number}> = isLeft
      ? [
          {pos: [0, 0.0, 0.0], scale: 0.30, color: 0xff0d4b, opacity: 0.52},
          {pos: [0.025, 0.015, 0.22], scale: 0.38, color: 0xff1a58, opacity: 0.28},
          {pos: [-0.01, -0.02, 0.44], scale: 0.40, color: 0xff2f75, opacity: 0.24},
          {pos: [0.01, -0.06, 0.30], scale: 0.26, color: 0x2de856, opacity: 0.22},
        ]
      : [
          {pos: [0, 0.0, 0.0], scale: 0.30, color: 0x2944ff, opacity: 0.52},
          {pos: [-0.025, 0.015, 0.22], scale: 0.40, color: 0x1a38ff, opacity: 0.32},
          {pos: [0.01, -0.015, 0.44], scale: 0.42, color: 0xb02eff, opacity: 0.30},
          {pos: [-0.01, -0.055, 0.30], scale: 0.26, color: 0x3258ff, opacity: 0.24},
        ];

    const glowMeshes: MuzzleAssembly['glowMeshes'] = [];
    const glowGeo = new THREE.PlaneGeometry(1, 1);
    this.disposableGeos.push(glowGeo);
    for (let i = 0; i < glowDefs.length; i++) {
      const g = glowDefs[i];
      const gMat = new THREE.MeshBasicMaterial({
        map: this.fallbackDotTex,
        color: g.color,
        transparent: true,
        opacity: g.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(gMat);
      const mesh = new THREE.Mesh(glowGeo, gMat);
      mesh.position.set(g.pos[0], g.pos[1], g.pos[2]);
      mesh.scale.setScalar(g.scale);
      auraGroup.add(mesh);
      glowMeshes.push({
        mesh,
        mat: gMat,
        baseScale: g.scale,
        baseOpacity: g.opacity,
        phase: i * 1.4 + (isLeft ? 1.1 : 0),
      });
    }

    const finMeshes: MuzzleAssembly['finMeshes'] = [];
    const finGeo = new THREE.PlaneGeometry(0.056, 0.132);
    this.disposableGeos.push(finGeo);
    const finTex = isLeft ? this.leftFinTex : this.rightFinTex;

    const finLayout: Array<{pos: [number, number, number]; rot: [number, number, number]; scale: [number, number]; op: number}> = isLeft
      ? [
          {pos: [0.008, 0.076, 0.105], rot: [0.62, Math.PI / 2, 0], scale: [1.0, 0.96], op: 0.94},
          {pos: [0.008, 0.080, 0.172], rot: [0.62, Math.PI / 2, 0], scale: [1.06, 1.06], op: 0.96},
          {pos: [0.008, 0.084, 0.240], rot: [0.62, Math.PI / 2, 0], scale: [1.10, 1.12], op: 0.96},
          {pos: [0.008, 0.086, 0.308], rot: [0.62, Math.PI / 2, 0], scale: [1.05, 1.06], op: 0.94},
          {pos: [0.008, 0.082, 0.375], rot: [0.62, Math.PI / 2, 0], scale: [0.96, 0.92], op: 0.90},
          {pos: [0.012, -0.084, 0.078], rot: [Math.PI - 0.36, Math.PI / 2, 0], scale: [0.76, 0.56], op: 0.92},
          {pos: [0.012, -0.088, 0.130], rot: [Math.PI - 0.36, Math.PI / 2, 0], scale: [0.80, 0.62], op: 0.95},
          {pos: [0.012, -0.090, 0.182], rot: [Math.PI - 0.36, Math.PI / 2, 0], scale: [0.84, 0.66], op: 0.96},
          {pos: [0.012, -0.092, 0.234], rot: [Math.PI - 0.36, Math.PI / 2, 0], scale: [0.84, 0.68], op: 0.96},
          {pos: [0.012, -0.092, 0.286], rot: [Math.PI - 0.36, Math.PI / 2, 0], scale: [0.82, 0.64], op: 0.95},
          {pos: [0.012, -0.090, 0.338], rot: [Math.PI - 0.36, Math.PI / 2, 0], scale: [0.78, 0.60], op: 0.92},
          {pos: [0.012, -0.086, 0.390], rot: [Math.PI - 0.36, Math.PI / 2, 0], scale: [0.72, 0.54], op: 0.88},
        ]
      : [];

    for (let i = 0; i < finLayout.length; i++) {
      const f = finLayout[i];
      const fMat = new THREE.MeshBasicMaterial({
        map: finTex,
        color: 0xffffff,
        transparent: true,
        opacity: f.op,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.disposableMats.push(fMat);
      const mesh = new THREE.Mesh(finGeo, fMat);
      mesh.position.set(f.pos[0], f.pos[1], f.pos[2]);
      mesh.rotation.set(f.rot[0], f.rot[1], f.rot[2]);
      mesh.scale.set(f.scale[0], f.scale[1], 1);
      auraGroup.add(mesh);
      finMeshes.push({
        mesh,
        mat: fMat,
        baseY: f.pos[1],
        baseOpacity: f.op,
        phase: i * 0.65 + (isLeft ? 0.8 : 0),
      });
    }

    anchor.add(auraGroup);

    return {anchor, quadA, quadB, disc, mat, light, timer: 0, auraGroup, auraPlanes, glowMeshes, finMeshes};
  }

  public attachMuzzleParent(muzzleParent: THREE.Object3D): void {
    muzzleParent.add(this.rightMuzzle.anchor);
  }

  public attachLeftMuzzleParent(muzzleParent: THREE.Object3D): void {
    muzzleParent.add(this.leftMuzzle.anchor);
  }

  public recordEffectEvent(
    id: string,
    runtimeState: 'active' | 'played' = 'played',
    incrementCount = true,
  ): void {
    const item = this.effectsMap.get(id);
    if (!item) return;
    item.runtimeState = runtimeState;
    if (incrementCount) item.playCount += 1;
    if (id === 'anim_reload' && incrementCount) this.counters.reloads += 1;
    if (id === 'anim_mode' && incrementCount) this.counters.modeSwitches += 1;
  }

  public getStatus(): PhantomVfxStatus {
    const parsedEffectCount =
      this.configs.lineLinkEffects.length +
      this.configs.lineLinkStartEffects.length +
      this.configs.moveEntityEffects.length +
      this.configs.eventEffects.length +
      this.configs.playerStatusEffects.length;

    let activeOrbs = 0;
    for (const o of this.orbs) {
      if (o.life > 0) activeOrbs += 1;
    }

    return {
      mode: this.adapterMode,
      reconstructedLabel: 'Tái dựng (procedural + PNG gốc)',
      configsLoaded: [...this.configsLoaded],
      parsedEffectCount,
      uf3dPrefabCount: this.configs.effectPrefabs.length,
      missingAudioEventIds: [...this.missingAudioEventIds],
      spritesLoaded: this.loadedTextures.size,
      spritesTotal: PHANTOM_VFX_SPRITE_DEFS.length,
      loadedSpriteLabels: [...this.loadedSpriteLabels],
      warnings: [...this.warnings],
      counters: {...this.counters},
      effects: this.effectsList.map((e) => ({...e})),
      orbCooldownRemainingSec: Math.max(0, this.orbCooldownSec),
      activeOrbs,
      unityRuntime: this.unityPlayer.getStatus(),
    };
  }

  private emitStatus(): void {
    this.onStatusChange?.(this.getStatus());
  }

  private async loadDecodedConfigsAndSprites(): Promise<void> {
    const manifest = getPhantomAssetManifest();
    const manifestFiles = manifest.files;

    const findDecodedUrl = (fileName: string): string | null => {
      const target = `decoded/${fileName}`.toLowerCase();
      const hit = manifestFiles.find((f) => f.toLowerCase().endsWith(target));
      if (!hit) return null;
      return resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${hit}`);
    };

    const fetchText = async (fileName: string): Promise<string | null> => {
      const url = findDecodedUrl(fileName);
      if (!url) {
        const msg = `Thiếu file cấu hình decoded/${fileName} — dùng giá trị fallback.`;
        this.warnings.push(msg);
        console.warn(`[PhantomVfxAdapter] ${msg}`);
        return null;
      }
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.configsLoaded.push(fileName.replace(/^weapon__phantom_smg2__\d+__/, ''));
        return await res.text();
      } catch (err) {
        const msg = `Không đọc được ${fileName}: ${err instanceof Error ? err.message : String(err)}`;
        this.warnings.push(msg);
        console.error(`[PhantomVfxAdapter] ${msg}`);
        return null;
      }
    };

    const [peXml, effXml, relXml, logicXml, sndXml] = await Promise.all([
      fetchText(PHANTOM_VFX_CONFIG_FILES.particleEffectConfig),
      fetchText(PHANTOM_VFX_CONFIG_FILES.effectConfig),
      fetchText(PHANTOM_VFX_CONFIG_FILES.particleRelative),
      fetchText(PHANTOM_VFX_CONFIG_FILES.particleLogic),
      fetchText(PHANTOM_VFX_CONFIG_FILES.soundConfig),
    ]);

    if (this.disposed) return;

    if (peXml) Object.assign(this.configs, parseParticleEffectConfigXml(peXml));
    if (effXml) {
      this.configs.effectPrefabs = parseEffectConfigXml(effXml);
      if (this.configs.effectPrefabs.length > 0) {
        const names = this.configs.effectPrefabs.map((p) => p.url).join(', ');
        const msg = `${this.configs.effectPrefabs.length} prefab Unity .uf3d không thể nạp trực tiếp trên trình duyệt (${names}) — tái dựng bằng PNG sprite + Three.js particle.`;
        this.warnings.push(msg);
        console.warn(`[PhantomVfxAdapter] ${msg}`);
      }
    }
    if (relXml) {
      const rel = parseParticleRelativeXml(relXml);
      this.configs.relativeEffects = rel.relativeEffects;
      this.configs.skinTextures = rel.skinTextures;
    }
    if (logicXml) {
      this.configs.logicRules = parseParticleLogicXml(logicXml);
    }
    if (sndXml) {
      this.configs.soundConfigs = parseSoundConfigXml(sndXml);
      const missing = countMissingSoundClips(this.configs.soundConfigs, manifest.audioFiles);
      this.missingAudioEventIds = missing.map((m) => m.eventId);
      for (const m of missing) {
        const msg = `Thiếu âm thanh eventId=${m.eventId} (${m.url}) trong gói trích xuất — dùng Web Audio tổng hợp thay thế.`;
        this.warnings.push(msg);
        console.warn(`[PhantomVfxAdapter] ${msg}`);
      }
    }

    const loader = new THREE.TextureLoader();
    await Promise.all(
      PHANTOM_VFX_SPRITE_DEFS.map((def) => this.loadSpriteTexture(loader, def, findDecodedUrl)),
    );

    if (this.disposed) return;
    this.applyLoadedTexturesToPools();

    this.adapterMode =
      this.loadedTextures.size === PHANTOM_VFX_SPRITE_DEFS.length
        ? 'ready'
        : this.loadedTextures.size > 0
          ? 'partial'
          : 'fallback';
    this.emitStatus();
  }

  private async loadSpriteTexture(
    loader: THREE.TextureLoader,
    def: VfxSpriteDefinition,
    findDecodedUrl: (name: string) => string | null,
  ): Promise<void> {
    const url = findDecodedUrl(def.fileName);
    if (!url) {
      const msg = `Thiếu sprite PNG ${def.label} (decoded/${def.fileName}) — dùng texture fallback.`;
      this.warnings.push(msg);
      console.warn(`[PhantomVfxAdapter] ${msg}`);
      return;
    }
    try {
      const tex = await loader.loadAsync(url);
      if (this.disposed) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = this.maxAnisotropy;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.needsUpdate = true;
      this.loadedTextures.set(def.role, tex);
      this.loadedSpriteLabels.push(def.label);
    } catch (err) {
      const msg = `Lỗi nạp sprite PNG ${def.label}: ${err instanceof Error ? err.message : String(err)}`;
      this.warnings.push(msg);
      console.error(`[PhantomVfxAdapter] ${msg}`);
    }
  }

  private applyLoadedTexturesToPools(): void {
    const muzzleTex = this.loadedTextures.get('muzzleFlash');
    if (muzzleTex) {
      for (const m of [this.rightMuzzle, this.leftMuzzle]) {
        m.mat.map = muzzleTex;
        m.mat.color.setHex(0xffffff);
        m.mat.needsUpdate = true;
      }
    }

    const tracerTex = this.loadedTextures.get('tracerArc');
    if (tracerTex) {
      for (const tr of this.tracers) {
        tr.mat.map = tracerTex;
        tr.mat.needsUpdate = true;
      }
    }

    const pinkAuraTex = this.loadedTextures.get('gunAuraNormal');
    const blueAuraTex = this.loadedTextures.get('gunAuraBlue');
    const glowTex = this.loadedTextures.get('softGlow');

    if (blueAuraTex) {
      for (const a of this.rightMuzzle.auraPlanes) {
        a.mat.map = blueAuraTex;
        a.mat.blending = THREE.NormalBlending;
        a.mat.color.setHex(0xffffff);
        a.mat.needsUpdate = true;
      }
    }
    if (pinkAuraTex) {
      for (const a of this.leftMuzzle.auraPlanes) {
        a.mat.map = pinkAuraTex;
        a.mat.blending = THREE.NormalBlending;
        a.mat.color.setHex(0xffffff);
        a.mat.needsUpdate = true;
      }
    }
    if (glowTex) {
      for (const asm of [this.rightMuzzle, this.leftMuzzle]) {
        for (const g of asm.glowMeshes) {
          g.mat.map = glowTex;
          g.mat.needsUpdate = true;
        }
      }
    }

    const hitTex = this.loadedTextures.get('hitBurst');
    if (hitTex) {
      for (const hb of this.hitBursts) {
        hb.mat.map = hitTex;
        hb.mat.needsUpdate = true;
      }
      for (const orb of this.orbs) {
        orb.arcMat.map = hitTex;
        orb.arcMat.needsUpdate = true;
      }
    }

    const shockTex = this.loadedTextures.get('shockwave');
    if (shockTex) {
      for (const sw of this.shockwaves) {
        sw.mat.map = shockTex;
        sw.mat.color.setHex(0xffffff);
        sw.mat.needsUpdate = true;
      }
    }

    const orbTex = this.loadedTextures.get('electricOrb');
    if (orbTex) {
      for (const orb of this.orbs) {
        orb.coreMat.map = orbTex;
        orb.coreMat.color.setHex(0xffffff);
        orb.coreMat.needsUpdate = true;
      }
    }

    const sparkTex = this.loadedTextures.get('spark');
    if (sparkTex) {
      for (const sp of this.sparks) {
        sp.mat.map = sparkTex;
        sp.mat.needsUpdate = true;
      }
    }
  }

  public playMuzzleAndTracer(
    from: THREE.Vector3,
    to: THREE.Vector3,
    skillActive: boolean,
    hand: EffectHand = 'right',
  ): void {
    this.counters.muzzleTracers += 1;
    if (hand === 'left') {
      this.counters.leftMuzzleTracers += 1;
      this.recordEffectEvent('muzzle_l', 'active', true);
      this.recordEffectEvent('tracer_l', 'active', true);
      this.recordEffectEvent('sound_100187', 'played', true);
    } else {
      this.recordEffectEvent('muzzle_r', 'active', true);
      this.recordEffectEvent('tracer_r', 'active', true);
      this.recordEffectEvent('sound_100185', 'played', true);
    }

    const asm = hand === 'left' ? this.leftMuzzle : this.rightMuzzle;
    const frame = Math.floor(Math.random() * 4);
    setQuadUvFrame(asm.quadA.geometry, 2, 2, frame);
    setQuadUvFrame(asm.disc.geometry, 2, 2, (frame + 1) % 4);

    const flashScale = (skillActive ? 1.42 : 1.08) * (0.9 + Math.random() * 0.25);
    asm.quadA.scale.setScalar(flashScale);
    asm.quadB.scale.setScalar(flashScale);
    asm.disc.scale.setScalar(flashScale * 0.92);
    asm.disc.rotation.z = Math.random() * Math.PI * 2;
    asm.quadA.visible = true;
    asm.quadB.visible = true;
    asm.disc.visible = true;

    const isLeft = hand === 'left';
    const flashHex = isLeft ? 0xff1e56 : skillActive ? 0x9b3dff : 0x8b4cff;
    const tracerHex = isLeft ? 0x39ff4d : skillActive ? 0xc83aff : 0x8858ff;
    const laserHex = isLeft ? 0x26e83d : skillActive ? 0xb632ff : 0x6f5aff;
    const coreHex = isLeft ? 0x62ff48 : skillActive ? 0xe05aff : 0xa07aff;

    asm.mat.color.setHex(flashHex);
    asm.mat.opacity = 0.94;
    asm.light.color.setHex(isLeft ? 0xff225a : 0x3858ff);
    asm.light.intensity = skillActive ? 2.2 : 1.7;
    asm.timer = MUZZLE_FLASH_DURATION;

    const tr = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;

    _dir.subVectors(to, from);
    const len = _dir.length();
    if (len > 0.2) {
      _dir.multiplyScalar(1 / len);
      _side.crossVectors(_dir, _upRef);
      if (_side.lengthSq() < 0.0001) {
        _side.set(1, 0, 0);
      } else {
        _side.normalize();
      }
      _normal.crossVectors(_side, _dir).normalize();
      _basisMat.makeBasis(_dir, _normal, _side);

      _mid.addVectors(from, to).multiplyScalar(0.5);
      tr.group.position.copy(_mid);
      tr.group.quaternion.setFromRotationMatrix(_basisMat);
      const thickness = skillActive ? 1.45 : 1.15;
      tr.quadA.scale.set(len, thickness, 1);
      tr.quadB.scale.set(len, thickness, 1);
      tr.laserPlane.scale.set(len, skillActive ? 1.35 : 1.0, 1);

      tr.frameIndex = Math.floor(Math.random() * 4);
      setQuadUvFrame(tr.quadA.geometry, 1, 4, tr.frameIndex);
      setQuadUvFrame(tr.quadB.geometry, 1, 4, (tr.frameIndex + 2) % 4);
      tr.frameTimer = 0.032;
      tr.mat.color.setHex(tracerHex);
      tr.mat.opacity = 0.85;
      tr.laserMat.color.setHex(laserHex);
      tr.laserMat.opacity = 0.92;
      tr.maxLife = skillActive ? 0.24 : 0.18;
      tr.life = tr.maxLife;
      tr.group.visible = true;
    }

    tr.corePosAttr.setXYZ(0, from.x, from.y, from.z);
    tr.corePosAttr.setXYZ(1, to.x, to.y, to.z);
    tr.corePosAttr.needsUpdate = true;
    tr.coreMat.color.setHex(coreHex);
    tr.coreMat.opacity = 1.0;
    tr.coreLine.visible = true;

    // Trigger converted Unity SSJJParticle muzzle + tracer electric arcs
    this.unityPlayer.triggerEvent(
      isLeft ? 'muzzle_left' : 'muzzle_right',
      from,
      asm.anchor,
      skillActive ? 1.15 : 1,
    );
    _mid.addVectors(from, to).multiplyScalar(0.5);
    this.unityPlayer.triggerEvent(
      isLeft ? 'tracer_left' : 'tracer_right',
      _mid,
      null,
      skillActive ? 1.1 : 1,
    );
  }

  public playHitBurst(
    pos: THREE.Vector3,
    kind: 'env' | 'body' | 'head' | 'kill',
    skillActive: boolean,
    hand: EffectHand = 'right',
  ): void {
    this.counters.hitBursts += 1;
    if (hand === 'left') {
      this.recordEffectEvent('hit_l', 'active', true);
    } else {
      this.recordEffectEvent('hit_r', 'active', true);
    }

    if (kind !== 'env' || skillActive) {
      this.spawnShockwave(
        pos,
        kind === 'kill' ? 0.34 : 0.24,
        kind === 'kill' ? 2.25 : kind === 'head' ? 1.6 : 1.25,
        kind === 'kill' ? 0.40 : 0.30,
        hand === 'left' ? 0xff164d : 0xff2b7d,
      );
      this.spawnHitElectricBurst(
        pos,
        kind === 'kill' ? 0.45 : 0.30,
        kind === 'kill' ? 1.35 : 0.95,
        kind === 'kill' ? 0.30 : 0.24,
        hand === 'left' ? 0xff5a8a : 0xd068ff,
      );
    }

    const sparkHex =
      kind === 'env'
        ? 0xe8d9be
        : hand === 'left'
          ? 0xff5a88
          : 0xff76d4;
    const sparkCount = kind === 'kill' ? 18 : kind === 'head' ? 12 : kind === 'body' ? 8 : 5;
    this.spawnSparks(pos, sparkHex, sparkCount, kind === 'kill' ? 5.6 : 4.2);

    this.unityPlayer.triggerEvent(
      hand === 'left' ? 'hit_left' : 'hit_right',
      pos,
      null,
      kind === 'kill' ? 1.25 : kind === 'head' ? 1.05 : 0.85,
    );
  }

  public playReloadEffect(): void {
    this.rightMuzzle.anchor.getWorldPosition(_muzzleWorld);
    this.unityPlayer.triggerEvent('reload', _muzzleWorld, this.rightMuzzle.anchor, 0.9);
  }

  public playSkillActivate(skillActive: boolean): void {
    if (!skillActive) return;
    this.counters.skillBursts += 1;
    this.recordEffectEvent('skill_burst', 'active', true);
    this.recordEffectEvent('aura_l', 'active', true);
    this.recordEffectEvent('anim_mode', 'played', true);

    this.rightMuzzle.anchor.getWorldPosition(_muzzleWorld);
    this.spawnShockwave(_muzzleWorld, 0.16, 0.96, 0.36, 0xa848ff);
    this.spawnHitElectricBurst(_muzzleWorld, 0.22, 0.74, 0.32, 0x9aaeff);
    this.spawnSparks(_muzzleWorld, 0xc26eff, 14, 4.4);

    if (this.leftMuzzle.anchor.parent) {
      this.leftMuzzle.anchor.getWorldPosition(_leftMuzzleWorld);
      this.spawnShockwave(_leftMuzzleWorld, 0.16, 0.96, 0.36, 0xff2868);
      this.spawnHitElectricBurst(_leftMuzzleWorld, 0.20, 0.72, 0.30, 0x7eff84);
      this.spawnSparks(_leftMuzzleWorld, 0xff5284, 12, 4.0);
    }

    this.unityPlayer.triggerEvent('skill_activate', _muzzleWorld, this.rightMuzzle.anchor, 1.0);
    this.unityPlayer.setLoopingSystemActive(
      'w_meiying_qiangshen_lv2_L',
      true,
      this.leftMuzzle.anchor,
      1.0,
    );
    this.unityPlayer.setLoopingSystemActive(
      'w_meiying_yishang_gaoji',
      true,
      this.rightMuzzle.anchor,
      0.85,
    );

    this.skillLight.intensity = 4.5;
    this.skillLightTimer = 0.42;
    this.emitStatus();
  }

  public playSkillEnd(): void {
    this.leftMuzzle.auraGroup.visible = false;
    this.leftMuzzle.quadA.visible = false;
    this.leftMuzzle.quadB.visible = false;
    this.leftMuzzle.disc.visible = false;
    this.leftMuzzle.light.intensity = 0;
    this.leftMuzzle.timer = 0;
    this.unityPlayer.setLoopingSystemActive('w_meiying_qiangshen_lv2_L', false, null);
    this.unityPlayer.setLoopingSystemActive('w_meiying_yishang_gaoji', false, null);
    const auraL = this.effectsMap.get('aura_l');
    if (auraL && auraL.runtimeState === 'active') auraL.runtimeState = 'played';
    const sb = this.effectsMap.get('skill_burst');
    if (sb && sb.runtimeState === 'active') sb.runtimeState = 'played';
    this.recordEffectEvent('anim_mode', 'played', true);
    this.emitStatus();
  }

  public canLaunchElectricBall(): boolean {
    return this.orbCooldownSec <= 0;
  }

  public triggerElectricBall(origin: THREE.Vector3, direction: THREE.Vector3): boolean {
    if (this.orbCooldownSec > 0) return false;

    const orb = this.orbs[this.orbCursor];
    this.orbCursor = (this.orbCursor + 1) % this.orbs.length;

    orb.pos.copy(origin);
    orb.vel.copy(direction).normalize().multiplyScalar(ELECTRIC_ORB_SPEED);
    orb.life = ELECTRIC_ORB_MAX_LIFE;
    orb.maxLife = ELECTRIC_ORB_MAX_LIFE;
    orb.trailTimer = 0;
    orb.frameTimer = 0;
    orb.frameIndex = 0;
    orb.group.position.copy(origin);
    orb.group.visible = true;
    orb.light.intensity = 3.6;

    this.orbCooldownSec = ELECTRIC_ORB_COOLDOWN_SEC;
    this.counters.electricOrbsLaunched += 1;
    this.recordEffectEvent('electric_ball', 'active', true);
    this.spawnHitElectricBurst(origin, 0.26, 0.85, 0.22, 0x7ef7ff);
    this.unityPlayer.triggerEvent('electric_ball', origin, null, 1.0);
    this.emitStatus();
    return true;
  }

  private spawnHitElectricBurst(
    pos: THREE.Vector3,
    startScale: number,
    endScale: number,
    maxLife: number,
    colorHex: number,
  ): void {
    const hb = this.hitBursts[this.hitBurstCursor];
    this.hitBurstCursor = (this.hitBurstCursor + 1) % this.hitBursts.length;
    hb.mesh.position.copy(pos);
    hb.mesh.rotation.set(0, 0, Math.random() * Math.PI * 2);
    hb.mat.color.setHex(colorHex);
    hb.mat.opacity = 0.98;
    hb.frameIndex = Math.floor(Math.random() * 4);
    setQuadUvFrame(hb.mesh.geometry, hb.cols, hb.rows, hb.frameIndex);
    hb.startScale = startScale;
    hb.endScale = endScale;
    hb.maxLife = maxLife;
    hb.life = maxLife;
    hb.mesh.scale.setScalar(startScale);
    hb.mesh.visible = true;
  }

  private spawnShockwave(
    pos: THREE.Vector3,
    startScale: number,
    endScale: number,
    maxLife: number,
    colorHex: number,
  ): void {
    const sw = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % this.shockwaves.length;
    sw.mesh.position.copy(pos);
    sw.mesh.rotation.set(0, 0, Math.random() * Math.PI * 2);
    sw.mat.color.setHex(colorHex);
    sw.mat.opacity = 0.96;
    sw.startScale = startScale;
    sw.endScale = endScale;
    sw.maxLife = maxLife;
    sw.life = maxLife;
    sw.mesh.scale.setScalar(startScale);
    sw.mesh.visible = true;
  }

  private spawnSparks(
    pos: THREE.Vector3,
    colorHex: number,
    count: number,
    speed: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const sp = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;
      sp.mesh.position.copy(pos);
      sp.mat.color.setHex(colorHex);
      sp.mat.opacity = 1;
      sp.vel.set(
        (Math.random() - 0.5) * speed,
        0.9 + Math.random() * speed * 0.72,
        (Math.random() - 0.5) * speed,
      );
      sp.maxLife = 0.18 + Math.random() * 0.2;
      sp.life = sp.maxLife;
      sp.baseScale = 0.75 + Math.random() * 0.85;
      sp.mesh.scale.setScalar(sp.baseScale);
      sp.mesh.visible = true;
    }
  }

  private explodeOrb(orb: PooledElectricOrb, onOrbExplode?: (hit: OrbExplosionHit) => void): void {
    orb.life = 0;
    orb.group.visible = false;
    orb.light.intensity = 0;
    this.counters.electricOrbsExploded += 1;
    this.recordEffectEvent('sound_100183', 'played', true);
    const eb = this.effectsMap.get('electric_ball');
    if (eb) eb.runtimeState = 'played';

    this.spawnShockwave(orb.pos, 0.45, 3.6, 0.42, 0x8beeff);
    this.spawnHitElectricBurst(orb.pos, 0.55, 2.5, 0.36, 0xcff9ff);
    this.spawnSparks(orb.pos, 0x62f2ff, 20, 7.2);
    onOrbExplode?.({
      position: orb.pos.clone(),
      radius: ELECTRIC_ORB_SPLASH_RADIUS,
    });
    this.emitStatus();
  }

  private updateMuzzleAssembly(
    asm: MuzzleAssembly,
    isLeft: boolean,
    dt: number,
    elapsedSec: number,
    skillActive: boolean,
    isFiring: boolean,
  ): void {
    if (asm.timer > 0) {
      asm.timer -= dt;
      if (asm.timer <= 0) {
        asm.quadA.visible = false;
        asm.quadB.visible = false;
        asm.disc.visible = false;
        asm.light.intensity = 0;
        const mItem = this.effectsMap.get(isLeft ? 'muzzle_l' : 'muzzle_r');
        if (mItem && mItem.runtimeState === 'active') mItem.runtimeState = 'played';
      } else {
        const t = asm.timer / MUZZLE_FLASH_DURATION;
        asm.mat.opacity = t * 0.94;
        asm.light.intensity = t * (skillActive ? 2.2 : 1.7);
      }
    }

    asm.auraGroup.visible = isLeft ? skillActive : true;
    if (!asm.auraGroup.visible) return;

    if (!isLeft) {
      const rAuraItem = this.effectsMap.get('aura_r');
      if (rAuraItem && rAuraItem.runtimeState === 'idle' && (isFiring || skillActive)) {
        rAuraItem.runtimeState = 'active';
        rAuraItem.playCount += 1;
      } else if (rAuraItem && skillActive) {
        rAuraItem.runtimeState = 'active';
      }
    }

    for (const a of asm.auraPlanes) {
      a.frameTimer += dt * (skillActive ? 1.9 : isFiring ? 1.55 : 1.05);
      if (a.frameTimer >= 0.064) {
        a.frameTimer = 0;
        a.frameIndex = (a.frameIndex + 1) % 4;
        setQuadUvFrame(a.mesh.geometry, 1, 4, a.frameIndex);
      }
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * (skillActive ? 15 : 8) + a.phase);
      const baseOp = skillActive ? 0.72 : isFiring ? 0.65 : 0.52;
      a.mat.opacity = Math.min(1, baseOp + pulse * 0.28);
      const sPulse = skillActive ? 1.10 + pulse * 0.12 : isFiring ? 1.05 + pulse * 0.1 : 0.98 + pulse * 0.08;
      a.mesh.scale.setScalar(sPulse);
    }

    for (const g of asm.glowMeshes) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * (skillActive ? 12 : 6) + g.phase);
      const boost = skillActive ? 1.06 : isFiring ? 0.98 : 0.80;
      g.mat.opacity = Math.min(0.68, g.baseOpacity * boost * (0.86 + pulse * 0.20));
      g.mesh.scale.setScalar(g.baseScale * boost * (0.95 + pulse * 0.10));
    }

    for (const f of asm.finMeshes) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * (skillActive ? 9 : 5) + f.phase);
      f.mat.opacity = Math.min(1, f.baseOpacity * (0.84 + pulse * 0.16));
      f.mesh.position.y = f.baseY + (pulse - 0.5) * 0.005;
    }
  }

  public update(
    dt: number,
    elapsedSec: number,
    skillActive: boolean,
    isFiring: boolean,
    camera: THREE.Camera,
    collisionMeshes: THREE.Object3D[],
    onOrbExplode?: (hit: OrbExplosionHit) => void,
  ): void {
    if (this.orbCooldownSec > 0) {
      this.orbCooldownSec = Math.max(0, this.orbCooldownSec - dt);
    }

    this.updateMuzzleAssembly(this.rightMuzzle, false, dt, elapsedSec, skillActive, isFiring);
    this.updateMuzzleAssembly(this.leftMuzzle, true, dt, elapsedSec, skillActive, isFiring);

    if (this.skillLightTimer > 0) {
      this.skillLightTimer -= dt;
      if (this.skillLightTimer <= 0) {
        this.skillLight.intensity = 0;
      } else {
        this.skillLight.intensity = (this.skillLightTimer / 0.42) * 4.8;
      }
    }

    let anyTracerAlive = false;
    for (const tr of this.tracers) {
      if (tr.life > 0) {
        tr.life -= dt;
        if (tr.life <= 0) {
          tr.group.visible = false;
          tr.coreLine.visible = false;
        } else {
          anyTracerAlive = true;
          const ratio = tr.life / tr.maxLife;
          tr.mat.opacity = ratio * 0.85;
          tr.laserMat.opacity = ratio * 0.94;
          tr.coreMat.opacity = ratio * 0.98;
          tr.frameTimer -= dt;
          if (tr.frameTimer <= 0) {
            tr.frameTimer = 0.032;
            tr.frameIndex = (tr.frameIndex + 1) % 4;
            setQuadUvFrame(tr.quadA.geometry, 1, 4, tr.frameIndex);
            setQuadUvFrame(tr.quadB.geometry, 1, 4, (tr.frameIndex + 1) % 4);
          }
        }
      }
    }
    if (!anyTracerAlive) {
      const trR = this.effectsMap.get('tracer_r');
      if (trR && trR.runtimeState === 'active') trR.runtimeState = 'played';
      const trL = this.effectsMap.get('tracer_l');
      if (trL && trL.runtimeState === 'active') trL.runtimeState = 'played';
    }

    let anyHitAlive = false;
    for (const hb of this.hitBursts) {
      if (hb.life > 0) {
        hb.life -= dt;
        if (hb.life <= 0) {
          hb.mesh.visible = false;
        } else {
          anyHitAlive = true;
          const prog = 1 - hb.life / hb.maxLife;
          hb.mesh.quaternion.copy(camera.quaternion);
          hb.mesh.rotateZ(prog * hb.spinSpeed);
          const s = THREE.MathUtils.lerp(hb.startScale, hb.endScale, prog);
          hb.mesh.scale.setScalar(s);
          hb.mat.opacity = (1 - prog * prog) * hb.baseOpacity;
          if (hb.cycleFrames && Math.floor(prog * 4) !== hb.frameIndex % 4) {
            hb.frameIndex = Math.floor(prog * 4) % 4;
            setQuadUvFrame(hb.mesh.geometry, hb.cols, hb.rows, hb.frameIndex);
          }
        }
      }
    }
    if (!anyHitAlive) {
      const hR = this.effectsMap.get('hit_r');
      if (hR && hR.runtimeState === 'active') hR.runtimeState = 'played';
      const hL = this.effectsMap.get('hit_l');
      if (hL && hL.runtimeState === 'active') hL.runtimeState = 'played';
    }

    for (const sw of this.shockwaves) {
      if (sw.life > 0) {
        sw.life -= dt;
        if (sw.life <= 0) {
          sw.mesh.visible = false;
        } else {
          const prog = 1 - sw.life / sw.maxLife;
          sw.mesh.quaternion.copy(camera.quaternion);
          sw.mesh.rotateZ(prog * sw.spinSpeed);
          const easeOut = 1 - (1 - prog) * (1 - prog);
          const s = THREE.MathUtils.lerp(sw.startScale, sw.endScale, easeOut);
          sw.mesh.scale.setScalar(s);
          sw.mat.opacity = (1 - prog) * sw.baseOpacity;
        }
      }
    }

    for (const sp of this.sparks) {
      if (sp.life > 0) {
        sp.life -= dt;
        if (sp.life <= 0) {
          sp.mesh.visible = false;
        } else {
          sp.vel.y -= 9.8 * dt;
          sp.mesh.position.addScaledVector(sp.vel, dt);
          sp.mesh.quaternion.copy(camera.quaternion);
          const ratio = sp.life / sp.maxLife;
          sp.mesh.scale.setScalar(sp.baseScale * (0.4 + ratio * 0.7));
          sp.mat.opacity = ratio;
        }
      }
    }

    for (const orb of this.orbs) {
      if (orb.life <= 0) continue;
      orb.life -= dt;
      _prevPos.copy(orb.pos);
      orb.pos.addScaledVector(orb.vel, dt);

      _stepDir.subVectors(orb.pos, _prevPos);
      const stepDist = _stepDir.length();
      let collided = orb.pos.y <= 0.25 || orb.life <= 0;

      if (!collided && stepDist > 0.001) {
        _stepDir.multiplyScalar(1 / stepDist);
        _stepRay.set(_prevPos, _stepDir);
        _stepRay.near = 0;
        _stepRay.far = stepDist + 0.35;
        const hits = _stepRay.intersectObjects(collisionMeshes, false);
        if (hits.length > 0) {
          orb.pos.copy(hits[0].point);
          collided = true;
        }
      }

      if (collided) {
        this.explodeOrb(orb, onOrbExplode);
        continue;
      }

      orb.group.position.copy(orb.pos);
      orb.coreMesh.quaternion.copy(camera.quaternion);
      const pulse = 1 + Math.sin(elapsedSec * 22) * 0.14;
      orb.coreMesh.scale.setScalar(pulse);
      orb.arcMeshA.quaternion.copy(camera.quaternion);
      orb.arcMeshA.rotateZ(elapsedSec * 5.2);
      orb.arcMeshB.quaternion.copy(camera.quaternion);
      orb.arcMeshB.rotateZ(-elapsedSec * 4.4);
      orb.frameTimer += dt;
      if (orb.frameTimer >= 0.05) {
        orb.frameTimer = 0;
        orb.frameIndex = (orb.frameIndex + 1) % 4;
        setQuadUvFrame(orb.arcMeshA.geometry, 2, 2, orb.frameIndex);
        setQuadUvFrame(orb.arcMeshB.geometry, 2, 2, (orb.frameIndex + 2) % 4);
      }

      orb.trailTimer -= dt;
      if (orb.trailTimer <= 0) {
        orb.trailTimer = 0.045;
        this.spawnSparks(orb.pos, 0x62f2ff, 1, 2.2);
      }
    }

    // Keep converted Unity right-gun aura looping gently & advance all pooled particles
    this.unityPlayer.setLoopingSystemActive(
      'w_meiying_qiangshen_lv2_R',
      true,
      this.rightMuzzle.anchor,
      skillActive ? 1.1 : 0.95,
    );
    this.unityPlayer.update(dt, camera);
  }

  public dispose(): void {
    this.disposed = true;
    this.unityPlayer.dispose();
    this.rightMuzzle.anchor.removeFromParent();
    this.leftMuzzle.anchor.removeFromParent();
    for (const tr of this.tracers) {
      tr.group.removeFromParent();
      tr.coreLine.removeFromParent();
    }
    for (const hb of this.hitBursts) hb.mesh.removeFromParent();
    for (const sw of this.shockwaves) sw.mesh.removeFromParent();
    for (const sp of this.sparks) sp.mesh.removeFromParent();
    for (const orb of this.orbs) orb.group.removeFromParent();

    for (const g of this.disposableGeos) g.dispose();
    for (const m of this.disposableMats) m.dispose();
    for (const t of this.loadedTextures.values()) t.dispose();
    this.loadedTextures.clear();
    this.fallbackDotTex.dispose();
    this.fallbackLineTex.dispose();
    this.leftFinTex.dispose();
    this.rightFinTex.dispose();
  }
}
