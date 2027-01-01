import * as THREE from 'three';
import {OBJLoader} from 'three/examples/jsm/loaders/OBJLoader.js';
import {
  PHANTOM_PACK_SUBPATH,
  PhantomAssetManifest,
  getPhantomAssetManifest,
  resolvePublicAssetUrl,
} from './phantomAssetManifest';
import {PhantomViewModelRig} from './proceduralPhantom';

export interface InventoryEntry {
  bundle?: string;
  hash?: string;
  path_id?: number;
  type?: string;
  name?: string;
  export?: string;
}

export interface LoadedPhantomPackInfo {
  source: 'public_manifest' | 'local_upload' | 'none';
  manifest: PhantomAssetManifest;
  selectedObj: string | null;
  selectedObjName: string | null;
  selectedObjTriangles: number;
  leftObj: string | null;
  leftObjName: string | null;
  selectedTextures: string[];
  availableObjCandidates: string[];
  activeSkin: 'a' | 'b';
  selectedAudio: string[];
  inventorySummary: string | null;
  weaponConfigSummary: string | null;
  warnings: string[];
  audioUrls: Record<string, string>;
  objectUrlsToRevoke: string[];
}

export interface LoadedObjViewModelResult {
  rig: PhantomViewModelRig;
  leftRig: PhantomViewModelRig | null;
  info: LoadedPhantomPackInfo;
}

function normalizeExportPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '');
}

function summarizeJson(raw: unknown): string {
  if (!raw || typeof raw !== 'object') return 'JSON trống';
  if (Array.isArray(raw)) {
    const meshes = raw.filter((x) => (x as InventoryEntry)?.type === 'Mesh').length;
    const tex = raw.filter((x) => (x as InventoryEntry)?.type === 'Texture2D').length;
    return `${raw.length} mục (${meshes} Mesh, ${tex} Texture2D)`;
  }
  const keys = Object.keys(raw as Record<string, unknown>);
  return `${keys.length} khóa (${keys.slice(0, 5).join(', ')}${keys.length > 5 ? ', …' : ''})`;
}

/**
 * Đếm nhanh số dòng mặt tam giác (`f ...`) trong file OBJ.
 * Các file Unity `gun.obj` / `model.obj` trích xuất dạng vertex dump có `f = 0`.
 */
function countObjFaces(objText: string): number {
  const m = objText.match(/^f\s/gm);
  return m ? m.length : 0;
}

function rankObjEntry(name: string, relPath: string): number {
  const n = (name || '').toLowerCase();
  const p = relPath.toLowerCase();
  let s = 0;
  // Ưu tiên tên gun/model đúng theo yêu cầu, sau đó tới tên mesh góc nhìn thứ nhất của Phantom II
  if (n === 'gun' || p.endsWith('__gun.obj')) s += 120;
  else if (n === 'model' || p.endsWith('__model.obj')) s += 110;
  else if (n.includes('w_meiying_p1_r')) s += 100;
  else if (n.includes('w_my_dm')) s += 92;
  else if (n.includes('w_meiying_p1_l')) s += 88;
  else if (n === 'w_my_p3') s += 78;
  else if (n.includes('phantom') || n.includes('smg')) s += 60;
  else if (n.includes('w_my_p3')) s += 55;

  if (n.includes('playerskin') || n.includes('plane') || n.includes('glow') || n.includes('ci0') || n.includes('leidian')) {
    s -= 80;
  }
  return s;
}

function pickTexturePair(texturePaths: string[]): {
  primaryA: string | null;
  variantB: string | null;
} {
  const norm = texturePaths.map((t) => ({raw: t, l: t.toLowerCase()}));
  const primaryA =
    norm.find((t) => t.l.includes('w_my_lv2_a_512'))?.raw ??
    norm.find((t) => t.l.includes('w_my_lv2_a'))?.raw ??
    norm.find((t) => t.l.includes('phantom_smg2.png'))?.raw ??
    norm.find((t) => t.l.includes('albedo') || t.l.includes('diffuse') || t.l.includes('basecolor'))?.raw ??
    null;

  const variantB =
    norm.find((t) => t.l.includes('w_my_lv2_b_512'))?.raw ??
    norm.find((t) => t.l.includes('w_my_lv2_b'))?.raw ??
    null;

  return {primaryA, variantB};
}

function normalizePhantomObjToViewModel(
  loadedObj: THREE.Group,
  objRelPath: string,
  texA: THREE.Texture | null,
  texB: THREE.Texture | null,
  maxAnisotropy: number,
  cleanup: () => void,
  ownsTextures = true,
): {rig: PhantomViewModelRig; triangleCount: number} {
  const root = new THREE.Group();
  root.name = 'phantom_obj_viewmodel_root';

  const gunBody = new THREE.Group();
  gunBody.name = 'phantom_obj_body';
  root.add(gunBody);

  const configureTex = (tex: THREE.Texture | null) => {
    if (!tex) return;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAnisotropy;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
  };
  configureTex(texA);
  configureTex(texB);

  let triangleCount = 0;
  const gunMaterials: THREE.MeshStandardMaterial[] = [];
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const lowerPath = objRelPath.toLowerCase();

  const baseMat = new THREE.MeshStandardMaterial({
    color: texA ? 0xffffff : 0x8e96a1,
    map: texA ?? undefined,
    metalness: 0.42,
    roughness: 0.36,
    emissive: new THREE.Color(0x160a2a),
    emissiveIntensity: 0.08,
    side: THREE.DoubleSide,
  });
  gunMaterials.push(baseMat);

  loadedObj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const geo = child.geometry;
      if (!geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      const count = geo.index ? geo.index.count / 3 : (geo.attributes.position?.count ?? 0) / 3;
      triangleCount += Math.round(count);
      geometriesToDispose.push(geo);

      // Gán trực tiếp material với texture PNG trích xuất (không chờ .mtl)
      child.material = baseMat;
      child.castShadow = false;
      child.receiveShadow = false;
    }
  });

  if (triangleCount <= 0) {
    geometriesToDispose.forEach((g) => g.dispose());
    gunMaterials.forEach((m) => m.dispose());
    throw new Error(`Mesh "${objRelPath}" không có mặt tam giác hợp lệ (triangles = 0).`);
  }

  // Định hướng mesh Unity sang không gian Three.js FPS (-Z hướng về trước, +Y hướng lên)
  const pivotGroup = new THREE.Group();
  pivotGroup.add(loadedObj);

  if (lowerPath.includes('w_meiying_p1') || lowerPath.includes('w_my_p3')) {
    // Trong mesh P1/P3 của Phantom II: +X = nòng súng hướng trước, +Z = trên (optic), Y = độ dày
    loadedObj.rotation.order = 'YXZ';
    loadedObj.rotation.set(-Math.PI / 2, Math.PI / 2, 0);
  } else {
    // Fallback heuristic cho OBJ bất kỳ (ví dụ w_my_dm hoặc file người dùng tải lên)
    const rawBox = new THREE.Box3().setFromObject(loadedObj);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    if (rawSize.x >= rawSize.y && rawSize.x >= rawSize.z) {
      loadedObj.rotation.y = Math.PI / 2;
      if (rawSize.z > rawSize.y) {
        loadedObj.rotation.x = -Math.PI / 2;
        loadedObj.rotation.order = 'YXZ';
      }
    }
  }

  pivotGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivotGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetLen = 0.98;
  const scale = targetLen / maxDim;
  pivotGroup.scale.setScalar(scale);
  pivotGroup.position.set(
    -center.x * scale,
    -center.y * scale,
    -center.z * scale - 0.16,
  );
  gunBody.add(pivotGroup);

  // Tính vị trí đầu nòng (-Z min) trực tiếp từ bounding box đã biến đổi
  gunBody.updateMatrixWorld(true);
  const finalBox = new THREE.Box3().setFromObject(pivotGroup);
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(
    (finalBox.min.x + finalBox.max.x) * 0.5,
    finalBox.min.y + (finalBox.max.y - finalBox.min.y) * 0.72,
    finalBox.min.z - 0.03,
  );
  gunBody.add(muzzlePoint);

  // Nhóm phụ tương thích contract của viewmodel rig
  const magazine = new THREE.Group();
  gunBody.add(magazine);
  const dummyGeo = new THREE.BoxGeometry(0.001, 0.001, 0.001);
  geometriesToDispose.push(dummyGeo);
  const chargingHandle = new THREE.Mesh(dummyGeo, baseMat);
  chargingHandle.visible = false;
  gunBody.add(chargingHandle);

  const reticleMat = new THREE.MeshBasicMaterial({
    color: 0x38e2d8,
    transparent: true,
    opacity: 0.9,
  });

  // Thanh skill accent rất mảnh để tương thích array skillAccents của engine
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x62f2ff,
    emissive: 0x1b6d78,
    emissiveIntensity: 0.25,
    metalness: 0.35,
    roughness: 0.28,
  });

  const applySkin = (variant: 'a' | 'b') => {
    const nextTex = variant === 'b' && texB ? texB : texA;
    if (nextTex && baseMat.map !== nextTex) {
      baseMat.map = nextTex;
      baseMat.needsUpdate = true;
    }
    baseMat.emissive.setHex(variant === 'b' ? 0x1c2f24 : 0x160a2a);
  };

  let manualSkin: 'a' | 'b' = 'a';
  const rig: PhantomViewModelRig = {
    root,
    gunBody,
    magazine,
    chargingHandle,
    muzzlePoint,
    skillAccents: [accentMat],
    reticleMat,
    source: 'obj_pack',
    setSkinVariant: (variant: 'a' | 'b') => {
      manualSkin = variant;
      applySkin(variant);
    },
    setSkillSkin: (active: boolean) => {
      if (active && texB) {
        applySkin('b');
        baseMat.emissiveIntensity = 0.22;
      } else {
        applySkin(manualSkin);
        baseMat.emissiveIntensity = active ? 0.22 : 0.08;
      }
    },
    dispose: () => {
      geometriesToDispose.forEach((g) => g.dispose());
      gunMaterials.forEach((m) => m.dispose());
      accentMat.dispose();
      reticleMat.dispose();
      if (ownsTextures) {
        texA?.dispose();
        texB?.dispose();
      }
      cleanup();
    },
  };

  return {rig, triangleCount};
}

/**
 * Tải mesh Phantom II thật từ `public/assets/weapon/phantom_smg2_clone/`:
 *   1. Đọc `inventory.json` (xử lý đúng base path `import.meta.env.BASE_URL`).
 *   2. Ưu tiên tìm object `gun` / `model`; nếu OBJ thiếu face (`f = 0`) thì ghi cảnh báo
 *      và tự chuyển sang mesh P1/DM hợp lệ có đầy đủ tam giác (`w_meiying_p1_r`, `w_my_dm`, ...).
 *   3. Gắn trực tiếp texture PNG (`w_my_lv2_a_512.png`, `w_my_lv2_b_512.png`) mà không chờ MTL.
 */
export async function tryLoadManifestPhantomPack(
  maxAnisotropy: number,
  preferredObjRelPath?: string,
): Promise<LoadedObjViewModelResult> {
  const manifest = getPhantomAssetManifest();
  const warnings: string[] = [];
  const audioUrls: Record<string, string> = {};

  if (!manifest.available) {
    throw new Error(
      `Không tìm thấy gói tài nguyên tại ${manifest.relativeDir}. Đang giữ model tạm.`,
    );
  }

  for (const af of manifest.audioFiles) {
    audioUrls[af.toLowerCase()] = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${af}`);
  }

  // 1. Đọc inventory.json qua URL tương đối chuẩn theo BASE_URL của Vite
  let inventoryEntries: InventoryEntry[] = [];
  let inventorySummary: string | null = null;
  if (manifest.hasInventoryJson) {
    const invUrl = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/inventory.json`);
    const res = await fetch(invUrl);
    if (!res.ok) {
      throw new Error(`Không tải được inventory.json (${res.status}).`);
    }
    const rawInv: unknown = await res.json();
    inventorySummary = summarizeJson(rawInv);
    if (Array.isArray(rawInv)) {
      inventoryEntries = rawInv as InventoryEntry[];
    }
  } else {
    warnings.push('Không có inventory.json — quét trực tiếp danh sách file trong manifest.');
  }

  // 2. Đọc weapon.json (tùy chọn)
  let weaponConfigSummary: string | null = null;
  if (manifest.hasWeaponJson) {
    try {
      const wpnUrl = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/weapon.json`);
      const res = await fetch(wpnUrl);
      if (res.ok) {
        weaponConfigSummary = summarizeJson(await res.json());
      }
    } catch {
      warnings.push('Không đọc được weapon.json.');
    }
  }

  // 3. Lập danh sách ứng viên OBJ có mặt trong manifest (khớp cả inventory.json)
  const manifestFileSet = new Set(manifest.files.map((f) => normalizeExportPath(f)));
  const candidatesMap = new Map<string, {relPath: string; name: string; score: number}>();

  for (const entry of inventoryEntries) {
    if (!entry.export) continue;
    const rel = normalizeExportPath(entry.export);
    if (!rel.toLowerCase().endsWith('.obj')) continue;
    if (!manifestFileSet.has(rel)) continue;
    const name = entry.name || rel.split('/').pop() || rel;
    candidatesMap.set(rel, {relPath: rel, name, score: rankObjEntry(name, rel)});
  }

  for (const f of manifest.objFiles) {
    const rel = normalizeExportPath(f);
    if (!candidatesMap.has(rel)) {
      const name = rel.split('/').pop() || rel;
      candidatesMap.set(rel, {relPath: rel, name, score: rankObjEntry(name, rel)});
    }
  }

  const orderedCandidates = [...candidatesMap.values()].sort((a, b) => b.score - a.score);
  if (preferredObjRelPath) {
    const prefNorm = normalizeExportPath(preferredObjRelPath);
    const idx = orderedCandidates.findIndex((c) => c.relPath === prefNorm);
    if (idx > 0) {
      const [chosen] = orderedCandidates.splice(idx, 1);
      orderedCandidates.unshift(chosen);
    }
  }

  if (orderedCandidates.length === 0) {
    throw new Error('Không có file OBJ nào trong gói decoded/.');
  }

  // 4. Chọn OBJ đầu tiên thực sự có triangle faces (`f ...`) — không load mù gun/model rỗng
  let selectedObjPath: string | null = null;
  let selectedObjName: string | null = null;
  let selectedObjText: string | null = null;
  const validObjList: string[] = [];

  for (const cand of orderedCandidates) {
    if (cand.score < 0 && cand.relPath !== preferredObjRelPath) continue;
    const url = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${cand.relPath}`);
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const txt = await res.text();
      const faceCount = countObjFaces(txt);
      if (faceCount <= 0) {
        warnings.push(
          `Bỏ qua ${cand.relPath.split('/').pop()} (không có face tam giác trong bản trích xuất Unity).`,
        );
        continue;
      }
      validObjList.push(cand.relPath);
      if (!selectedObjText) {
        selectedObjPath = cand.relPath;
        selectedObjName = cand.name;
        selectedObjText = txt;
      }
    } catch {
      warnings.push(`Không đọc được ${cand.relPath}.`);
    }
  }

  if (!selectedObjText || !selectedObjPath) {
    throw new Error(
      'Không tìm thấy file OBJ Phantom hợp lệ có dữ liệu tam giác (face > 0) trong decoded/.',
    );
  }

  // 5. Tìm & nạp texture PNG liên quan từ cùng gói (không chờ MTL)
  const {primaryA, variantB} = pickTexturePair(manifest.textureFiles);
  const texLoader = new THREE.TextureLoader();
  let texA: THREE.Texture | null = null;
  let texB: THREE.Texture | null = null;
  const selectedTextures: string[] = [];

  if (primaryA) {
    try {
      texA = await texLoader.loadAsync(
        resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${primaryA}`),
      );
      selectedTextures.push(primaryA.split('/').pop() ?? primaryA);
    } catch (err) {
      console.error('[PhantomAssetLoader] Lỗi nạp texture chính:', primaryA, err);
      warnings.push(`Không nạp được texture ${primaryA}.`);
    }
  } else {
    warnings.push('Không tìm thấy texture PNG vũ khí (w_my_lv2_a_512.png).');
  }

  if (variantB) {
    try {
      texB = await texLoader.loadAsync(
        resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${variantB}`),
      );
      selectedTextures.push(variantB.split('/').pop() ?? variantB);
    } catch {
      warnings.push(`Không nạp được texture biến thể ${variantB}.`);
    }
  }

  // 6. Parse OBJ chính (tay phải) trực tiếp bằng OBJLoader.parse (không kích hoạt tìm MTL)
  const objLoader = new OBJLoader();
  const parsedGroup = objLoader.parse(selectedObjText);
  const {rig, triangleCount} = normalizePhantomObjToViewModel(
    parsedGroup,
    selectedObjPath,
    texA,
    texB,
    maxAnisotropy,
    () => {},
    true,
  );

  // 7. Tải thêm mesh tay trái (w_meiying_p1_l.obj) cho trạng thái dual wield khi bật skill E
  let leftRig: PhantomViewModelRig | null = null;
  let leftObj: string | null = null;
  let leftObjName: string | null = null;
  const leftCand = validObjList.find((rel) => rel.toLowerCase().includes('w_meiying_p1_l'));
  if (leftCand) {
    try {
      const leftUrl = resolvePublicAssetUrl(`${PHANTOM_PACK_SUBPATH}/${leftCand}`);
      const res = await fetch(leftUrl);
      if (res.ok) {
        const leftText = await res.text();
        if (countObjFaces(leftText) > 0) {
          const leftGroup = objLoader.parse(leftText);
          // Chia sẻ texture texA/texB đã nạp để tránh tốn VRAM và không khởi tạo lại
          leftRig = normalizePhantomObjToViewModel(
            leftGroup,
            leftCand,
            texA,
            texB,
            maxAnisotropy,
            () => {},
            false,
          ).rig;
          leftObj = leftCand.split('/').pop() ?? leftCand;
          leftObjName = 'w_meiying_p1_l';
        }
      }
    } catch (err) {
      console.warn('[PhantomAssetLoader] Không nạp được mesh tay trái w_meiying_p1_l:', err);
      warnings.push('Không nạp được w_meiying_p1_l.obj — dùng bản sao tạm cho dual wield.');
    }
  } else {
    warnings.push('Không tìm thấy w_meiying_p1_l.obj trong decoded/ cho trạng thái dual wield.');
  }

  return {
    rig,
    leftRig,
    info: {
      source: 'public_manifest',
      manifest,
      selectedObj: selectedObjPath.split('/').pop() ?? selectedObjPath,
      selectedObjName,
      selectedObjTriangles: triangleCount,
      leftObj,
      leftObjName,
      selectedTextures,
      availableObjCandidates: validObjList,
      activeSkin: 'a',
      selectedAudio: manifest.audioFiles,
      inventorySummary,
      weaponConfigSummary,
      warnings,
      audioUrls,
      objectUrlsToRevoke: [],
    },
  };
}

/**
 * Cho phép người dùng nạp trực tiếp các file cục bộ (.obj, .png, .json, .wav/.ogg/.mp3)
 * trong trình duyệt để thử nghiệm nhanh biến thể khác.
 */
export async function loadPhantomPackFromFiles(
  fileList: FileList | File[],
  maxAnisotropy: number,
): Promise<LoadedObjViewModelResult> {
  const files = Array.from(fileList);
  const warnings: string[] = [];
  const urlsToRevoke: string[] = [];
  const fileMap = new Map<string, File>();
  const urlMap = new Map<string, string>();

  const names: string[] = [];
  for (const f of files) {
    const rel = normalizeExportPath(
      (f as File & {webkitRelativePath?: string}).webkitRelativePath || f.name,
    );
    names.push(rel);
    fileMap.set(rel, f);
    const objUrl = URL.createObjectURL(f);
    urlsToRevoke.push(objUrl);
    urlMap.set(rel, objUrl);
  }

  const lower = (s: string) => s.toLowerCase();
  const objFiles = names.filter((f) => lower(f).endsWith('.obj'));
  const textureFiles = names.filter((f) => /\.(png|jpg|jpeg|webp|bmp)$/i.test(f));
  const audioFiles = names.filter((f) => /\.(wav|ogg|mp3|m4a)$/i.test(f));
  const jsonFiles = names.filter((f) => lower(f).endsWith('.json'));

  const orderedObj = [...objFiles].sort(
    (a, b) => rankObjEntry(a.split('/').pop() ?? a, a) - rankObjEntry(b.split('/').pop() ?? b, b),
  ).reverse();

  let selectedObjPath: string | null = null;
  let selectedObjText: string | null = null;
  const validObjList: string[] = [];

  for (const rel of orderedObj) {
    const txt = await fileMap.get(rel)!.text();
    const faces = countObjFaces(txt);
    if (faces <= 0) {
      warnings.push(`Bỏ qua ${rel.split('/').pop()} (face = 0).`);
      continue;
    }
    validObjList.push(rel);
    if (!selectedObjText) {
      selectedObjPath = rel;
      selectedObjText = txt;
    }
  }

  if (!selectedObjText || !selectedObjPath) {
    urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    throw new Error('Không tìm thấy file .obj có mặt tam giác hợp lệ trong các file đã chọn.');
  }

  const {primaryA, variantB} = pickTexturePair(textureFiles);
  const texLoader = new THREE.TextureLoader();
  let texA: THREE.Texture | null = null;
  let texB: THREE.Texture | null = null;
  const selectedTextures: string[] = [];

  if (primaryA && urlMap.has(primaryA)) {
    texA = await texLoader.loadAsync(urlMap.get(primaryA)!);
    selectedTextures.push(primaryA.split('/').pop() ?? primaryA);
  }
  if (variantB && urlMap.has(variantB)) {
    texB = await texLoader.loadAsync(urlMap.get(variantB)!);
    selectedTextures.push(variantB.split('/').pop() ?? variantB);
  }

  const audioUrls: Record<string, string> = {};
  for (const af of audioFiles) {
    const u = urlMap.get(af);
    if (u) audioUrls[af.toLowerCase()] = u;
  }

  const objLoader = new OBJLoader();
  const parsedGroup = objLoader.parse(selectedObjText);
  const {rig, triangleCount} = normalizePhantomObjToViewModel(
    parsedGroup,
    selectedObjPath,
    texA,
    texB,
    maxAnisotropy,
    () => {
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    },
  );

  const manifest: PhantomAssetManifest = {
    available: true,
    basePath: 'local-upload',
    relativeDir: 'local-upload',
    files: names,
    objFiles,
    mtlFiles: [],
    textureFiles,
    audioFiles,
    jsonFiles,
    hasInventoryJson: jsonFiles.some((f) => lower(f).endsWith('inventory.json')),
    hasWeaponJson: jsonFiles.some((f) => lower(f).endsWith('weapon.json')),
  };

  return {
    rig,
    leftRig: null,
    info: {
      source: 'local_upload',
      manifest,
      selectedObj: selectedObjPath.split('/').pop() ?? selectedObjPath,
      selectedObjName: selectedObjPath.split('/').pop() ?? selectedObjPath,
      selectedObjTriangles: triangleCount,
      leftObj: null,
      leftObjName: null,
      selectedTextures,
      availableObjCandidates: validObjList,
      activeSkin: 'a',
      selectedAudio: audioFiles,
      inventorySummary: null,
      weaponConfigSummary: null,
      warnings,
      audioUrls,
      objectUrlsToRevoke: urlsToRevoke,
    },
  };
}
