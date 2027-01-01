import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  RangeTargetState,
  STATIC_OBSTACLES,
} from './rangeLogic';

export interface TargetVisual {
  id: string;
  pivot: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  headMat: THREE.MeshStandardMaterial;
  hpBarFill: THREE.Mesh;
  standMat: THREE.MeshStandardMaterial;
}

export interface RangeSceneBundle {
  targetVisuals: Map<string, TargetVisual>;
  hitMeshes: THREE.Object3D[];
  environmentMeshes: THREE.Object3D[];
  dispose: () => void;
}

function makeConcreteTexture(
  baseHex: string,
  lineHex: string,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): {albedo: THREE.CanvasTexture; bump: THREE.CanvasTexture} {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete grain
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 3;
    const alpha = 0.03 + rand() * 0.045;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x, y, w, w);
  }

  // Expansion joint grid
  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  const albedo = new THREE.CanvasTexture(c);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(repeatX, repeatY);
  albedo.anisotropy = maxAnisotropy;

  const bc = document.createElement('canvas');
  bc.width = 256;
  bc.height = 256;
  const bCtx = bc.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const v = 110 + Math.floor(rand() * 36);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  bCtx.strokeStyle = '#404040';
  bCtx.lineWidth = 2;
  bCtx.strokeRect(0, 0, 256, 256);
  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(repeatX, repeatY);

  return {albedo, bump};
}

function makeDistanceBannerTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#202630';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#e8962e';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = '#f1efe9';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBullseyeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d7d1c6';
  ctx.fillRect(0, 0, 256, 384);

  // Subtle silhouette frame
  ctx.strokeStyle = '#2d333c';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 236, 364);

  // Concentric scoring rings
  const cx = 128;
  const cy = 165;
  const rings = [
    {r: 92, color: '#2b3038'},
    {r: 68, color: '#d7d1c6'},
    {r: 44, color: '#2b3038'},
    {r: 20, color: '#e8962e'},
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.fillStyle = ring.color;
    ctx.fill();
  }

  // Cross ticks
  ctx.strokeStyle = 'rgba(43,48,56,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, 50);
  ctx.lineTo(cx, 280);
  ctx.moveTo(22, cy);
  ctx.lineTo(234, cy);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.48)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function buildFiringRangeScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  targets: RangeTargetState[],
  isSoftwareGl: boolean,
): RangeSceneBundle {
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

  // Daylight sky backdrop + horizon-matched fog
  scene.background = new THREE.Color(0xcbd7e2);
  scene.fog = new THREE.Fog(0xcbd7e2, 34, 92);

  // Procedural studio reflection environment for crisp PBR gunmetal
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  disposables.push(envRT);
  pmrem.dispose();

  // Warm/cool 3-point range lighting rig
  const hemi = new THREE.HemisphereLight(0xdce8f4, 0x625a50, 0.95);
  scene.add(hemi);

  const sunKey = new THREE.DirectionalLight(0xfff1dc, 2.05);
  sunKey.position.set(16, 26, 12);
  sunKey.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunKey.shadow.mapSize.set(1024, 1024);
    sunKey.shadow.camera.near = 2;
    sunKey.shadow.camera.far = 85;
    sunKey.shadow.camera.left = -22;
    sunKey.shadow.camera.right = 22;
    sunKey.shadow.camera.top = 34;
    sunKey.shadow.camera.bottom = -34;
    sunKey.shadow.bias = -0.0005;
    sunKey.shadow.normalBias = 0.02;
  }
  scene.add(sunKey);

  const rimFill = new THREE.DirectionalLight(0x9ec0df, 0.65);
  rimFill.position.set(-14, 10, -40);
  scene.add(rimFill);

  const environmentMeshes: THREE.Object3D[] = [];
  const hitMeshes: THREE.Object3D[] = [];

  // 1. Concrete floor & lane stripes
  const floorTex = makeConcreteTexture('#8a8e94', 'rgba(40,44,52,0.28)', 8, 18, maxAniso);
  trackTex(floorTex.albedo);
  trackTex(floorTex.bump);
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex.albedo,
      bumpMap: floorTex.bump,
      bumpScale: 0.02,
      roughness: 0.88,
      metalness: 0.05,
    }),
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(34, 72)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -24);
  floor.receiveShadow = true;
  scene.add(floor);
  environmentMeshes.push(floor);

  // Extended horizon ground slab so the range feels anchored outdoors
  const outerGroundMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x767d75, roughness: 0.96, metalness: 0.0}),
  );
  const outerGround = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(240, 240)),
    outerGroundMat,
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.set(0, -0.04, -24);
  scene.add(outerGround);

  // Safety amber firing line & lane dividers (offset Y >= 0.02 to avoid Z-fighting)
  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe8962e,
      roughness: 0.62,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const lineGeo = trackGeo(new THREE.BoxGeometry(24, 0.015, 0.16));
  const firingLine = new THREE.Mesh(lineGeo, stripeMat);
  firingLine.position.set(0, 0.012, -2.1);
  scene.add(firingLine);

  const laneDividerGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.012, 50));
  const lanePaintMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0xd9d6ce, roughness: 0.72, metalness: 0.02}),
  );
  for (const lx of [-8.2, -3.2, 3.2, 8.2]) {
    const div = new THREE.Mesh(laneDividerGeo, lanePaintMat);
    div.position.set(lx, 0.01, -27);
    scene.add(div);
  }

  // Distance line markers & overhead signage (10m, 20m, 30m, 45m)
  for (const dist of [10, 20, 30, 45]) {
    const z = -dist;
    const strip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(24.2, 0.01, 0.1)),
      lanePaintMat,
    );
    strip.position.set(0, 0.011, z);
    scene.add(strip);

    const bannerTex = trackTex(makeDistanceBannerTexture(`${dist}M`));
    const bannerMat = trackMat(
      new THREE.MeshStandardMaterial({color: 0xffffff, map: bannerTex, roughness: 0.55}),
    );
    const sign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 0.85, 0.12)), bannerMat);
    sign.position.set(-11.4, 2.7, z);
    sign.rotation.y = Math.PI / 2;
    scene.add(sign);

    const signR = sign.clone();
    signR.position.x = 11.4;
    signR.rotation.y = -Math.PI / 2;
    scene.add(signR);
  }

  // 2. Acoustic concrete side walls + backstop berm
  const wallTex = makeConcreteTexture('#58606b', 'rgba(20,24,30,0.3)', 10, 2, maxAniso);
  trackTex(wallTex.albedo);
  trackTex(wallTex.bump);
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wallTex.albedo,
      bumpMap: wallTex.bump,
      bumpScale: 0.03,
      roughness: 0.85,
      metalness: 0.06,
    }),
  );

  const sideWallGeo = trackGeo(new THREE.BoxGeometry(0.8, 5.2, 60));
  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-12.6, 2.6, -24);
  leftWall.receiveShadow = true;
  scene.add(leftWall);
  environmentMeshes.push(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(12.6, 2.6, -24);
  rightWall.receiveShadow = true;
  scene.add(rightWall);
  environmentMeshes.push(rightWall);

  // Backstop wall (behind targets at z=-53)
  const backstopMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x3f454e, roughness: 0.9, metalness: 0.05}),
  );
  const backstop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26, 6.2, 1.4)), backstopMat);
  backstop.position.set(0, 3.1, -53.2);
  scene.add(backstop);
  environmentMeshes.push(backstop);

  // Safety stripe along backstop base
  const backStripe = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(24.6, 0.35, 0.08)),
    stripeMat,
  );
  backStripe.position.set(0, 1.4, -52.45);
  scene.add(backStripe);

  // Rear wall behind spawn
  const rearWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26, 4.4, 0.8)), wallMat);
  rearWall.position.set(0, 2.2, 6.2);
  scene.add(rearWall);
  environmentMeshes.push(rearWall);

  // 3. Overhead steel canopy trusses (open sky gaps between beams)
  const trussMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x2c323b, metalness: 0.72, roughness: 0.38}),
  );
  const beamGeo = trackGeo(new THREE.BoxGeometry(25.2, 0.42, 0.42));
  const baffleGeo = trackGeo(new THREE.BoxGeometry(24.6, 0.95, 0.14));
  const baffleMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x454d59, roughness: 0.78, metalness: 0.12}),
  );
  for (const bz of [2, -8, -18, -28, -38, -48]) {
    const beam = new THREE.Mesh(beamGeo, trussMat);
    beam.position.set(0, 5.2, bz);
    beam.castShadow = !isSoftwareGl;
    scene.add(beam);

    if (bz <= -8 && bz >= -38) {
      const baffle = new THREE.Mesh(baffleGeo, baffleMat);
      baffle.position.set(0, 4.5, bz);
      scene.add(baffle);
    }
  }

  // Side accent columns
  const colGeo = trackGeo(new THREE.BoxGeometry(0.55, 5.2, 0.55));
  for (const cz of [2, -8, -18, -28, -38, -48]) {
    for (const cx of [-12.15, 12.15]) {
      const col = new THREE.Mesh(colGeo, trussMat);
      col.position.set(cx, 2.6, cz);
      scene.add(col);
    }
  }

  // 4. Composite cover barriers & shooting benches from STATIC_OBSTACLES
  const coverBodyMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x676e77, roughness: 0.86, metalness: 0.08}),
  );
  const coverCapMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x2f353d, roughness: 0.52, metalness: 0.55}),
  );
  const woodTopMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x8d6c4d, roughness: 0.76, metalness: 0.02}),
  );
  const shadowTex = trackTex(makeContactShadowTexture());
  const shadowPlaneMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    }),
  );

  for (const obs of STATIC_OBSTACLES) {
    const w = obs.maxX - obs.minX;
    const d = obs.maxZ - obs.minZ;
    const h = obs.height;
    const cx = (obs.minX + obs.maxX) / 2;
    const cz = (obs.minZ + obs.maxZ) / 2;

    const grp = new THREE.Group();
    grp.position.set(cx, 0, cz);

    if (obs.id.startsWith('bench')) {
      // Multi-part tactical shooting bench
      const top = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w, 0.09, d)),
        woodTopMat,
      );
      top.position.y = h - 0.045;
      top.castShadow = !isSoftwareGl;
      top.receiveShadow = true;
      grp.add(top);
      environmentMeshes.push(top);

      const frontEdge = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.02, 0.05, 0.05)),
        stripeMat,
      );
      frontEdge.position.set(0, h - 0.06, -d / 2 - 0.01);
      grp.add(frontEdge);

      for (const lx of [-w / 2 + 0.18, 0, w / 2 - 0.18]) {
        const leg = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.12, h - 0.09, d * 0.72)),
          trussMat,
        );
        leg.position.set(lx, (h - 0.09) / 2, 0);
        grp.add(leg);
        environmentMeshes.push(leg);
      }
    } else if (obs.id.startsWith('pillar')) {
      // Structural concrete column with steel bumper base
      const shaft = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w, h, d)),
        coverBodyMat,
      );
      shaft.position.y = h / 2;
      shaft.castShadow = !isSoftwareGl;
      shaft.receiveShadow = true;
      grp.add(shaft);
      environmentMeshes.push(shaft);

      const base = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.12, 0.45, d + 0.12)),
        coverCapMat,
      );
      base.position.y = 0.225;
      grp.add(base);

      const band = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.06, 0.14, d + 0.06)),
        stripeMat,
      );
      band.position.y = 1.45;
      grp.add(band);
    } else {
      // Tactical concrete jersey barrier (3 parts)
      const base = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w, h * 0.34, d)),
        coverCapMat,
      );
      base.position.y = h * 0.17;
      base.castShadow = !isSoftwareGl;
      base.receiveShadow = true;
      grp.add(base);
      environmentMeshes.push(base);

      const mid = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 0.96, h * 0.56, d * 0.78)),
        coverBodyMat,
      );
      mid.position.y = h * 0.62;
      mid.castShadow = !isSoftwareGl;
      mid.receiveShadow = true;
      grp.add(mid);
      environmentMeshes.push(mid);

      const cap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w, h * 0.12, d * 0.86)),
        stripeMat,
      );
      cap.position.y = h * 0.94;
      grp.add(cap);
    }

    // Contact shadow plane
    const cs = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(w + 0.8, d + 0.8)),
      shadowPlaneMat,
    );
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.015;
    grp.add(cs);

    scene.add(grp);
  }

  // 5. Composite multi-part reactive steel targets
  const bullseyeTex = trackTex(makeBullseyeTexture());
  const targetVisuals = new Map<string, TargetVisual>();
  const hpBgGeo = trackGeo(new THREE.PlaneGeometry(0.76, 0.07));
  const hpFillGeo = trackGeo(new THREE.PlaneGeometry(0.72, 0.045));
  const hpBgMat = trackMat(new THREE.MeshBasicMaterial({color: 0x16191f}));

  for (const t of targets) {
    const pivot = new THREE.Group();
    pivot.position.set(t.x, 0, t.z);

    // Base sled grounded at y=0
    const standMat = trackMat(
      new THREE.MeshStandardMaterial({color: 0x2a3039, metalness: 0.72, roughness: 0.38}),
    );
    const basePlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.95, 0.09, 0.58)),
      standMat,
    );
    basePlate.position.y = 0.045;
    pivot.add(basePlate);

    const pole = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.04, 0.045, 0.85, 10)),
      standMat,
    );
    pole.position.y = 0.46;
    pivot.add(pole);

    // Contact shadow
    const shadow = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.68, 16)),
      shadowPlaneMat,
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    pivot.add(shadow);

    // Torso target plate
    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bullseyeTex,
        roughness: 0.55,
        metalness: 0.18,
      }),
    );
    const bodyMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.68, 0.98, 0.09)),
      bodyMat,
    );
    bodyMesh.position.y = 1.24;
    bodyMesh.castShadow = !isSoftwareGl;
    bodyMesh.userData = {targetId: t.id, isHead: false};
    pivot.add(bodyMesh);
    hitMeshes.push(bodyMesh);

    // Head plate (distinct silhouette + orange rim accent)
    const headMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd9d2c5,
        emissive: 0x24170a,
        emissiveIntensity: 0.08,
        roughness: 0.48,
        metalness: 0.28,
      }),
    );
    const headMesh = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.09)),
      headMat,
    );
    headMesh.position.y = 1.94;
    headMesh.castShadow = !isSoftwareGl;
    headMesh.userData = {targetId: t.id, isHead: true};
    pivot.add(headMesh);
    hitMeshes.push(headMesh);

    // Tiny head target dot
    const headDot = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.075, 16)),
      stripeMat,
    );
    headDot.position.set(0, 1.94, 0.05);
    pivot.add(headDot);

    // Floating crisp world HP bar
    const hpBg = new THREE.Mesh(hpBgGeo, hpBgMat);
    hpBg.position.set(0, 2.28, 0.02);
    pivot.add(hpBg);

    const hpFillMat = trackMat(new THREE.MeshBasicMaterial({color: 0xe8962e}));
    const hpBarFill = new THREE.Mesh(hpFillGeo, hpFillMat);
    hpBarFill.position.set(0, 2.28, 0.026);
    pivot.add(hpBarFill);

    scene.add(pivot);
    targetVisuals.set(t.id, {
      id: t.id,
      pivot,
      bodyMesh,
      headMesh,
      bodyMat,
      headMat,
      hpBarFill,
      standMat,
    });
  }

  // Distance mountain silhouette outside the range for scenic horizon depth
  const hillMat = trackMat(
    new THREE.MeshStandardMaterial({color: 0x6f7c86, roughness: 0.95, metalness: 0}),
  );
  const hillGeo = trackGeo(new THREE.ConeGeometry(28, 16, 7));
  for (const [hx, hz, hs] of [
    [-34, -74, 1.15],
    [0, -82, 1.35],
    [36, -72, 1.0],
  ]) {
    const hill = new THREE.Mesh(hillGeo, hillMat);
    hill.position.set(hx, 6.5, hz);
    hill.scale.set(hs, hs * 0.72, hs * 0.7);
    scene.add(hill);
  }

  return {
    targetVisuals,
    hitMeshes,
    environmentMeshes,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
