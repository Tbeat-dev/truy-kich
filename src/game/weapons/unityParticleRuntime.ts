/**
 * Pure TypeScript runtime interpreter cho dữ liệu particle Unity (SSJJParticle / SSJJParticleSystem)
 * đã chuyển đổi từ bundle gốc `weapon/phantom_smg2` sang JSON:
 *   public/assets/weapon/phantom_smg2_clone/vfx-converted/phantom-vfx-unity-converted.json
 *
 * Module này KHÔNG import Three.js để có thể kiểm thử độc lập bằng `node:test`.
 */

export interface UnityObjectRef {
  fileId: number;
  pathId: number;
  name?: string;
}

export interface UnityVec3 {
  x: number;
  y: number;
  z: number;
}

export interface UnityQuat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface UnityCurveAnchor {
  _time: number;
  _value: number;
}

export interface UnityOneDValue {
  oneDType: number; // 0 = constant, 1 = curve anchors, 2 = random [min, max]
  _value: number;
  _anchors?: UnityCurveAnchor[];
  _maxCurveAnchorValue?: number;
  _curveType?: string;
  _min?: number;
  _max?: number;
}

export interface UnityColorValue {
  colorType: number; // 0 = solid RGB int, 1 = gradient/list, 2 = random between two colors
  _value: number;
  _colors?: number[];
  _colorRatios?: number[];
  _color0?: number;
  _color1?: number;
}

export interface UnityParticleShape {
  shapeType: number; // 1 = cone/cylinder, 3 = sphere/point
  _rectFrom?: UnityVec3;
  _rectTo?: UnityVec3;
  _shell?: number;
  _volum?: number;
  _angle?: number;
  _length?: number;
  _radius?: number;
  _radiusSmall?: number;
  _radiusBig?: number;
  _height?: number;
}

export interface UnityParticleSettings {
  m_Enabled?: number;
  layer?: number;
  ParticleNumber?: number;
  alpha?: UnityOneDValue;
  isWorldParticle?: number;
  RandomOnBorn?: number;
  mesh?: UnityObjectRef | null;
  mater?: UnityObjectRef | null;
  lifeTime?: UnityOneDValue;
  playTime?: number;
  color?: UnityColorValue;
  loop?: number;
  startTime?: UnityOneDValue;
  billboardType?: number; // 0 = camera billboard, 1 = stretched/axis billboard, 4 = mesh-locked
  RotateAxis?: number;
  size?: UnityVec3;
  sizeX?: UnityOneDValue;
  sizeY?: UnityOneDValue;
  sizeZ?: UnityOneDValue;
  uniformScale_?: number;
  nextTime?: number;
  hasSpriteSheetEffector?: number;
  rows?: number;
  columns?: number;
  hasGravityEffector?: number;
  gravityDir?: UnityVec3;
  gravity?: number;
  hasGradientColorEffector?: number;
  _colors?: number[];
  _alphas?: number[];
  _colorRatios?: number[];
  _alphaRatios?: number[];
  JustAlpha?: number;
  hasSizeEffector?: number;
  _keyFrameLifeTime?: number[];
  _sizeX?: number[];
  _sizeY?: number[];
  _sizeZ?: number[];
  hasAlphaEffector?: number;
  _alphakeyFrameLifeTime?: number[];
  _alphalst?: number[];
  hasColorEffector?: number;
  _colorkeyFrameLifeTime?: number[];
  _colorr?: number[];
  _colorg?: number[];
  _colorb?: number[];
  hasUVEffector?: number;
  _uvkeyFrameLifeTime?: number[];
  _u?: number[];
  _v?: number[];
  hasOscillatorEffector?: number;
  _degree?: number;
  _distance?: number;
  velocity?: UnityOneDValue;
  rot?: UnityOneDValue;
  rotvelocity?: UnityOneDValue;
  shape?: UnityParticleShape;
  directionByShape?: number;
  prewarm?: number;
  isPlay?: number;
  isShow?: number;
}

export interface UnityParticleDescriptor {
  pathId: number;
  script: string;
  gameObject: string;
  settings: UnityParticleSettings;
}

export interface UnityParticleSystemDescriptor {
  pathId: number;
  script: string;
  gameObject: string;
  settings: {
    m_Enabled?: number;
    m_GameObject?: UnityObjectRef | null;
    ssjjpaList?: Array<{m_FileID: number; m_PathID: number}>;
  };
}

export interface UnityMuzzleComponentDescriptor {
  pathId: number;
  script: string;
  gameObject: string;
  settings: {
    effectName?: string;
    instance?: UnityObjectRef | null;
    LocalPosition?: UnityVec3;
    LocalEulerAngles?: UnityVec3;
    LocalScala?: UnityVec3;
    ParticleScaleVec?: UnityVec3;
  };
}

export interface UnityTransformNode {
  pathId: number;
  gameObject: string;
  parentPathId: number | null;
  localPosition?: UnityVec3 | null;
  localRotation?: UnityQuat | null;
  localScale?: UnityVec3 | null;
  children?: Array<number | null>;
}

export interface UnityConfigEntry {
  name: string;
  text: string;
}

export interface UnityConvertedVfxJson {
  source: string;
  sourceEngine: string;
  conversion: string;
  counts?: Record<string, number>;
  particles: UnityParticleDescriptor[];
  systems: UnityParticleSystemDescriptor[];
  muzzleComponents: UnityMuzzleComponentDescriptor[];
  transforms: UnityTransformNode[];
  configs: UnityConfigEntry[];
}

export interface InventoryEntry {
  bundle: string;
  hash: string;
  path_id: number;
  type: string;
  name?: string;
  read_error?: string;
}

export interface InventoryLookup {
  byPathId: Map<string, InventoryEntry>;
  byTypeAndName: Map<string, InventoryEntry[]>;
  bundleCounts: Record<string, number>;
}

export type ResolvedTextureKind = 'exact_png' | 'fuzzy_png' | 'semantic_fallback_png' | 'missing';
export type ResolvedMeshKind = 'unity_quad' | 'bundle_obj' | 'missing_obj';

export interface ResolvedParticleBinding {
  particlePathId: number;
  gameObject: string;
  systemName: string;
  materialRef: UnityObjectRef | null;
  materialName: string;
  materialBundle: string;
  meshKind: ResolvedMeshKind;
  meshName: string;
  meshFile: string | null;
  textureKind: ResolvedTextureKind;
  textureFile: string | null;
  shaderNote: string;
  localPosition: UnityVec3;
  localRotation: UnityQuat;
  localScale: UnityVec3;
}

export interface ResolvedVfxBindingsSummary {
  totalParticles: number;
  materialsResolved: number;
  materialsMissing: number;
  customMeshesResolved: number;
  customMeshesMissing: number;
  quadMeshes: number;
  exactPngCount: number;
  fuzzyPngCount: number;
  fallbackPngCount: number;
  missingPngCount: number;
  bindingsByParticleId: Map<string, ResolvedParticleBinding>;
  warnings: string[];
}

export type GameplayVfxEvent =
  | 'muzzle_right'
  | 'muzzle_left'
  | 'aura_right'
  | 'aura_left'
  | 'tracer_right'
  | 'tracer_left'
  | 'hit_right'
  | 'hit_left'
  | 'skill_activate'
  | 'electric_ball'
  | 'reload';

export const UNITY_CONVERTED_JSON_REL_PATH = 'vfx-converted/phantom-vfx-unity-converted.json';
export const UNITY_QUAD_FILE_ID = 1;
export const UNITY_QUAD_PATH_ID = 10210;

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Deterministic pseudo-random in [0, 1] for reproducible unit tests & pooling. */
export function hashUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return x - Math.floor(x);
}

/** Evaluates Unity SSJJParticle `oneDType` value (0=const, 1=curve, 2=random[min,max]). */
export function evalOneDValue(
  v: UnityOneDValue | undefined | null,
  fallback = 0,
  seed = 0.5,
  t = 0,
): number {
  if (!v || typeof v !== 'object') return fallback;
  if (v.oneDType === 2) {
    const lo = Number.isFinite(v._min) ? (v._min as number) : v._value;
    const hi = Number.isFinite(v._max) ? (v._max as number) : lo;
    const r = clamp01(seed);
    return lo + (hi - lo) * r;
  }
  if (v.oneDType === 1 && Array.isArray(v._anchors) && v._anchors.length > 0) {
    const ct = clamp01(t);
    const anchors = v._anchors;
    if (ct <= anchors[0]._time) return anchors[0]._value * (v._maxCurveAnchorValue ?? 1);
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1];
      const b = anchors[i];
      if (ct <= b._time) {
        const span = Math.max(1e-6, b._time - a._time);
        const f = clamp01((ct - a._time) / span);
        return (a._value + (b._value - a._value) * f) * (v._maxCurveAnchorValue ?? 1);
      }
    }
    return anchors[anchors.length - 1]._value * (v._maxCurveAnchorValue ?? 1);
  }
  return Number.isFinite(v._value) ? v._value : fallback;
}

/** Linearly interpolates a parallel `(times, values)` keyframe curve at normalized age `t` in [0,1]. */
export function evalKeyframeCurve(
  times: number[] | undefined,
  values: number[] | undefined,
  t: number,
  fallback = 1,
): number {
  if (!Array.isArray(values) || values.length === 0) return fallback;
  if (!Array.isArray(times) || times.length === 0 || values.length === 1) {
    return Number.isFinite(values[0]) ? values[0] : fallback;
  }
  const n = Math.min(times.length, values.length);
  const ct = clamp01(t);
  if (ct <= times[0]) return values[0];
  for (let i = 1; i < n; i++) {
    if (ct <= times[i]) {
      const span = Math.max(1e-6, times[i] - times[i - 1]);
      const f = clamp01((ct - times[i - 1]) / span);
      return values[i - 1] + (values[i] - values[i - 1]) * f;
    }
  }
  return values[n - 1];
}

/** Converts Unity 24-bit RGB integer (`_value`) to normalized `[r, g, b]` in [0,1]. */
export function unpackUnityRgb(rgbInt: number | undefined | null): [number, number, number] {
  if (!Number.isFinite(rgbInt)) return [1, 1, 1];
  const u = (rgbInt as number) >>> 0;
  return [((u >> 16) & 0xff) / 255, ((u >> 8) & 0xff) / 255, (u & 0xff) / 255];
}

export function unpackUnityRgbHex(rgbInt: number | undefined | null): number {
  if (!Number.isFinite(rgbInt)) return 0xffffff;
  return ((rgbInt as number) >>> 0) & 0xffffff;
}

/** Evaluates size multiplier from `hasSizeEffector` curves (`_keyFrameLifeTime`, `_sizeX/Y/Z`). */
export function evalSizeCurve(
  s: UnityParticleSettings,
  t: number,
): [number, number, number] {
  if (!s.hasSizeEffector) return [1, 1, 1];
  const times = s._keyFrameLifeTime;
  const sx = evalKeyframeCurve(times, s._sizeX, t, 1);
  const sy = evalKeyframeCurve(times, s._sizeY, t, sx);
  const sz = evalKeyframeCurve(times, s._sizeZ, t, 1);
  return [Math.max(0, sx), Math.max(0, sy), Math.max(0, sz)];
}

/** Evaluates alpha curve combining `hasGradientColorEffector` (`_alphaRatios` 0..255) or `hasAlphaEffector`. */
export function evalAlphaCurve(
  s: UnityParticleSettings,
  t: number,
  baseAlpha = 1,
): number {
  let curveAlpha = 1;
  if (s.hasGradientColorEffector && Array.isArray(s._alphas) && s._alphas.length > 0) {
    const rawRatios =
      Array.isArray(s._alphaRatios) && s._alphaRatios.length === s._alphas.length
        ? s._alphaRatios.map((r) => (r > 1 ? r / 255 : r))
        : s._alphas.map((_, idx) => (s._alphas!.length === 1 ? 0 : idx / (s._alphas!.length - 1)));
    curveAlpha = evalKeyframeCurve(rawRatios, s._alphas, t, 1);
  } else if (s.hasAlphaEffector && Array.isArray(s._alphalst) && s._alphalst.length > 0) {
    curveAlpha = evalKeyframeCurve(s._alphakeyFrameLifeTime, s._alphalst, t, 1);
  }
  return clamp01(baseAlpha * curveAlpha);
}

/** Evaluates RGB tint color from `color` + `hasGradientColorEffector` / `hasColorEffector`. */
export function evalColorCurve(
  s: UnityParticleSettings,
  t: number,
  seed = 0.5,
): [number, number, number] {
  let baseRgb: [number, number, number] = [1, 1, 1];
  const c = s.color;
  if (c) {
    if (c.colorType === 2 && Number.isFinite(c._color0) && Number.isFinite(c._color1)) {
      const a = unpackUnityRgb(c._color0);
      const b = unpackUnityRgb(c._color1);
      const r = clamp01(seed);
      baseRgb = [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r, a[2] + (b[2] - a[2]) * r];
    } else if (c.colorType === 1 && Array.isArray(c._colors) && c._colors.length > 0) {
      const idx = Math.min(c._colors.length - 1, Math.floor(clamp01(t) * c._colors.length));
      baseRgb = unpackUnityRgb(c._colors[idx]);
    } else if (c.colorType === 0) {
      baseRgb = unpackUnityRgb(c._value);
    }
  }

  if (
    s.hasGradientColorEffector &&
    !s.JustAlpha &&
    Array.isArray(s._colors) &&
    s._colors.length > 0
  ) {
    const colors = s._colors;
    const ratios =
      Array.isArray(s._colorRatios) && s._colorRatios.length === colors.length
        ? s._colorRatios.map((r) => (r > 1 ? r / 255 : r))
        : colors.map((_, idx) => (colors.length === 1 ? 0 : idx / (colors.length - 1)));
    const ct = clamp01(t);
    let gradRgb = unpackUnityRgb(colors[0]);
    if (ct > ratios[0]) {
      gradRgb = unpackUnityRgb(colors[colors.length - 1]);
      for (let i = 1; i < colors.length; i++) {
        if (ct <= ratios[i]) {
          const span = Math.max(1e-6, ratios[i] - ratios[i - 1]);
          const f = clamp01((ct - ratios[i - 1]) / span);
          const a = unpackUnityRgb(colors[i - 1]);
          const b = unpackUnityRgb(colors[i]);
          gradRgb = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
          break;
        }
      }
    }
    return [baseRgb[0] * gradRgb[0], baseRgb[1] * gradRgb[1], baseRgb[2] * gradRgb[2]];
  }

  if (s.hasColorEffector && Array.isArray(s._colorkeyFrameLifeTime) && s._colorkeyFrameLifeTime.length > 0) {
    const rr = evalKeyframeCurve(s._colorkeyFrameLifeTime, s._colorr, t, 1);
    const gg = evalKeyframeCurve(s._colorkeyFrameLifeTime, s._colorg, t, 1);
    const bb = evalKeyframeCurve(s._colorkeyFrameLifeTime, s._colorb, t, 1);
    return [baseRgb[0] * clamp01(rr), baseRgb[1] * clamp01(gg), baseRgb[2] * clamp01(bb)];
  }

  return baseRgb;
}

/** Evaluates UV offset from `hasUVEffector` curves. */
export function evalUvOffset(s: UnityParticleSettings, t: number): [number, number] {
  if (!s.hasUVEffector) return [0, 0];
  const u = evalKeyframeCurve(s._uvkeyFrameLifeTime, s._u, t, 0);
  const v = evalKeyframeCurve(s._uvkeyFrameLifeTime, s._v, t, 0);
  return [u, v];
}

/** Computes `[u0, v0, u1, v1]` for Unity sprite sheet frame index. */
export function computeSpriteSheetUv(
  rows: number,
  columns: number,
  frameIndex: number,
): [number, number, number, number] {
  const safeRows = Math.max(1, Math.floor(rows || 1));
  const safeCols = Math.max(1, Math.floor(columns || 1));
  const total = safeRows * safeCols;
  const idx = ((Math.floor(frameIndex) % total) + total) % total;
  const col = idx % safeCols;
  const row = Math.floor(idx / safeCols);
  const u0 = col / safeCols;
  const u1 = (col + 1) / safeCols;
  const v1 = 1 - row / safeRows;
  const v0 = 1 - (row + 1) / safeRows;
  return [u0, v0, u1, v1];
}

/** Samples local spawn offset and unit direction from Unity SSJJParticle `shape` (in Unity units). */
export function sampleParticleShape(
  shape: UnityParticleShape | undefined,
  seed: number,
): {position: UnityVec3; direction: UnityVec3} {
  const r1 = hashUnit(seed + 1.13);
  const r2 = hashUnit(seed + 3.71);
  const r3 = hashUnit(seed + 7.97);
  if (!shape) {
    return {position: {x: 0, y: 0, z: 0}, direction: {x: 0, y: 0, z: -1}};
  }
  const radius = Math.max(0, shape._radius ?? 0);
  if (shape.shapeType === 1) {
    // Cone / cylinder along forward axis (-Z in Three.js view space)
    const theta = r1 * Math.PI * 2;
    const rad = Math.sqrt(r2) * radius;
    const length = Math.max(0, shape._length ?? 0);
    const z = -r3 * Math.min(length, 12);
    const dx = Math.cos(theta) * (radius > 0 ? 0.35 * r2 : 0.08);
    const dy = Math.sin(theta) * (radius > 0 ? 0.35 * r2 : 0.08);
    const dz = -1;
    const invLen = 1 / Math.hypot(dx, dy, dz);
    return {
      position: {x: Math.cos(theta) * rad, y: Math.sin(theta) * rad, z},
      direction: {x: dx * invLen, y: dy * invLen, z: dz * invLen},
    };
  }
  // shapeType === 3: sphere burst
  const theta = r1 * Math.PI * 2;
  const phi = Math.acos(2 * r2 - 1);
  const dirX = Math.sin(phi) * Math.cos(theta);
  const dirY = Math.cos(phi);
  const dirZ = Math.sin(phi) * Math.sin(theta);
  const rad = radius * (shape._shell ? 1 : Math.cbrt(r3));
  return {
    position: {x: dirX * rad, y: dirY * rad, z: dirZ * rad},
    direction: {x: dirX, y: dirY, z: dirZ},
  };
}

/** Builds a fast lookup index across ALL bundles present in `inventory.json`. */
export function buildInventoryLookup(entries: InventoryEntry[]): InventoryLookup {
  const byPathId = new Map<string, InventoryEntry>();
  const byTypeAndName = new Map<string, InventoryEntry[]>();
  const bundleCounts: Record<string, number> = {};
  for (const e of entries) {
    byPathId.set(`${e.path_id}`, e);
    bundleCounts[e.bundle] = (bundleCounts[e.bundle] ?? 0) + 1;
    if (e.name) {
      const k = `${e.type}:${e.name.toLowerCase()}`;
      const list = byTypeAndName.get(k);
      if (list) list.push(e);
      else byTypeAndName.set(k, [e]);
    }
  }
  return {byPathId, byTypeAndName, bundleCounts};
}

/** Semantic mapping from Unity particle/material names to authentic extracted PNGs from bundle #1. */
const SEMANTIC_TEXTURE_RULES: Array<{pattern: RegExp; pngName: string}> = [
  {pattern: /leidian00[1-4]|dian0[12]|shandian/i, pngName: 'leidian015_1.png'},
  {pattern: /xiantiao00[12]|dianhu_r|leidian011/i, pngName: 'TX_XL_SD_001_8.png'},
  {pattern: /xiantiao00[34]|dianhu_l/i, pngName: 'TX_XL_SD_004_7.png'},
  {pattern: /xiantiao00[56]/i, pngName: 'TX_XL_SD_002_7.png'},
  {pattern: /ci0[12]/i, pngName: 'TX_SD_401_3.png'},
  {pattern: /kuosan0?1/i, pngName: 'H_kuosan_012_10.png'},
  {pattern: /kuosan0?2/i, pngName: 'H_kuosan_011_10.png'},
  {pattern: /quan0[12]|huan0?1|yuanhuan|dianquan/i, pngName: 'H_kuosan_012_10.png'},
  {pattern: /guangyun|shanguang/i, pngName: 'H_shanguang_46_3.png'},
  {pattern: /glow0?3|glow_?5|glow_?6|glow0?1|glow0?2|anse/i, pngName: 'H_glow_29_2.png'},
  {pattern: /qiu0?3/i, pngName: 'glow_57_11.png'},
  {pattern: /lizi|xing|zidan|fangkuang/i, pngName: 'lizi008_6.png'},
  {pattern: /zhuti/i, pngName: 'fire_7_4.png'},
  {pattern: /wenli0?0?1/i, pngName: 'wenli001_16.png'},
  {pattern: /wenli0?0?2/i, pngName: 'keji003_3.png'},
  {pattern: /lingxing/i, pngName: 'keji004_5.png'},
  {pattern: /w_my_tx1|w_meiying_p2_l/i, pngName: 'w_my_lv2_b_tx1_15.png'},
  {pattern: /biaoji|sanjiao/i, pngName: 'H_shanguang_46_3.png'},
];

function buildManifestFileMaps(manifestFiles: string[]): {
  pngByBase: Map<string, string>;
  objByBase: Map<string, string>;
} {
  const pngByBase = new Map<string, string>();
  const objByBase = new Map<string, string>();
  for (const f of manifestFiles) {
    const m = f.match(/decoded\/weapon__phantom_smg2(?:_2)?__\d+__(.+)\.(png|obj)$/i);
    if (!m) continue;
    const base = m[1].toLowerCase();
    const ext = m[2].toLowerCase();
    if (ext === 'png' && !pngByBase.has(base)) pngByBase.set(base, f);
    if (ext === 'obj' && !objByBase.has(base)) objByBase.set(base, f);
  }
  return {pngByBase, objByBase};
}

function resolveSemanticFallbackPng(
  gameObjectName: string,
  materialName: string,
  systemName: string,
  pngByBase: Map<string, string>,
): string | null {
  const isLeft = /_L$/i.test(systemName) || /_l_/i.test(materialName);
  // Respect left/right skin tint textures for weapon decals
  if (/w_my_tx1|w_meiying_p2/i.test(gameObjectName) || /w_my_tx1|w_meiying_p2/i.test(materialName)) {
    const key = isLeft ? 'w_my_lv2_b_tx1_15' : 'w_my_lv2_a_tx1_15';
    if (pngByBase.has(key)) return pngByBase.get(key) ?? null;
  }
  const combined = `${gameObjectName} ${materialName}`;
  for (const rule of SEMANTIC_TEXTURE_RULES) {
    if (rule.pattern.test(combined)) {
      const base = rule.pngName.replace(/\.png$/i, '').toLowerCase();
      if (pngByBase.has(base)) return pngByBase.get(base) ?? null;
    }
  }
  // Safe default electric glow sprite from bundle #1
  return pngByBase.get('h_glow_29_2') ?? pngByBase.get('lizi008_6') ?? null;
}

/** Resolves all 133 `SSJJParticle` material/mesh/texture/transform references across both bundles. */
export function resolveParticleBindings(
  json: UnityConvertedVfxJson,
  inventory: InventoryLookup,
  manifestFiles: string[],
): ResolvedVfxBindingsSummary {
  const {pngByBase, objByBase} = buildManifestFileMaps(manifestFiles);
  const warnings: string[] = [];

  const particleToSystem = new Map<string, string>();
  for (const sys of json.systems) {
    for (const ref of sys.settings.ssjjpaList ?? []) {
      particleToSystem.set(`${ref.m_PathID}`, sys.gameObject);
    }
  }

  const transformByGo = new Map<string, UnityTransformNode>();
  for (const tr of json.transforms) {
    if (!transformByGo.has(tr.gameObject)) transformByGo.set(tr.gameObject, tr);
  }

  const bindingsByParticleId = new Map<string, ResolvedParticleBinding>();
  let materialsResolved = 0;
  let materialsMissing = 0;
  let customMeshesResolved = 0;
  let customMeshesMissing = 0;
  let quadMeshes = 0;
  let exactPngCount = 0;
  let fuzzyPngCount = 0;
  let fallbackPngCount = 0;
  let missingPngCount = 0;
  const missingObjNames = new Set<string>();

  for (const p of json.particles) {
    const pidKey = `${p.pathId}`;
    const systemName = particleToSystem.get(pidKey) ?? 'unassigned';
    const matRef = p.settings.mater ?? null;
    const matEntry = matRef ? inventory.byPathId.get(`${matRef.pathId}`) : undefined;
    const materialName = matEntry?.name ?? matRef?.name ?? '';
    const materialBundle = matEntry?.bundle ?? '';

    if (matEntry && materialName) materialsResolved += 1;
    else materialsMissing += 1;

    // Resolve mesh (Unity built-in Quad vs custom bundle-2 OBJ)
    let meshKind: ResolvedMeshKind = 'unity_quad';
    let meshName = 'Unity Quad';
    let meshFile: string | null = null;
    const meshRef = p.settings.mesh ?? null;
    if (meshRef && !(meshRef.fileId === UNITY_QUAD_FILE_ID && meshRef.pathId === UNITY_QUAD_PATH_ID)) {
      const mEntry = inventory.byPathId.get(`${meshRef.pathId}`);
      meshName = mEntry?.name ?? meshRef.name ?? `mesh_${meshRef.pathId}`;
      const hitObj = objByBase.get(meshName.toLowerCase()) ?? null;
      if (hitObj) {
        meshKind = 'bundle_obj';
        meshFile = hitObj;
        customMeshesResolved += 1;
      } else {
        meshKind = 'missing_obj';
        customMeshesMissing += 1;
        missingObjNames.add(meshName);
      }
    } else {
      quadMeshes += 1;
    }

    // Resolve texture PNG (exact -> stripped index -> semantic bundle-#1 fallback)
    let textureKind: ResolvedTextureKind = 'missing';
    let textureFile: string | null = null;
    let shaderNote =
      'Material SSJJParticle nằm trong bundle #2 (nhị phân nén); _MainTex/shader gốc cần map sang PNG gần nhất.';

    const matLower = materialName.toLowerCase();
    const stripped = matLower.replace(/_\d+$/, '');
    if (matLower && pngByBase.has(matLower)) {
      textureKind = 'exact_png';
      textureFile = pngByBase.get(matLower) ?? null;
      exactPngCount += 1;
      shaderNote = 'Khớp đúng tên texture PNG từ gói trích xuất (shader Unity tái dựng bằng Three.js).';
    } else if (stripped && pngByBase.has(stripped)) {
      textureKind = 'fuzzy_png';
      textureFile = pngByBase.get(stripped) ?? null;
      fuzzyPngCount += 1;
      shaderNote = 'Khớp theo prefix tên material từ gói trích xuất (bỏ hậu tố _N).';
    } else {
      const fb = resolveSemanticFallbackPng(p.gameObject, materialName, systemName, pngByBase);
      if (fb) {
        textureKind = 'semantic_fallback_png';
        textureFile = fb;
        fallbackPngCount += 1;
      } else {
        missingPngCount += 1;
      }
    }

    const tr = transformByGo.get(p.gameObject);
    bindingsByParticleId.set(pidKey, {
      particlePathId: p.pathId,
      gameObject: p.gameObject,
      systemName,
      materialRef: matRef,
      materialName,
      materialBundle,
      meshKind,
      meshName,
      meshFile,
      textureKind,
      textureFile,
      shaderNote,
      localPosition: tr?.localPosition ?? {x: 0, y: 0, z: 0},
      localRotation: tr?.localRotation ?? {x: 0, y: 0, z: 0, w: 1},
      localScale: tr?.localScale ?? {x: 1, y: 1, z: 1},
    });
  }

  if (missingObjNames.size > 0) {
    warnings.push(
      `Thiếu ${missingObjNames.size} mesh VFX OBJ trong public/ (${[...missingObjNames].join(', ')}) — dùng Quad billboard thay thế.`,
    );
  }
  if (fallbackPngCount > 0) {
    warnings.push(
      `${fallbackPngCount}/${json.particles.length} material SSJJParticle chưa đọc trực tiếp _MainTex từ bundle #2 nén — ánh xạ gần nhất sang PNG cùng gói.`,
    );
  }

  return {
    totalParticles: json.particles.length,
    materialsResolved,
    materialsMissing,
    customMeshesResolved,
    customMeshesMissing,
    quadMeshes,
    exactPngCount,
    fuzzyPngCount,
    fallbackPngCount,
    missingPngCount,
    bindingsByParticleId,
    warnings,
  };
}

/** Maps gameplay events to exact `SSJJParticleSystem` names declared in the converted Unity JSON. */
export function mapGameplayEventToSystemNames(event: GameplayVfxEvent): string[] {
  switch (event) {
    case 'muzzle_right':
      return ['w_meiying_qiangkou_R'];
    case 'muzzle_left':
      return ['w_meiying_qiangkou_L'];
    case 'aura_right':
      return ['w_meiying_qiangshen_lv2_R'];
    case 'aura_left':
      return ['w_meiying_qiangshen_lv2_L'];
    case 'tracer_right':
      return ['w_meiying_dianhu_R'];
    case 'tracer_left':
      return ['w_meiying_dianhu_L'];
    case 'hit_right':
      return ['w_meiying_dianhubaozha_R', 'w_meiying_dianhuduandian_R'];
    case 'hit_left':
      return ['w_meiying_dianhubaozha_L', 'w_meiying_dianhuduandian_L'];
    case 'skill_activate':
      return ['w_meiying_huisu', 'w_meiying_yishang_gaoji'];
    case 'electric_ball':
      return ['w_meiying_dianqiu'];
    case 'reload':
      return ['w_meiying_yishang_diji'];
    default:
      return [];
  }
}

export function buildSystemDisplayLabel(systemName: string): string {
  switch (systemName) {
    case 'w_meiying_qiangkou_R':
      return 'Muzzle phải (qiangkou_R)';
    case 'w_meiying_qiangkou_L':
      return 'Muzzle trái (qiangkou_L)';
    case 'w_meiying_qiangshen_lv2_R':
      return 'Aura thân súng phải (lv2_R)';
    case 'w_meiying_qiangshen_lv2_L':
      return 'Aura thân súng trái (lv2_L)';
    case 'w_meiying_dianhu_R':
      return 'Tia sét tracer phải (dianhu_R)';
    case 'w_meiying_dianhu_L':
      return 'Tia sét tracer trái (dianhu_L)';
    case 'w_meiying_dianhubaozha_R':
      return 'Nổ trúng đích phải (baozha_R)';
    case 'w_meiying_dianhubaozha_L':
      return 'Nổ trúng đích trái (baozha_L)';
    case 'w_meiying_dianhuduandian_R':
      return 'Ngắt sét va chạm phải';
    case 'w_meiying_dianhuduandian_L':
      return 'Ngắt sét va chạm trái';
    case 'w_meiying_huisu':
      return 'Burst kích hoạt Skill (huisu)';
    case 'w_meiying_yishang_gaoji':
      return 'Dấu ấn Skill cao cấp';
    case 'w_meiying_yishang_diji':
      return 'Hiệu ứng nạp đạn / dấu ấn';
    case 'w_meiying_dianqiu':
      return 'Cầu điện (dianqiu)';
    default:
      return systemName;
  }
}
