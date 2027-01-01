export interface Aabb2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface RangeTargetState {
  id: string;
  label: string;
  distanceM: number;
  x: number;
  z: number;
  baseX: number;
  baseZ: number;
  maxHp: number;
  hp: number;
  isDown: boolean;
  respawnTimerMs: number;
  hitFlashTimerMs: number;
  moveAmplitude: number;
  moveSpeed: number;
  phase: number;
  killCount: number;
}

export interface RangeStats {
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  targetsEliminated: number;
  totalDamage: number;
  score: number;
}

export const RANGE_BOUNDS = {
  minX: -12.2,
  maxX: 12.2,
  minZ: -52.0,
  maxZ: 5.5,
  playerRadius: 0.48,
  eyeHeight: 1.66,
  crouchEyeHeight: 1.18,
} as const;

export const STATIC_OBSTACLES: Aabb2D[] = [
  // Bàn bắn thấp trước mặt (có thể đứng sau ngắm)
  {id: 'bench_left', minX: -7.5, maxX: -2.2, minZ: -1.4, maxZ: -0.5, height: 0.95},
  {id: 'bench_right', minX: 2.2, maxX: 7.5, minZ: -1.4, maxZ: -0.5, height: 0.95},
  // Vật chắn bê tông giữa sân
  {id: 'cover_left_10m', minX: -6.8, maxX: -3.8, minZ: -10.8, maxZ: -9.8, height: 1.3},
  {id: 'cover_right_12m', minX: 3.6, maxX: 6.8, minZ: -12.9, maxZ: -11.9, height: 1.3},
  {id: 'pillar_mid_left', minX: -9.2, maxX: -7.6, minZ: -21.5, maxZ: -19.9, height: 4.8},
  {id: 'pillar_mid_right', minX: 7.6, maxX: 9.2, minZ: -21.5, maxZ: -19.9, height: 4.8},
  {id: 'cover_center_22m', minX: -1.8, maxX: 1.8, minZ: -22.8, maxZ: -21.8, height: 1.15},
  {id: 'cover_left_32m', minX: -8.0, maxX: -4.8, minZ: -32.6, maxZ: -31.6, height: 1.45},
  {id: 'cover_right_32m', minX: 4.8, maxX: 8.0, minZ: -32.6, maxZ: -31.6, height: 1.45},
];

export function createInitialTargets(): RangeTargetState[] {
  return [
    {
      id: 't_10_center',
      label: 'T1 · 10m',
      distanceM: 10,
      x: 0,
      z: -10,
      baseX: 0,
      baseZ: -10,
      maxHp: 100,
      hp: 100,
      isDown: false,
      respawnTimerMs: 0,
      hitFlashTimerMs: 0,
      moveAmplitude: 0,
      moveSpeed: 0,
      phase: 0,
      killCount: 0,
    },
    {
      id: 't_15_left',
      label: 'T2 · 15m',
      distanceM: 15,
      x: -5.2,
      z: -15,
      baseX: -5.2,
      baseZ: -15,
      maxHp: 100,
      hp: 100,
      isDown: false,
      respawnTimerMs: 0,
      hitFlashTimerMs: 0,
      moveAmplitude: 1.8,
      moveSpeed: 1.05,
      phase: 0.4,
      killCount: 0,
    },
    {
      id: 't_18_right',
      label: 'T3 · 18m',
      distanceM: 18,
      x: 5.4,
      z: -18,
      baseX: 5.4,
      baseZ: -18,
      maxHp: 100,
      hp: 100,
      isDown: false,
      respawnTimerMs: 0,
      hitFlashTimerMs: 0,
      moveAmplitude: 0,
      moveSpeed: 0,
      phase: 0,
      killCount: 0,
    },
    {
      id: 't_26_center',
      label: 'T4 · 26m',
      distanceM: 26,
      x: 0,
      z: -26,
      baseX: 0,
      baseZ: -26,
      maxHp: 120,
      hp: 120,
      isDown: false,
      respawnTimerMs: 0,
      hitFlashTimerMs: 0,
      moveAmplitude: 3.4,
      moveSpeed: 0.82,
      phase: 1.2,
      killCount: 0,
    },
    {
      id: 't_34_left',
      label: 'T5 · 34m',
      distanceM: 34,
      x: -6.2,
      z: -34,
      baseX: -6.2,
      baseZ: -34,
      maxHp: 120,
      hp: 120,
      isDown: false,
      respawnTimerMs: 0,
      hitFlashTimerMs: 0,
      moveAmplitude: 0,
      moveSpeed: 0,
      phase: 0,
      killCount: 0,
    },
    {
      id: 't_38_right',
      label: 'T6 · 38m',
      distanceM: 38,
      x: 6.2,
      z: -38,
      baseX: 6.2,
      baseZ: -38,
      maxHp: 150,
      hp: 150,
      isDown: false,
      respawnTimerMs: 0,
      hitFlashTimerMs: 0,
      moveAmplitude: 2.2,
      moveSpeed: 0.65,
      phase: 2.5,
      killCount: 0,
    },
    {
      id: 't_45_far',
      label: 'T7 · 45m',
      distanceM: 45,
      x: 0,
      z: -45,
      baseX: 0,
      baseZ: -45,
      maxHp: 150,
      hp: 150,
      isDown: false,
      respawnTimerMs: 0,
      hitFlashTimerMs: 0,
      moveAmplitude: 0,
      moveSpeed: 0,
      phase: 0,
      killCount: 0,
    },
  ];
}

export function createInitialRangeStats(): RangeStats {
  return {
    shotsFired: 0,
    shotsHit: 0,
    headshots: 0,
    targetsEliminated: 0,
    totalDamage: 0,
    score: 0,
  };
}

export function resolvePlayerMovement(
  x: number,
  z: number,
  dx: number,
  dz: number,
  obstacles: Aabb2D[] = STATIC_OBSTACLES,
  radius: number = RANGE_BOUNDS.playerRadius,
): {x: number; z: number} {
  const totalDist = Math.hypot(dx, dz);
  const maxStep = Math.max(0.08, radius * 0.45);
  const steps = Math.max(1, Math.ceil(totalDist / maxStep));
  const stepX = dx / steps;
  const stepZ = dz / steps;

  let nextX = x;
  let nextZ = z;

  for (let s = 0; s < steps; s++) {
    nextX = Math.max(RANGE_BOUNDS.minX + radius, Math.min(RANGE_BOUNDS.maxX - radius, nextX + stepX));
    nextZ = Math.max(RANGE_BOUNDS.minZ + radius, Math.min(RANGE_BOUNDS.maxZ - radius, nextZ + stepZ));

    for (const box of obstacles) {
      const closestX = Math.max(box.minX, Math.min(nextX, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(nextZ, box.maxZ));
      const distX = nextX - closestX;
      const distZ = nextZ - closestZ;
      const distSq = distX * distX + distZ * distZ;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          nextX += (distX / dist) * push;
          nextZ += (distZ / dist) * push;
        } else {
          // Bên trong box -> đẩy ra cạnh gần nhất
          const penLeft = Math.abs(nextX - box.minX);
          const penRight = Math.abs(box.maxX - nextX);
          const penMinZ = Math.abs(nextZ - box.minZ);
          const penMaxZ = Math.abs(box.maxZ - nextZ);
          const minPen = Math.min(penLeft, penRight, penMinZ, penMaxZ);
          if (minPen === penLeft) nextX = box.minX - radius;
          else if (minPen === penRight) nextX = box.maxX + radius;
          else if (minPen === penMinZ) nextZ = box.minZ - radius;
          else nextZ = box.maxZ + radius;
        }
      }
    }

    nextX = Math.max(RANGE_BOUNDS.minX + radius, Math.min(RANGE_BOUNDS.maxX - radius, nextX));
    nextZ = Math.max(RANGE_BOUNDS.minZ + radius, Math.min(RANGE_BOUNDS.maxZ - radius, nextZ));
  }

  return {x: nextX, z: nextZ};
}

export function applyTargetDamage(
  target: RangeTargetState,
  damage: number,
  isHeadshot: boolean,
  stats: RangeStats,
): {eliminated: boolean; dealt: number} {
  if (target.isDown) return {eliminated: false, dealt: 0};

  const dealt = Math.max(1, Math.round(damage));
  target.hp = Math.max(0, target.hp - dealt);
  target.hitFlashTimerMs = 110;

  stats.shotsHit += 1;
  if (isHeadshot) stats.headshots += 1;
  stats.totalDamage += dealt;
  stats.score += isHeadshot ? 35 : 15;

  if (target.hp <= 0) {
    target.isDown = true;
    target.respawnTimerMs = 2400;
    target.killCount += 1;
    stats.targetsEliminated += 1;
    stats.score += isHeadshot ? 120 : 80;
    return {eliminated: true, dealt};
  }

  return {eliminated: false, dealt};
}

export function updateTargets(
  targets: RangeTargetState[],
  dtMs: number,
  elapsedSec: number,
): void {
  const step = Math.max(0, dtMs);
  for (const t of targets) {
    if (t.hitFlashTimerMs > 0) {
      t.hitFlashTimerMs = Math.max(0, t.hitFlashTimerMs - step);
    }

    if (t.moveAmplitude > 0 && !t.isDown) {
      t.x = t.baseX + Math.sin(elapsedSec * t.moveSpeed + t.phase) * t.moveAmplitude;
    }

    if (t.isDown) {
      t.respawnTimerMs = Math.max(0, t.respawnTimerMs - step);
      if (t.respawnTimerMs <= 0) {
        t.isDown = false;
        t.hp = t.maxHp;
      }
    }
  }
}

export function resetAllTargets(targets: RangeTargetState[]): void {
  for (const t of targets) {
    t.isDown = false;
    t.hp = t.maxHp;
    t.respawnTimerMs = 0;
    t.hitFlashTimerMs = 0;
    t.x = t.baseX;
    t.z = t.baseZ;
  }
}

export function computeAccuracyPct(stats: RangeStats): number {
  if (stats.shotsFired <= 0) return 0;
  return Math.round((stats.shotsHit / stats.shotsFired) * 100);
}
