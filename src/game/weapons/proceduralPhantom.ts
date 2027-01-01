import * as THREE from 'three';

export interface PhantomViewModelRig {
  root: THREE.Group;
  gunBody: THREE.Group;
  magazine: THREE.Group;
  chargingHandle: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
  skillAccents: THREE.MeshStandardMaterial[];
  reticleMat: THREE.MeshBasicMaterial;
  source: 'procedural' | 'obj_pack';
  setSkinVariant?: (variant: 'a' | 'b') => void;
  setSkillSkin?: (active: boolean) => void;
  dispose: () => void;
}

/**
 * Fallback procedural SMG II viewmodel used while OBJ assets load or when no asset pack is available.
 */
export function buildProceduralPhantomViewModel(_maxAnisotropy: number): PhantomViewModelRig {
  const root = new THREE.Group();
  root.name = 'phantom_procedural_viewmodel_root';

  const gunBody = new THREE.Group();
  gunBody.name = 'phantom_procedural_body';
  gunBody.scale.setScalar(1.14);
  root.add(gunBody);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const receiverMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x262b36,
      metalness: 0.65,
      roughness: 0.32,
    }),
  );

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4154,
      metalness: 0.72,
      roughness: 0.28,
    }),
  );

  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe8962e,
      emissive: 0x523008,
      emissiveIntensity: 0.28,
      metalness: 0.45,
      roughness: 0.25,
    }),
  );

  const reticleMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe8962e,
      transparent: true,
      opacity: 0.92,
    }),
  );

  // Upper receiver
  const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.082, 0.46)), receiverMat);
  upper.position.set(0, 0.02, -0.06);
  gunBody.add(upper);

  // Shroud & barrel
  const shroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.062, 0.22)), trimMat);
  shroud.position.set(0, 0.015, -0.34);
  gunBody.add(shroud);

  const barrel = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.013, 0.015, 0.14, 10)),
    trimMat,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.022, -0.47);
  gunBody.add(barrel);

  // Side accent rails
  const railLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.38)), accentMat);
  railLeft.position.set(-0.036, 0.036, -0.14);
  gunBody.add(railLeft);

  const railRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.38)), accentMat);
  railRight.position.set(0.036, 0.036, -0.14);
  gunBody.add(railRight);

  // Optic housing & reticle dot
  const opticBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.024, 0.08)), trimMat);
  opticBase.position.set(0, 0.072, -0.05);
  gunBody.add(opticBase);

  const opticDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.006, 12)), reticleMat);
  opticDot.position.set(0, 0.095, -0.05);
  gunBody.add(opticDot);

  // Grip
  const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.12, 0.052)), receiverMat);
  grip.position.set(0, -0.068, 0.08);
  grip.rotation.x = -0.28;
  gunBody.add(grip);

  // Animated magazine
  const magazine = new THREE.Group();
  magazine.position.set(0, -0.045, -0.16);
  const magMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.15, 0.048)), trimMat);
  magMesh.position.set(0, -0.04, 0);
  magMesh.rotation.x = 0.12;
  magazine.add(magMesh);
  gunBody.add(magazine);

  // Animated charging handle
  const chargingHandle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.092, 0.014, 0.022)),
    accentMat,
  );
  chargingHandle.position.set(0, 0.05, -0.12);
  gunBody.add(chargingHandle);

  // Muzzle anchor point (-Z forward)
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.022, -0.56);
  gunBody.add(muzzlePoint);

  let manualSkin: 'a' | 'b' = 'a';
  const applySkin = (variant: 'a' | 'b') => {
    if (variant === 'b') {
      receiverMat.color.setHex(0x3a2029);
      accentMat.color.setHex(0x6dff5c);
    } else {
      receiverMat.color.setHex(0x262b36);
      accentMat.color.setHex(0xe8962e);
    }
  };

  return {
    root,
    gunBody,
    magazine,
    chargingHandle,
    muzzlePoint,
    skillAccents: [accentMat],
    reticleMat,
    source: 'procedural',
    setSkinVariant: (variant: 'a' | 'b') => {
      manualSkin = variant;
      applySkin(variant);
    },
    setSkillSkin: (active: boolean) => {
      if (active) {
        receiverMat.color.setHex(0x252840);
        accentMat.color.setHex(0x62f2ff);
      } else {
        applySkin(manualSkin);
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
