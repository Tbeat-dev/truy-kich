import * as THREE from 'three';
import {EnemyEntityState, EnemyKind} from './rogueliteData';

export interface EnemyRigVisual {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  hpBarFill: THREE.Mesh;
  hpBarBg: THREE.Mesh;
  hitMeshes: THREE.Object3D[];
  flashMats: THREE.MeshStandardMaterial[];
  muzzlePoint: THREE.Object3D;
}

/**
 * Shared low-overhead geometry/material library for normal & elite enemies.
 * Reusing geometries & materials keeps draw cost tiny even with 12+ active foes.
 */
export class EnemyRigFactory {
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  private boxGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
  private octGeo = this.trackGeo(new THREE.OctahedronGeometry(0.65, 0));
  private cylGeo = this.trackGeo(new THREE.CylinderGeometry(0.45, 0.55, 1, 8));
  private barGeo = this.trackGeo(new THREE.PlaneGeometry(1.5, 0.14));
  private barBgGeo = this.trackGeo(new THREE.PlaneGeometry(1.56, 0.2));

  private barBgMat = this.trackMat(
    new THREE.MeshBasicMaterial({color: 0x090d14, side: THREE.DoubleSide, depthTest: true}),
  );

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }
  private trackMat<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  public create(enemy: EnemyEntityState): EnemyRigVisual {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);
    const hitMeshes: THREE.Object3D[] = [];
    const flashMats: THREE.MeshStandardMaterial[] = [];

    const register = (mesh: THREE.Mesh, zone: 'body' | 'head') => {
      mesh.userData = {isEnemy: true, enemyId: enemy.id, enemyZone: zone};
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      hitMeshes.push(mesh);
    };

    const makeBodyMat = (color: number, metalness = 0.6, roughness = 0.38) => {
      const m = this.trackMat(new THREE.MeshStandardMaterial({color, metalness, roughness}));
      flashMats.push(m);
      return m;
    };
    const makeGlowMat = (color: number, emissive: number, intensity = 1.6) =>
      this.trackMat(
        new THREE.MeshStandardMaterial({
          color,
          emissive,
          emissiveIntensity: intensity,
          roughness: 0.2,
          metalness: 0.2,
        }),
      );

    const muzzlePoint = new THREE.Object3D();
    let hpBarY = enemy.height + 0.55;
    let barColor = 0xef4444;

    if (enemy.kind === 'drone') {
      barColor = 0x38bdf8;
      const hullMat = makeBodyMat(0x233044, 0.72, 0.32);
      const glowMat = makeGlowMat(0x5ff6ff, 0x00d9ff, 1.75);

      const core = new THREE.Mesh(this.octGeo, hullMat);
      core.scale.set(1.05, 0.8, 1.05);
      register(core, 'body');
      bodyGroup.add(core);

      const eye = new THREE.Mesh(this.boxGeo, glowMat);
      eye.scale.set(0.7, 0.28, 0.35);
      eye.position.set(0, 0.05, 0.55);
      register(eye, 'head');
      bodyGroup.add(eye);

      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(this.boxGeo, hullMat);
        wing.scale.set(0.95, 0.16, 0.55);
        wing.position.set(s * 0.95, 0.1, 0);
        wing.rotation.z = s * -0.25;
        register(wing, 'body');
        bodyGroup.add(wing);
      }
      muzzlePoint.position.set(0, -0.1, 0.85);
      hpBarY = 1.25;
    } else if (enemy.kind === 'trooper') {
      barColor = 0xf97316;
      const armorMat = makeBodyMat(0x3a4352, 0.55, 0.45);
      const trimMat = makeBodyMat(0xd97706, 0.65, 0.32);
      const visorMat = makeGlowMat(0xff9f2e, 0xff5500, 1.5);

      const legs = new THREE.Mesh(this.boxGeo, armorMat);
      legs.scale.set(0.9, 1.05, 0.6);
      legs.position.y = 0.52;
      register(legs, 'body');
      bodyGroup.add(legs);

      const torso = new THREE.Mesh(this.boxGeo, armorMat);
      torso.scale.set(1.18, 0.95, 0.72);
      torso.position.y = 1.48;
      register(torso, 'body');
      bodyGroup.add(torso);

      const shoulders = new THREE.Mesh(this.boxGeo, trimMat);
      shoulders.scale.set(1.55, 0.28, 0.66);
      shoulders.position.y = 1.82;
      register(shoulders, 'body');
      bodyGroup.add(shoulders);

      const head = new THREE.Mesh(this.boxGeo, armorMat);
      head.scale.set(0.58, 0.54, 0.58);
      head.position.y = 2.26;
      register(head, 'head');
      bodyGroup.add(head);

      const visor = new THREE.Mesh(this.boxGeo, visorMat);
      visor.scale.set(0.46, 0.16, 0.14);
      visor.position.set(0, 2.28, 0.32);
      register(visor, 'head');
      bodyGroup.add(visor);

      muzzlePoint.position.set(0.62, 1.55, 0.75);
      hpBarY = 2.95;
    } else if (enemy.kind === 'brute') {
      // ELITE: Armored Juggernaut Brute
      barColor = 0xfbbf24;
      const hullMat = makeBodyMat(0x521622, 0.72, 0.3);
      const goldMat = makeBodyMat(0xd99b29, 0.85, 0.24);
      const glowMat = makeGlowMat(0xffd24d, 0xff6200, 1.9);

      const legs = new THREE.Mesh(this.boxGeo, hullMat);
      legs.scale.set(1.6, 1.25, 1.0);
      legs.position.y = 0.62;
      register(legs, 'body');
      bodyGroup.add(legs);

      const torso = new THREE.Mesh(this.boxGeo, hullMat);
      torso.scale.set(2.25, 1.55, 1.35);
      torso.position.y = 1.95;
      register(torso, 'body');
      bodyGroup.add(torso);

      const crest = new THREE.Mesh(this.boxGeo, goldMat);
      crest.scale.set(2.65, 0.38, 1.25);
      crest.position.y = 2.65;
      register(crest, 'body');
      bodyGroup.add(crest);

      const core = new THREE.Mesh(this.octGeo, glowMat);
      core.scale.set(0.75, 0.75, 0.5);
      core.position.set(0, 2.0, 0.82);
      register(core, 'head');
      bodyGroup.add(core);

      const head = new THREE.Mesh(this.boxGeo, goldMat);
      head.scale.set(0.85, 0.68, 0.8);
      head.position.y = 3.08;
      register(head, 'head');
      bodyGroup.add(head);

      muzzlePoint.position.set(1.25, 1.85, 1.05);
      hpBarY = 3.95;
    } else {
      // ELITE: Sniper Rail-Assassin
      barColor = 0xc084fc;
      const bodyMat = makeBodyMat(0x271d45, 0.74, 0.28);
      const trimMat = makeBodyMat(0xc4b5fd, 0.82, 0.25);
      const glowMat = makeGlowMat(0xe879f9, 0xa855f7, 2.0);

      const lower = new THREE.Mesh(this.cylGeo, bodyMat);
      lower.scale.set(0.75, 1.3, 0.75);
      lower.position.y = 0.65;
      register(lower, 'body');
      bodyGroup.add(lower);

      const torso = new THREE.Mesh(this.boxGeo, bodyMat);
      torso.scale.set(1.05, 1.25, 0.68);
      torso.position.y = 1.88;
      register(torso, 'body');
      bodyGroup.add(torso);

      const cloak = new THREE.Mesh(this.boxGeo, trimMat);
      cloak.scale.set(1.38, 0.24, 0.82);
      cloak.position.y = 2.42;
      register(cloak, 'body');
      bodyGroup.add(cloak);

      const head = new THREE.Mesh(this.octGeo, glowMat);
      head.scale.set(0.58, 0.68, 0.58);
      head.position.y = 2.9;
      register(head, 'head');
      bodyGroup.add(head);

      const rail = new THREE.Mesh(this.boxGeo, trimMat);
      rail.scale.set(0.18, 0.2, 2.1);
      rail.position.set(0.68, 1.92, 0.78);
      register(rail, 'body');
      bodyGroup.add(rail);

      muzzlePoint.position.set(0.68, 1.92, 1.9);
      hpBarY = 3.75;
    }

    bodyGroup.add(muzzlePoint);

    // Lightweight world-space HP bar
    const hpBarBg = new THREE.Mesh(this.barBgGeo, this.barBgMat);
    hpBarBg.position.set(0, hpBarY, 0);
    root.add(hpBarBg);

    const fillMat = this.trackMat(
      new THREE.MeshBasicMaterial({color: barColor, side: THREE.DoubleSide}),
    );
    const hpBarFill = new THREE.Mesh(this.barGeo, fillMat);
    hpBarFill.position.set(0, hpBarY, 0.015);
    root.add(hpBarFill);

    return {root, bodyGroup, hpBarFill, hpBarBg, hitMeshes, flashMats, muzzlePoint};
  }

  public dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geos = [];
    this.mats = [];
  }
}

export function getEnemyKindColor(kind: EnemyKind): number {
  switch (kind) {
    case 'drone':
      return 0x38bdf8;
    case 'trooper':
      return 0xf97316;
    case 'brute':
      return 0xfbbf24;
    case 'sniper':
      return 0xc084fc;
  }
}
