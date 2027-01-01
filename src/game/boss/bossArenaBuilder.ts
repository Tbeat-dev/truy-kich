import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BOSS_ARENA_OBSTACLES,
  BOSS_ARENA_RADIUS,
  BossEntityState,
} from './bossLogic';

export interface BossRig {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  coreCage: THREE.Mesh;
  coreMesh: THREE.Mesh;
  leftMuzzle: THREE.Object3D;
  rightMuzzle: THREE.Object3D;
  armorMats: THREE.MeshStandardMaterial[];
  accentMats: THREE.MeshStandardMaterial[];
  coreMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshStandardMaterial;
  hitMeshes: THREE.Object3D[];
}

export interface BossArenaBundle {
  bossRig: BossRig;
  hitMeshes: THREE.Object3D[];
  environmentMeshes: THREE.Object3D[];
  slamWarningRing: THREE.Mesh;
  slamWarningFill: THREE.Mesh;
  slamWarningMat: THREE.MeshBasicMaterial;
  slamFillMat: THREE.MeshBasicMaterial;
  reactorRing: THREE.Mesh;
  skyRing: THREE.Mesh;
  bossLight: THREE.PointLight;
  dispose: () => void;
}

function makeArenaFloorTexture(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  // Deep brushed gunmetal concrete base
  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.52);
  grad.addColorStop(0, '#2a3342');
  grad.addColorStop(0.55, '#1e2632');
  grad.addColorStop(1, '#151b25');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle industrial grit
  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 3;
    const a = 0.02 + rand() * 0.035;
    ctx.fillStyle = rand() > 0.5 ? `rgba(180,210,255,${a})` : `rgba(0,0,0,${a + 0.02})`;
    ctx.fillRect(x, y, w, w);
  }

  // Steel panel grid
  ctx.strokeStyle = 'rgba(130, 160, 200, 0.14)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Concentric glowing reactor rings
  const ringSpecs = [
    {r: 95, color: 'rgba(65, 224, 255, 0.65)', lw: 5},
    {r: 165, color: 'rgba(232, 150, 46, 0.55)', lw: 4},
    {r: 310, color: 'rgba(95, 246, 255, 0.32)', lw: 4},
    {r: 455, color: 'rgba(232, 150, 46, 0.72)', lw: 10},
  ];
  for (const rs of ringSpecs) {
    ctx.beginPath();
    ctx.arc(cx, cy, rs.r, 0, Math.PI * 2);
    ctx.strokeStyle = rs.color;
    ctx.lineWidth = rs.lw;
    ctx.stroke();
  }

  // Radial walkway lanes (8 directions)
  ctx.strokeStyle = 'rgba(140, 175, 220, 0.22)';
  ctx.lineWidth = 6;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 95, cy + Math.sin(a) * 95);
    ctx.lineTo(cx + Math.cos(a) * 455, cy + Math.sin(a) * 455);
    ctx.stroke();
  }

  const albedo = new THREE.CanvasTexture(c);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAnisotropy;

  const bc = document.createElement('canvas');
  bc.width = 512;
  bc.height = 512;
  const bCtx = bc.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  bCtx.strokeStyle = '#3c3c3c';
  bCtx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 32) {
    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i, 512);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, i);
    bCtx.lineTo(512, i);
    bCtx.stroke();
  }
  const bump = new THREE.CanvasTexture(bc);
  bump.anisotropy = maxAnisotropy;

  return {albedo, bump};
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 122);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function makeHazardStripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f252e';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#e8962e';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 24, 64);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 24, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function buildBossMechRig(
  isSoftwareGl: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  shadowTex: THREE.Texture,
): BossRig {
  const root = new THREE.Group();
  const hitMeshes: THREE.Object3D[] = [];

  // PBR materials with clear roughness/metalness contrast
  const chassisDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a202c,
      metalness: 0.82,
      roughness: 0.34,
    }),
  );
  const armorCrimsonMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x701925,
      metalness: 0.68,
      roughness: 0.28,
    }),
  );
  const armorTrimGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd19432,
      metalness: 0.9,
      roughness: 0.22,
    }),
  );
  const jointMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2f3745,
      metalness: 0.48,
      roughness: 0.62,
    }),
  );
  const coreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffa02e,
      emissive: 0xff5500,
      emissiveIntensity: 1.55,
      metalness: 0.2,
      roughness: 0.16,
    }),
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff3b4e,
      emissive: 0xe6142e,
      emissiveIntensity: 1.85,
      metalness: 0.1,
      roughness: 0.15,
    }),
  );

  const registerHit = (
    mesh: THREE.Mesh,
    zone: 'body' | 'head' | 'core',
    castShadow = false,
  ) => {
    mesh.userData = {isBoss: true, bossZone: zone};
    mesh.castShadow = castShadow && !isSoftwareGl;
    mesh.receiveShadow = false;
    hitMeshes.push(mesh);
  };

  // Contact shadow disc grounded under Boss
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
    }),
  );
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(4.4, 24)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.03;
  root.add(shadowDisc);

  // Legs (articulated heavy mech stance)
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 1.42, 2.35, 0);

    const thigh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.05, 1.45, 1.15)), chassisDarkMat);
    thigh.position.set(0, -0.55, 0.1);
    thigh.rotation.x = -0.18;
    registerHit(thigh, 'body');
    leg.add(thigh);

    const kneePad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.18, 0.56, 0.55)), armorCrimsonMat);
    kneePad.position.set(0, -1.18, 0.6);
    registerHit(kneePad, 'body');
    leg.add(kneePad);

    const shin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 1.4, 1.28)), chassisDarkMat);
    shin.position.set(0, -1.68, -0.08);
    registerHit(shin, 'body');
    leg.add(shin);

    const foot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 0.48, 2.15)), armorTrimGoldMat);
    foot.position.set(0, -2.12, 0.35);
    registerHit(foot, 'body');
    leg.add(foot);

    return leg;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  root.add(leftLeg, rightLeg);

  // Torso group pivoted at waist (y = 2.45)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 2.45, 0);
  root.add(torsoGroup);

  const pelvis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.85, 0.85, 1.85)), jointMat);
  pelvis.position.set(0, 0.25, 0);
  registerHit(pelvis, 'body');
  torsoGroup.add(pelvis);

  const waistPiston = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.95, 1.15, 0.95, 12)),
    chassisDarkMat,
  );
  waistPiston.position.set(0, 0.95, 0);
  registerHit(waistPiston, 'body');
  torsoGroup.add(waistPiston);

  // Main Chest Hull (composite layered armor — primary shadow caster)
  const chestHull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.9, 2.35, 2.55)), chassisDarkMat);
  chestHull.position.set(0, 2.3, 0.08);
  registerHit(chestHull, 'body', true);
  torsoGroup.add(chestHull);

  const chestPlateL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.25, 1.95, 0.85)), armorCrimsonMat);
  chestPlateL.position.set(-1.35, 2.38, 1.25);
  chestPlateL.rotation.y = 0.22;
  registerHit(chestPlateL, 'body');
  torsoGroup.add(chestPlateL);

  const chestPlateR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.25, 1.95, 0.85)), armorCrimsonMat);
  chestPlateR.position.set(1.35, 2.38, 1.25);
  chestPlateR.rotation.y = -0.22;
  registerHit(chestPlateR, 'body');
  torsoGroup.add(chestPlateR);

  // Gold collarbone ribs
  const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.15, 0.34, 2.75)), armorTrimGoldMat);
  collar.position.set(0, 3.45, 0.1);
  registerHit(collar, 'body');
  torsoGroup.add(collar);

  // WEAKPOINT 1: Glowing Chest Core (Critical Weakpoint!)
  const coreCage = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.84, 0.13, 12, 24)),
    armorTrimGoldMat,
  );
  coreCage.position.set(0, 2.28, 1.48);
  torsoGroup.add(coreCage);

  const coreMesh = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.68, 1)), coreMat);
  coreMesh.position.set(0, 2.28, 1.56);
  registerHit(coreMesh, 'core');
  torsoGroup.add(coreMesh);

  // Dorsal thruster wings & fins (dramatic boss silhouette)
  for (const side of [-1, 1] as const) {
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.35, 3.1, 1.25)), armorCrimsonMat);
    fin.position.set(side * 1.9, 3.65, -1.25);
    fin.rotation.z = side * -0.28;
    fin.rotation.x = -0.25;
    registerHit(fin, 'body');
    torsoGroup.add(fin);

    const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 3.25, 0.25)), armorTrimGoldMat);
    trim.position.set(side * 2.05, 3.7, -1.78);
    trim.rotation.z = side * -0.28;
    trim.rotation.x = -0.25;
    torsoGroup.add(trim);
  }

  // WEAKPOINT 2: Armored Head + Visor + Horns (Headshot Critical!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 4.18, 0.25);
  torsoGroup.add(headGroup);

  const skull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 1.15, 1.42)), chassisDarkMat);
  registerHit(skull, 'head');
  headGroup.add(skull);

  const helmCrown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.36, 1.6)), armorCrimsonMat);
  helmCrown.position.set(0, 0.56, -0.05);
  registerHit(helmCrown, 'head');
  headGroup.add(helmCrown);

  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.22, 0.34, 0.25)), visorMat);
  visor.position.set(0, 0.08, 0.72);
  registerHit(visor, 'head');
  headGroup.add(visor);

  for (const side of [-1, 1] as const) {
    const horn = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.18, 1.05, 6)), armorTrimGoldMat);
    horn.position.set(side * 0.68, 0.92, 0.15);
    horn.rotation.z = side * -0.45;
    horn.rotation.x = 0.22;
    headGroup.add(horn);
  }

  // Twin Articulated Arms + Shoulder Plasma Pods
  const buildArm = (side: -1 | 1): {group: THREE.Group; muzzle: THREE.Object3D} => {
    const arm = new THREE.Group();
    arm.position.set(side * 2.85, 3.05, 0.1);

    const pauldron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 1.35, 2.2)), armorCrimsonMat);
    pauldron.position.set(side * 0.2, 0.35, 0);
    pauldron.rotation.z = side * -0.15;
    registerHit(pauldron, 'body');
    arm.add(pauldron);

    const pauldronTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.88, 0.24, 2.32)), armorTrimGoldMat);
    pauldronTrim.position.set(side * 0.2, 0.95, 0);
    pauldronTrim.rotation.z = side * -0.15;
    arm.add(pauldronTrim);

    const upperArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.5, 1.65, 10)), jointMat);
    upperArm.position.set(side * 0.35, -0.85, 0.1);
    registerHit(upperArm, 'body');
    arm.add(upperArm);

    const cannonPod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.05, 1.05, 2.55)), chassisDarkMat);
    cannonPod.position.set(side * 0.42, -1.78, 1.02);
    registerHit(cannonPod, 'body');
    arm.add(cannonPod);

    const barrelRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.42, 0.08, 10, 18)),
      coreMat,
    );
    barrelRing.position.set(side * 0.42, -1.78, 2.32);
    arm.add(barrelRing);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(side * 0.42, -1.78, 2.55);
    arm.add(muzzle);

    return {group: arm, muzzle};
  };

  const leftArmBuilt = buildArm(-1);
  const rightArmBuilt = buildArm(1);
  torsoGroup.add(leftArmBuilt.group, rightArmBuilt.group);

  return {
    root,
    torsoGroup,
    leftLeg,
    rightLeg,
    leftArm: leftArmBuilt.group,
    rightArm: rightArmBuilt.group,
    coreCage,
    coreMesh,
    leftMuzzle: leftArmBuilt.muzzle,
    rightMuzzle: rightArmBuilt.muzzle,
    armorMats: [chassisDarkMat, armorCrimsonMat, jointMat],
    accentMats: [armorTrimGoldMat],
    coreMat,
    visorMat,
    hitMeshes,
  };
}

export function buildBossArenaScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  boss: BossEntityState,
  isSoftwareGl: boolean,
): BossArenaBundle {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const disposables: {dispose: () => void}[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };

  // Dramatic sci-fi industrial reactor arena atmosphere (echoing the reference arena backdrop)
  scene.background = new THREE.Color(0x131926);
  scene.fog = new THREE.FogExp2(0x141b28, 0.0082);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  disposables.push(envRT);
  pmrem.dispose();

  // Warm key + cool industrial hemisphere + crisp rim light
  const hemi = new THREE.HemisphereLight(0x88b4e6, 0x261d1c, 1.12);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe7c9, 2.2);
  keyLight.position.set(18, 36, 26);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 120;
    keyLight.shadow.camera.left = -42;
    keyLight.shadow.camera.right = 42;
    keyLight.shadow.camera.top = 42;
    keyLight.shadow.camera.bottom = -42;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.025;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x52c8ff, 1.15);
  rimLight.position.set(-16, 14, -28);
  scene.add(rimLight);

  const bossLight = new THREE.PointLight(0xff6b2b, 3.6, 26, 1.4);
  bossLight.position.set(boss.x, 5.2, boss.z + 2.5);
  scene.add(bossLight);

  const environmentMeshes: THREE.Object3D[] = [];
  const floorTex = makeArenaFloorTexture(maxAniso);
  trackTex(floorTex.albedo);
  trackTex(floorTex.bump);
  const shadowTex = trackTex(makeContactShadowTexture());
  const hazardTex = trackTex(makeHazardStripeTexture());

  // 1. Circular Arena Floor
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex.albedo,
      roughness: 0.62,
      metalness: 0.36,
    }),
  );
  const arenaFloor = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(BOSS_ARENA_RADIUS + 2, 64)),
    floorMat,
  );
  arenaFloor.rotation.x = -Math.PI / 2;
  arenaFloor.receiveShadow = true;
  scene.add(arenaFloor);
  environmentMeshes.push(arenaFloor);

  // Outer lower industrial pit floor extending to horizon
  const pitMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x0f141e, roughness: 0.9, metalness: 0.1}),
  );
  const outerFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(260, 260)), pitMat);
  outerFloor.rotation.x = -Math.PI / 2;
  outerFloor.position.y = -0.35;
  scene.add(outerFloor);

  // Central spinning holographic reactor ring
  const reactorRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x56ecff,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const reactorRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(6.8, 7.5, 48)),
    reactorRingMat,
  );
  reactorRing.rotation.x = -Math.PI / 2;
  reactorRing.position.set(0, 0.03, -2);
  scene.add(reactorRing);

  // 2. Massive perimeter containment wall ring, pillars & glowing sky gantry
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x252d3a, metalness: 0.72, roughness: 0.42}),
  );
  const concreteWallMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x2f3847, metalness: 0.25, roughness: 0.78}),
  );
  const cyanStripMat = trackMat(
    new THREE.MeshBasicMaterial({color: 0x45e8ff}),
  );
  const amberStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hazardTex,
      roughness: 0.6,
      metalness: 0.15,
    }),
  );

  // Low octagonal/circular barricade ring around arena edge
  const edgeCurb = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(BOSS_ARENA_RADIUS + 0.45, 0.85, 8, 60)),
    steelMat,
  );
  edgeCurb.rotation.x = Math.PI / 2;
  edgeCurb.position.y = 0.62;
  scene.add(edgeCurb);
  environmentMeshes.push(edgeCurb);

  // 12 soaring perimeter industrial buttress columns + overhead ring truss
  const numCols = 12;
  const pillarGeo = trackGeo(new THREE.BoxGeometry(2.8, 22, 2.8));
  const beaconGeo = trackGeo(new THREE.BoxGeometry(0.5, 14.5, 0.4));
  const segLen = (2 * Math.PI * (BOSS_ARENA_RADIUS + 3.0)) / numCols + 1.5;
  const wallGeo = trackGeo(new THREE.BoxGeometry(segLen, 11.5, 1.3));
  for (let i = 0; i < numCols; i++) {
    const angle = (i * Math.PI * 2) / numCols + Math.PI / 12;
    const px = Math.cos(angle) * (BOSS_ARENA_RADIUS + 1.8);
    const pz = Math.sin(angle) * (BOSS_ARENA_RADIUS + 1.8);

    const col = new THREE.Mesh(pillarGeo, concreteWallMat);
    col.position.set(px, 11.0, pz);
    col.rotation.y = -angle;
    scene.add(col);
    environmentMeshes.push(col);

    const beacon = new THREE.Mesh(beaconGeo, cyanStripMat);
    beacon.position.set(
      Math.cos(angle) * (BOSS_ARENA_RADIUS + 0.4),
      9.2,
      Math.sin(angle) * (BOSS_ARENA_RADIUS + 0.4),
    );
    beacon.rotation.y = -angle;
    scene.add(beacon);

    // Side bay wall segment connecting pillars
    const nextAngle = ((i + 1) * Math.PI * 2) / numCols + Math.PI / 12;
    const midA = (angle + nextAngle) / 2;
    const wallSeg = new THREE.Mesh(wallGeo, steelMat);
    wallSeg.position.set(
      Math.cos(midA) * (BOSS_ARENA_RADIUS + 3.0),
      5.75,
      Math.sin(midA) * (BOSS_ARENA_RADIUS + 3.0),
    );
    wallSeg.rotation.y = -midA + Math.PI / 2;
    scene.add(wallSeg);
    environmentMeshes.push(wallSeg);
  }

  // Overhead glowing arena ring truss
  const overheadTruss = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(BOSS_ARENA_RADIUS + 1.2, 1.05, 8, 60)),
    steelMat,
  );
  overheadTruss.rotation.x = Math.PI / 2;
  overheadTruss.position.y = 21.5;
  scene.add(overheadTruss);

  const skyRingMat = trackMat(
    new THREE.MeshBasicMaterial({color: 0x5beaff, transparent: true, opacity: 0.72}),
  );
  const skyRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(30.5, 0.28, 8, 64)),
    skyRingMat,
  );
  skyRing.rotation.x = Math.PI / 2;
  skyRing.position.y = 20.5;
  scene.add(skyRing);

  // 3. Tactical armored cover barriers from BOSS_ARENA_OBSTACLES
  const coverMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x3b4658, roughness: 0.65, metalness: 0.35}),
  );
  const coverShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.6,
    }),
  );

  for (const obs of BOSS_ARENA_OBSTACLES) {
    const w = obs.maxX - obs.minX;
    const d = obs.maxZ - obs.minZ;
    const h = obs.height;
    const cx = (obs.minX + obs.maxX) / 2;
    const cz = (obs.minZ + obs.maxZ) / 2;

    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h * 0.35, d)), steelMat);
    base.position.y = h * 0.175;
    base.castShadow = !isSoftwareGl;
    base.receiveShadow = true;
    grp.add(base);
    environmentMeshes.push(base);

    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.92, h * 0.52, d * 0.82)), coverMat);
    upper.position.y = h * 0.61;
    upper.castShadow = !isSoftwareGl;
    upper.receiveShadow = true;
    grp.add(upper);
    environmentMeshes.push(upper);

    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.96, h * 0.14, d * 0.86)), amberStripMat);
    cap.position.y = h * 0.93;
    grp.add(cap);

    const cs = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w + 1.4, d + 1.4)), coverShadowMat);
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.025;
    grp.add(cs);

    scene.add(grp);
  }

  // 4. Boss slam telegraph ring (hidden until windup_slam)
  const slamWarningMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff3b47,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const slamWarningRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.86, 1.0, 48)),
    slamWarningMat,
  );
  slamWarningRing.rotation.x = -Math.PI / 2;
  slamWarningRing.position.y = 0.045;
  slamWarningRing.visible = false;
  scene.add(slamWarningRing);

  const slamFillMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff2e3a,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const slamWarningFill = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(1.0, 48)),
    slamFillMat,
  );
  slamWarningFill.rotation.x = -Math.PI / 2;
  slamWarningFill.position.y = 0.04;
  slamWarningFill.visible = false;
  scene.add(slamWarningFill);

  // 5. Composite Articulated Boss Mech
  const bossRig = buildBossMechRig(isSoftwareGl, trackGeo, trackMat, shadowTex);
  bossRig.root.position.set(boss.x, 0, boss.z);
  scene.add(bossRig.root);

  return {
    bossRig,
    hitMeshes: bossRig.hitMeshes,
    environmentMeshes,
    slamWarningRing,
    slamWarningFill,
    slamWarningMat,
    slamFillMat,
    reactorRing,
    skyRing,
    bossLight,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
