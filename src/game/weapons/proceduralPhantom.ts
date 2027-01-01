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
  setSkillSkin?: (active: boolean) => void;
  setSkinVariant?: (variant: 'a' | 'b') => void;
  dispose: () => void;
}

/**
 * Tạo model SMG II procedural gồm nhiều chi tiết PBR tách biệt để hiển thị ngay
 * khi gói OBJ/texture gốc `public/assets/weapon/phantom_smg2_clone/` chưa có mặt.
 */
export function buildProceduralPhantomViewModel(
  maxAnisotropy = 4,
): PhantomViewModelRig {
  const root = new THREE.Group();
  root.name = 'phantom_viewmodel_root';

  const gunBody = new THREE.Group();
  gunBody.name = 'phantom_gun_body';
  root.add(gunBody);

  // Brushed gunmetal micro-texture
  const brushCanvas = document.createElement('canvas');
  brushCanvas.width = 256;
  brushCanvas.height = 256;
  const bCtx = brushCanvas.getContext('2d')!;
  bCtx.fillStyle = '#3a414c';
  bCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 52 + ((Math.sin(y * 1.9) * 0.5 + 0.5) * 20) + ((y * 37) % 11);
    bCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
    bCtx.fillRect(0, y, 256, 1);
  }
  const brushTex = new THREE.CanvasTexture(brushCanvas);
  brushTex.wrapS = THREE.RepeatWrapping;
  brushTex.wrapT = THREE.RepeatWrapping;
  brushTex.colorSpace = THREE.SRGBColorSpace;
  brushTex.anisotropy = maxAnisotropy;

  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: brushTex,
    metalness: 0.78,
    roughness: 0.34,
  });

  const polymerMat = new THREE.MeshStandardMaterial({
    color: 0x22262d,
    metalness: 0.14,
    roughness: 0.78,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    metalness: 0.85,
    roughness: 0.28,
  });

  const amberTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe8962e,
    emissive: 0x6b3a08,
    emissiveIntensity: 0.35,
    metalness: 0.45,
    roughness: 0.35,
  });

  const skillStripMat = new THREE.MeshStandardMaterial({
    color: 0x3f4c59,
    emissive: 0x1b6d78,
    emissiveIntensity: 0.25,
    metalness: 0.3,
    roughness: 0.28,
  });

  const opticGlassMat = new THREE.MeshStandardMaterial({
    color: 0x8ad8e4,
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.15,
    depthWrite: false,
  });

  const reticleMat = new THREE.MeshBasicMaterial({
    color: 0x38e2d8,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });

  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // 1. Upper receiver (beveled profile along -Z)
  const upperReceiver = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.064, 0.072, 0.36)),
    gunmetalMat,
  );
  upperReceiver.position.set(0, 0.015, -0.05);
  gunBody.add(upperReceiver);

  // Top bevel rib
  const topRib = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.044, 0.016, 0.37)),
    darkSteelMat,
  );
  topRib.position.set(0, 0.056, -0.055);
  gunBody.add(topRib);

  // Picatinny rail teeth
  for (let i = 0; i < 10; i++) {
    const tooth = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.036, 0.008, 0.016)),
      darkSteelMat,
    );
    tooth.position.set(0, 0.066, 0.09 - i * 0.032);
    gunBody.add(tooth);
  }

  // 2. Lower receiver
  const lowerReceiver = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.054, 0.052, 0.24)),
    polymerMat,
  );
  lowerReceiver.position.set(0, -0.034, -0.02);
  gunBody.add(lowerReceiver);

  // 3. Handguard / perforated shroud
  const shroud = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.06, 0.062, 0.23)),
    gunmetalMat,
  );
  shroud.position.set(0, 0.01, -0.32);
  gunBody.add(shroud);

  // Vent slots (dark recessed strips + accent bars)
  for (let i = 0; i < 3; i++) {
    const slotL = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.006, 0.014, 0.042)),
      skillStripMat,
    );
    slotL.position.set(-0.031, 0.014, -0.25 - i * 0.058);
    gunBody.add(slotL);

    const slotR = slotL.clone();
    slotR.position.x = 0.031;
    gunBody.add(slotR);
  }

  // Side amber stripe on receiver
  const stripeL = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.005, 0.009, 0.21)),
    amberTrimMat,
  );
  stripeL.position.set(-0.033, 0.03, -0.04);
  gunBody.add(stripeL);

  const stripeR = stripeL.clone();
  stripeR.position.x = 0.033;
  gunBody.add(stripeR);

  // 4. Suppressed barrel assembly
  const barrel = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 16)),
    darkSteelMat,
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.012, -0.49);
  gunBody.add(barrel);

  const suppressorCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.023, 0.023, 0.035, 16)),
    amberTrimMat,
  );
  suppressorCollar.rotation.x = Math.PI / 2;
  suppressorCollar.position.set(0, 0.012, -0.425);
  gunBody.add(suppressorCollar);

  const muzzleTip = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.019, 0.021, 0.032, 16)),
    gunmetalMat,
  );
  muzzleTip.rotation.x = Math.PI / 2;
  muzzleTip.position.set(0, 0.012, -0.605);
  gunBody.add(muzzleTip);

  // 5. Pistol grip
  const grip = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.038, 0.135, 0.056)),
    polymerMat,
  );
  grip.position.set(0, -0.1, 0.068);
  grip.rotation.x = -0.32;
  gunBody.add(grip);

  // Trigger guard
  const triggerGuard = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.018, 0.01, 0.072)),
    darkSteelMat,
  );
  triggerGuard.position.set(0, -0.072, 0.008);
  gunBody.add(triggerGuard);

  // 6. Tactical angled foregrip
  const foregrip = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.034, 0.068, 0.044)),
    polymerMat,
  );
  foregrip.position.set(0, -0.048, -0.31);
  foregrip.rotation.x = 0.42;
  gunBody.add(foregrip);

  // 7. Telescoping stock
  const stockTube = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.032, 0.034, 0.17)),
    darkSteelMat,
  );
  stockTube.position.set(0, 0.008, 0.19);
  gunBody.add(stockTube);

  const buttPlate = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.044, 0.115, 0.026)),
    polymerMat,
  );
  buttPlate.position.set(0, -0.02, 0.275);
  gunBody.add(buttPlate);

  // 8. Charging handle (animated backward on fire)
  const chargingHandle = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.048, 0.018, 0.046)),
    amberTrimMat,
  );
  chargingHandle.position.set(-0.028, 0.042, -0.12);
  gunBody.add(chargingHandle);

  // 9. Holographic sight frame + lens + glowing reticle dot
  const opticBase = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.046, 0.018, 0.088)),
    darkSteelMat,
  );
  opticBase.position.set(0, 0.074, 0.01);
  gunBody.add(opticBase);

  const opticHoodL = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.007, 0.046, 0.078)),
    gunmetalMat,
  );
  opticHoodL.position.set(-0.021, 0.102, 0.01);
  gunBody.add(opticHoodL);

  const opticHoodR = opticHoodL.clone();
  opticHoodR.position.x = 0.021;
  gunBody.add(opticHoodR);

  const opticHoodTop = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.049, 0.007, 0.078)),
    gunmetalMat,
  );
  opticHoodTop.position.set(0, 0.125, 0.01);
  gunBody.add(opticHoodTop);

  const opticLens = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.036, 0.038)),
    opticGlassMat,
  );
  opticLens.position.set(0, 0.102, -0.015);
  gunBody.add(opticLens);

  const reticleDot = new THREE.Mesh(
    track(new THREE.RingGeometry(0.0018, 0.0044, 16)),
    reticleMat,
  );
  reticleDot.position.set(0, 0.102, -0.014);
  gunBody.add(reticleDot);

  // 10. Extended curved magazine (detachable animated group)
  const magazine = new THREE.Group();
  magazine.name = 'phantom_magazine';
  magazine.position.set(0, -0.045, -0.105);

  const magUpper = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.032, 0.12, 0.048)),
    darkSteelMat,
  );
  magUpper.position.set(0, -0.055, 0);
  magazine.add(magUpper);

  const magLower = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.03, 0.11, 0.046)),
    polymerMat,
  );
  magLower.position.set(0, -0.155, -0.018);
  magLower.rotation.x = 0.24;
  magazine.add(magLower);

  const magBasePlate = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.034, 0.018, 0.052)),
    amberTrimMat,
  );
  magBasePlate.position.set(0, -0.205, -0.032);
  magBasePlate.rotation.x = 0.24;
  magazine.add(magBasePlate);

  gunBody.add(magazine);

  // 11. Muzzle anchor (world position for flash & tracers)
  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.012, -0.635);
  gunBody.add(muzzlePoint);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    brushTex.dispose();
    gunmetalMat.dispose();
    polymerMat.dispose();
    darkSteelMat.dispose();
    amberTrimMat.dispose();
    skillStripMat.dispose();
    opticGlassMat.dispose();
    reticleMat.dispose();
  };

  return {
    root,
    gunBody,
    magazine,
    chargingHandle,
    muzzlePoint,
    skillAccents: [skillStripMat, amberTrimMat],
    reticleMat,
    source: 'procedural',
    dispose,
  };
}
