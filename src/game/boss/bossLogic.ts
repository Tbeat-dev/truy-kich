/**
 * Pure simulation logic for the Boss Battlefield mode:
 * - Boss HP, phases (1/2/3), stagger, telegraphed attacks (ground slam & plasma barrage)
 * - Damage calculation with weakpoints (head/core), critical hits, Skill E & buff multipliers
 * - Player HP/Shield, Energy/Rage, Breakdown Level (Lv 1..3), consumables & active skills
 */

export type BossHitZone = 'body' | 'head' | 'core';

export type BossPhase = 1 | 2 | 3;

export type BossAttackState =
  | 'strafe'
  | 'windup_slam'
  | 'slam_recover'
  | 'windup_barrage'
  | 'staggered'
  | 'defeated';

export interface BossEntityState {
  name: string;
  level: number;
  maxHp: number;
  hp: number;
  phase: BossPhase;
  x: number;
  z: number;
  yaw: number;
  attackState: BossAttackState;
  stateTimerSec: number;
  attackCooldownSec: number;
  hitFlashSec: number;
  staggerSec: number;
  barrageShotsRemaining: number;
  barrageShotTimerSec: number;
  slamTargetX: number;
  slamTargetZ: number;
  slamRadius: number;
  slamApplied: boolean;
  enraged: boolean;
  strafeDir: number;
  walkPhase: number;
}

export interface PlayerSurvivalState {
  maxHp: number;
  hp: number;
  maxShield: number;
  shield: number;
  energy: number; // 0..100 (Blue bar)
  rage: number; // 0..100 (Amber bar)
  breakdownLevel: 1 | 2 | 3; // 3 diamonds
  hurtFlashSec: number;
  empCooldownSec: number;
  // Consumables / buffs
  critBuffCharges: number;
  critBuffRemainingSec: number;
  critBuffCooldownSec: number;
  medkitCharges: number;
  medkitCooldownSec: number;
  shieldBoostCharges: number;
  shieldBoostRemainingSec: number;
  shieldBoostCooldownSec: number;
  isDead: boolean;
}

export interface BossCombatStats {
  totalDamage: number;
  critHits: number;
  totalHits: number;
  maxCritDamage: number;
  headCoreHits: number;
  comboCount: number;
  comboTimerSec: number;
  elapsedSec: number;
  bossesDefeated: number;
}

export interface BossDamageResult {
  amount: number;
  isCrit: boolean;
  isWeakpoint: boolean;
  zone: BossHitZone;
  bossDefeated: boolean;
  phaseChanged: BossPhase | null;
}

export type CritTier = 0 | 1 | 2; // 0 = normal (yellow), 1 = crit <=100% (red), 2 = super-crit >100% (purple)

export interface FloatingDamageItem {
  id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  amount: number;
  isCrit: boolean;
  critTier: CritTier;
  isWeakpoint: boolean;
  isOrb: boolean;
  ageSec: number;
  maxAgeSec: number;
  driftX: number;
}

export interface ProjectedDamageNumber {
  id: number;
  screenX: number; // 0..100 (%)
  screenY: number; // 0..100 (%)
  amount: number;
  isCrit: boolean;
  isWeakpoint: boolean;
  isOrb: boolean;
  alpha: number;
  scale: number;
}

export interface BossArenaObstacle {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export const BOSS_ARENA_RADIUS = 46.0;
export const BOSS_ARENA_INNER_COVER_RADIUS = 22.0;

export const BOSS_ARENA_OBSTACLES: BossArenaObstacle[] = [
  // Inner tactical ring (4 angled bunkers near center)
  {id: 'arena_cover_nw', minX: -16.5, maxX: -11.5, minZ: -15.5, maxZ: -13.0, height: 1.9},
  {id: 'arena_cover_ne', minX: 11.5, maxX: 16.5, minZ: -15.5, maxZ: -13.0, height: 1.9},
  {id: 'arena_cover_sw', minX: -16.5, maxX: -11.5, minZ: 11.5, maxZ: 14.0, height: 1.9},
  {id: 'arena_cover_se', minX: 11.5, maxX: 16.5, minZ: 11.5, maxZ: 14.0, height: 1.9},
  // Outer tactical ring (4 wide perimeter shelters for kiting elites & Boss barrages)
  {id: 'arena_cover_n', minX: -4.2, maxX: 4.2, minZ: -29.5, maxZ: -27.2, height: 2.1},
  {id: 'arena_cover_s', minX: -4.2, maxX: 4.2, minZ: 25.0, maxZ: 27.3, height: 2.0},
  {id: 'arena_cover_w', minX: -31.0, maxX: -28.6, minZ: -4.2, maxZ: 4.2, height: 2.1},
  {id: 'arena_cover_e', minX: 28.6, maxX: 31.0, minZ: -4.2, maxZ: 4.2, height: 2.1},
];

const BOSS_NAMES = [
  'Titan X-09 · Cơ Giáp Hủy Diệt',
  'Valkyrie MK-IV · Pháo Đài Thép',
  'Overlord Ω · Chúa Tể Lõi Điện',
  'Titan Prime · Bạo Chúa Hắc Ám',
  'Valkyrie Seraphim · Đôi Cánh Tử Thần',
  'Overlord Apex · Thần Điện Tối Thượng',
];

export function createBossState(level = 1): BossEntityState {
  const safeLv = Math.max(1, Math.round(level));
  const maxHp = Math.round(280000 * Math.pow(1.42, safeLv - 1));
  return {
    name: BOSS_NAMES[(safeLv - 1) % BOSS_NAMES.length],
    level: safeLv,
    maxHp,
    hp: maxHp,
    phase: 1,
    x: 0,
    z: -7.5,
    yaw: 0,
    attackState: 'strafe',
    stateTimerSec: 0,
    attackCooldownSec: 2.2,
    hitFlashSec: 0,
    staggerSec: 0,
    barrageShotsRemaining: 0,
    barrageShotTimerSec: 0,
    slamTargetX: 0,
    slamTargetZ: 12,
    slamRadius: 6.2,
    slamApplied: false,
    enraged: false,
    strafeDir: 1,
    walkPhase: 0,
  };
}

export function createPlayerSurvivalState(): PlayerSurvivalState {
  return {
    maxHp: 200000,
    hp: 200000,
    maxShield: 100000,
    shield: 100000,
    energy: 65,
    rage: 15,
    breakdownLevel: 1,
    hurtFlashSec: 0,
    empCooldownSec: 0,
    critBuffCharges: 3,
    critBuffRemainingSec: 0,
    critBuffCooldownSec: 0,
    medkitCharges: 3,
    medkitCooldownSec: 0,
    shieldBoostCharges: 2,
    shieldBoostRemainingSec: 0,
    shieldBoostCooldownSec: 0,
    isDead: false,
  };
}

export function createBossCombatStats(bossesDefeated = 0): BossCombatStats {
  return {
    totalDamage: 0,
    critHits: 0,
    totalHits: 0,
    maxCritDamage: 0,
    headCoreHits: 0,
    comboCount: 0,
    comboTimerSec: 0,
    elapsedSec: 0,
    bossesDefeated,
  };
}

export function computeBossHitDamage(params: {
  baseDamage: number;
  headshotMultiplier: number;
  zone: BossHitZone;
  skillActive: boolean;
  critBuffActive: boolean;
  breakdownLevel: 1 | 2 | 3;
  bossStaggered: boolean;
  isOrb?: boolean;
  rng?: number; // optional deterministic [0..1) for tests
  damageMult?: number;
  critChanceAdd?: number;
  critDamageAdd?: number;
  weakpointMultAdd?: number;
  orbDamageMult?: number;
  breakdown3BonusMult?: number;
}): {amount: number; isCrit: boolean; critTier: CritTier; isWeakpoint: boolean} {
  const {
    baseDamage,
    headshotMultiplier,
    zone,
    skillActive,
    critBuffActive,
    breakdownLevel,
    bossStaggered,
    isOrb = false,
    rng = Math.random(),
    damageMult = 1,
    critChanceAdd = 0,
    critDamageAdd = 0,
    weakpointMultAdd = 0,
    orbDamageMult = 1,
    breakdown3BonusMult = 1,
  } = params;

  const isWeakpoint = zone === 'head' || zone === 'core';
  const BOSS_DAMAGE_SCALE = 18;
  let dmg = (isOrb ? 8200 * orbDamageMult : baseDamage * BOSS_DAMAGE_SCALE) * damageMult;

  if (skillActive) {
    dmg *= isOrb ? 1.25 : 1.22;
  }
  if (critBuffActive) {
    dmg *= 1.35;
  }
  // Breakdown level bonus (Lv 1: +0%, Lv 2: +15%, Lv 3: +32% * card bonus)
  dmg *=
    breakdownLevel === 3 ? 1.32 * breakdown3BonusMult : breakdownLevel === 2 ? 1.15 : 1;

  if (isWeakpoint) {
    const wpBase = zone === 'core' ? Math.max(1.55, headshotMultiplier * 1.05) : headshotMultiplier;
    dmg *= wpBase + weakpointMultAdd;
  }
  if (bossStaggered) {
    dmg *= 1.35;
  }

  let rawCritChance = 0.24 + critChanceAdd;
  if (isWeakpoint) rawCritChance += 0.16;
  if (skillActive) rawCritChance += 0.12;
  if (critBuffActive) rawCritChance += 0.3;
  if (breakdownLevel === 2) rawCritChance += 0.08;
  if (breakdownLevel === 3) rawCritChance += 0.16;
  if (bossStaggered) rawCritChance += 0.15;

  let isCrit = false;
  let critTier: CritTier = 0;
  if (rawCritChance >= 1.0) {
    // 100%+ crit chance guarantees Crit, excess rolls for Over-Crit (Purple)
    isCrit = true;
    const superChance = Math.min(1.0, rawCritChance - 1.0);
    critTier = rng < superChance ? 2 : 1;
  } else {
    isCrit = rng < rawCritChance;
    critTier = isCrit ? 1 : 0;
  }

  if (isCrit) {
    const critMult =
      2.05 + critDamageAdd + (breakdownLevel - 1) * 0.18 + (zone === 'core' ? 0.15 : 0);
    dmg *= critTier === 2 ? critMult * 1.48 : critMult;
  }

  // Natural tiny variance (±4%)
  const variance = 0.96 + ((rng * 7.919) % 1) * 0.08;
  const finalAmount = Math.max(1, Math.round(dmg * variance));
  return {amount: finalAmount, isCrit, critTier, isWeakpoint};
}

export function applyDamageToBoss(
  boss: BossEntityState,
  player: PlayerSurvivalState,
  stats: BossCombatStats,
  amount: number,
  isCrit: boolean,
  isWeakpoint: boolean,
  zone: BossHitZone,
): BossDamageResult {
  if (boss.attackState === 'defeated') {
    return {
      amount: 0,
      isCrit,
      isWeakpoint,
      zone,
      bossDefeated: false,
      phaseChanged: null,
    };
  }

  const prevPhase = boss.phase;
  boss.hp = Math.max(0, boss.hp - amount);
  boss.hitFlashSec = 0.095;

  stats.totalDamage += amount;
  stats.totalHits += 1;
  if (isCrit) {
    stats.critHits += 1;
    if (amount > stats.maxCritDamage) stats.maxCritDamage = amount;
  }
  if (isWeakpoint) {
    stats.headCoreHits += 1;
  }
  stats.comboCount += 1;
  stats.comboTimerSec = 3.2;

  // Fill energy & rage
  player.energy = Math.min(100, player.energy + (isWeakpoint ? 1.8 : 0.9));
  player.rage = Math.min(100, player.rage + (isCrit ? 2.4 : 1.05));
  if (player.rage >= 85) player.breakdownLevel = 3;
  else if (player.rage >= 45) player.breakdownLevel = 2;
  else player.breakdownLevel = 1;

  // Phase check
  const ratio = boss.hp / Math.max(1, boss.maxHp);
  let phaseChanged: BossPhase | null = null;
  if (boss.hp <= 0) {
    boss.attackState = 'defeated';
    boss.staggerSec = 0;
    boss.barrageShotsRemaining = 0;
    stats.bossesDefeated += 1;
    return {
      amount,
      isCrit,
      isWeakpoint,
      zone,
      bossDefeated: true,
      phaseChanged: null,
    };
  } else if (ratio <= 0.3 && boss.phase < 3) {
    boss.phase = 3;
    boss.enraged = true;
    phaseChanged = 3;
  } else if (ratio <= 0.6 && boss.phase < 2) {
    boss.phase = 2;
    boss.enraged = true;
    phaseChanged = 2;
  }

  return {
    amount,
    isCrit,
    isWeakpoint,
    zone,
    bossDefeated: false,
    phaseChanged,
  };
}

export function triggerBossStagger(boss: BossEntityState, durationSec = 2.6): boolean {
  if (boss.attackState === 'defeated') return false;
  boss.attackState = 'staggered';
  boss.staggerSec = durationSec;
  boss.stateTimerSec = 0;
  boss.barrageShotsRemaining = 0;
  return true;
}

export function applyDamageToPlayer(
  player: PlayerSurvivalState,
  rawDamage: number,
  damageTakenMult = 1,
): number {
  if (player.isDead) return 0;
  const mitigated =
    (player.shieldBoostRemainingSec > 0 ? rawDamage * 0.45 : rawDamage) * damageTakenMult;
  const total = Math.max(1, Math.round(mitigated));

  let remaining = total;
  if (player.shield > 0) {
    const absorbed = Math.min(player.shield, Math.round(total * 0.78));
    player.shield = Math.max(0, player.shield - absorbed);
    remaining = Math.max(0, total - absorbed);
  }
  player.hp = Math.max(0, player.hp - remaining);
  player.hurtFlashSec = 0.28;
  if (player.hp <= 0) {
    player.isDead = true;
  }
  return total;
}

export function activateCritBuff(player: PlayerSurvivalState): boolean {
  if (player.isDead || player.critBuffCharges <= 0 || player.critBuffCooldownSec > 0) {
    return false;
  }
  player.critBuffCharges -= 1;
  player.critBuffRemainingSec = 8.0;
  player.critBuffCooldownSec = 12.0;
  return true;
}

export function activateMedkit(player: PlayerSurvivalState): boolean {
  if (player.isDead || player.medkitCharges <= 0 || player.medkitCooldownSec > 0) {
    return false;
  }
  if (player.hp >= player.maxHp && player.shield >= player.maxShield) {
    return false;
  }
  player.medkitCharges -= 1;
  player.medkitCooldownSec = 10.0;
  player.hp = Math.min(player.maxHp, player.hp + 85000);
  player.shield = Math.min(player.maxShield, player.shield + 45000);
  return true;
}

export function activateShieldBoost(player: PlayerSurvivalState): boolean {
  if (
    player.isDead ||
    player.shieldBoostCharges <= 0 ||
    player.shieldBoostCooldownSec > 0
  ) {
    return false;
  }
  player.shieldBoostCharges -= 1;
  player.shield = player.maxShield;
  player.shieldBoostRemainingSec = 6.0;
  player.shieldBoostCooldownSec = 14.0;
  return true;
}

export function activateEmpPulse(
  player: PlayerSurvivalState,
  boss: BossEntityState | null,
  empCooldownMult = 1,
): boolean {
  if (player.isDead) return false;
  if (boss && boss.attackState === 'defeated') return false;
  if (player.empCooldownSec > 0 || player.energy < 40) return false;
  player.energy = Math.max(0, player.energy - 40);
  player.empCooldownSec = Math.max(2.0, 7.0 * empCooldownMult);
  return true;
}

export function updatePlayerSurvival(
  player: PlayerSurvivalState,
  stats: BossCombatStats,
  dt: number,
  bossActive: boolean,
): void {
  const step = Math.max(0, dt);
  player.hurtFlashSec = Math.max(0, player.hurtFlashSec - step);
  player.empCooldownSec = Math.max(0, player.empCooldownSec - step);
  player.critBuffRemainingSec = Math.max(0, player.critBuffRemainingSec - step);
  player.critBuffCooldownSec = Math.max(0, player.critBuffCooldownSec - step);
  player.medkitCooldownSec = Math.max(0, player.medkitCooldownSec - step);
  player.shieldBoostRemainingSec = Math.max(0, player.shieldBoostRemainingSec - step);
  player.shieldBoostCooldownSec = Math.max(0, player.shieldBoostCooldownSec - step);

  if (bossActive && !player.isDead) {
    stats.elapsedSec += step;
    player.energy = Math.min(100, player.energy + step * 3.8);
    // Gentle shield regen out of hurt flash
    if (player.hurtFlashSec <= 0 && player.shield < player.maxShield) {
      player.shield = Math.min(player.maxShield, player.shield + step * 2200);
    }
  }

  if (stats.comboTimerSec > 0) {
    stats.comboTimerSec = Math.max(0, stats.comboTimerSec - step);
    if (stats.comboTimerSec === 0) {
      stats.comboCount = 0;
    }
  }
}

export function resolveArenaPlayerMovement(
  x: number,
  z: number,
  dx: number,
  dz: number,
  boss: BossEntityState | null,
  radius = 0.55,
): {x: number; z: number} {
  let nextX = x + dx;
  let nextZ = z + dz;

  // Keep player inside circular arena boundary
  const maxR = BOSS_ARENA_RADIUS - radius - 0.8;
  const distFromCenter = Math.hypot(nextX, nextZ);
  if (distFromCenter > maxR && distFromCenter > 1e-6) {
    const scale = maxR / distFromCenter;
    nextX *= scale;
    nextZ *= scale;
  }

  // Push out of tactical cover AABBs
  for (const box of BOSS_ARENA_OBSTACLES) {
    const closestX = Math.max(box.minX, Math.min(nextX, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(nextZ, box.maxZ));
    const ox = nextX - closestX;
    const oz = nextZ - closestZ;
    const dSq = ox * ox + oz * oz;
    if (dSq < radius * radius) {
      if (dSq > 1e-8) {
        const d = Math.sqrt(dSq);
        const push = radius - d;
        nextX += (ox / d) * push;
        nextZ += (oz / d) * push;
      } else {
        const pL = Math.abs(nextX - box.minX);
        const pR = Math.abs(box.maxX - nextX);
        const pMinZ = Math.abs(nextZ - box.minZ);
        const pMaxZ = Math.abs(box.maxZ - nextZ);
        const m = Math.min(pL, pR, pMinZ, pMaxZ);
        if (m === pL) nextX = box.minX - radius;
        else if (m === pR) nextX = box.maxX + radius;
        else if (m === pMinZ) nextZ = box.minZ - radius;
        else nextZ = box.maxZ + radius;
      }
    }
  }

  // Keep outside Boss body cylinder so player cannot clip inside Boss
  if (boss && boss.attackState !== 'defeated') {
    const bossRadius = 3.0;
    const bx = nextX - boss.x;
    const bz = nextZ - boss.z;
    const bDist = Math.hypot(bx, bz);
    const minDist = bossRadius + radius;
    if (bDist < minDist && bDist > 1e-6) {
      const push = minDist - bDist;
      nextX += (bx / bDist) * push;
      nextZ += (bz / bDist) * push;
    }
  }

  return {x: nextX, z: nextZ};
}

export interface BossStepOutput {
  fireBarrageOrb: boolean;
  slamDetonated: boolean;
  slamHitPlayer: boolean;
  slamDamage: number;
  warnStarted: boolean;
}

export function stepBossAi(
  boss: BossEntityState,
  playerX: number,
  playerZ: number,
  playerGrounded: boolean,
  dt: number,
): BossStepOutput {
  const out: BossStepOutput = {
    fireBarrageOrb: false,
    slamDetonated: false,
    slamHitPlayer: false,
    slamDamage: 0,
    warnStarted: false,
  };
  const step = Math.max(0, dt);
  boss.hitFlashSec = Math.max(0, boss.hitFlashSec - step);

  if (boss.attackState === 'defeated') return out;

  // Always rotate smoothly to face player
  const toPlayerX = playerX - boss.x;
  const toPlayerZ = playerZ - boss.z;
  const targetYaw = Math.atan2(toPlayerX, toPlayerZ);
  let diff = targetYaw - boss.yaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  boss.yaw += diff * Math.min(1, step * 3.4);

  const speedScale = boss.phase === 3 ? 1.55 : boss.phase === 2 ? 1.25 : 1.0;

  if (boss.attackState === 'staggered') {
    boss.staggerSec = Math.max(0, boss.staggerSec - step);
    if (boss.staggerSec <= 0) {
      boss.attackState = 'strafe';
      boss.stateTimerSec = 0;
      boss.attackCooldownSec = 1.6 / speedScale;
    }
    return out;
  }

  boss.stateTimerSec += step;

  if (boss.attackState === 'strafe') {
    boss.walkPhase += step * 4.2 * speedScale;
    // Gently patrol around the central reactor zone
    const desiredDist = Math.hypot(toPlayerX, toPlayerZ);
    const tangentX = -Math.sin(boss.yaw) * boss.strafeDir;
    const tangentZ = -Math.cos(boss.yaw) * boss.strafeDir;
    const strafeSpeed = 2.5 * speedScale;
    boss.x += tangentX * strafeSpeed * step;
    boss.z += tangentZ * strafeSpeed * step;

    // Gentle pull toward ideal combat radius from center
    const centerDist = Math.hypot(boss.x, boss.z);
    if (centerDist > 9.5) {
      boss.x *= 9.5 / centerDist;
      boss.z *= 9.5 / centerDist;
      boss.strafeDir *= -1;
    }
    // Keep slight distance from player
    if (desiredDist < 8.0 && desiredDist > 1e-3) {
      boss.x -= (toPlayerX / desiredDist) * 1.8 * step;
      boss.z -= (toPlayerZ / desiredDist) * 1.8 * step;
    }

    boss.attackCooldownSec = Math.max(0, boss.attackCooldownSec - step);
    if (boss.attackCooldownSec <= 0) {
      // Alternate between telegraphed ground slam and plasma barrage
      const chooseSlam = Math.random() < (desiredDist < 15 ? 0.58 : 0.35);
      if (chooseSlam) {
        boss.attackState = 'windup_slam';
        boss.stateTimerSec = 0;
        boss.slamTargetX = playerX;
        boss.slamTargetZ = playerZ;
        boss.slamRadius = boss.phase === 3 ? 7.6 : 6.4;
        boss.slamApplied = false;
        out.warnStarted = true;
      } else {
        boss.attackState = 'windup_barrage';
        boss.stateTimerSec = 0;
        boss.barrageShotsRemaining = boss.phase === 3 ? 5 : boss.phase === 2 ? 4 : 3;
        boss.barrageShotTimerSec = 0.65;
        out.warnStarted = true;
      }
    }
  } else if (boss.attackState === 'windup_slam') {
    const windupDur = boss.phase === 3 ? 1.1 : 1.35;
    if (boss.stateTimerSec >= windupDur && !boss.slamApplied) {
      boss.slamApplied = true;
      out.slamDetonated = true;
      const dToSlam = Math.hypot(playerX - boss.slamTargetX, playerZ - boss.slamTargetZ);
      // Jumping right at impact lets skilled players dodge!
      if (dToSlam <= boss.slamRadius && playerGrounded) {
        out.slamHitPlayer = true;
        out.slamDamage = 26000 + (boss.phase - 1) * 9500 + (boss.level - 1) * 5000;
      }
      boss.attackState = 'slam_recover';
      boss.stateTimerSec = 0;
    }
  } else if (boss.attackState === 'slam_recover') {
    if (boss.stateTimerSec >= 0.85) {
      boss.attackState = 'strafe';
      boss.stateTimerSec = 0;
      boss.attackCooldownSec = 2.8 / speedScale;
      boss.strafeDir *= -1;
    }
  } else if (boss.attackState === 'windup_barrage') {
    boss.barrageShotTimerSec -= step;
    if (boss.barrageShotsRemaining > 0 && boss.barrageShotTimerSec <= 0) {
      out.fireBarrageOrb = true;
      boss.barrageShotsRemaining -= 1;
      boss.barrageShotTimerSec = boss.phase === 3 ? 0.34 : 0.44;
    }
    if (boss.barrageShotsRemaining <= 0 && boss.stateTimerSec >= 1.5) {
      boss.attackState = 'strafe';
      boss.stateTimerSec = 0;
      boss.attackCooldownSec = 2.9 / speedScale;
    }
  }

  return out;
}

export function formatCompactNumber(val: number): string {
  return Math.round(val).toLocaleString('en-US');
}

/**
 * Formats floating combat damage like Truy Kich:
 * - < 10,000: exact integer (e.g. 4,820)
 * - 10,000 .. 9,999,999: divided by 10K with '*10K' unit (e.g. 10,000 -> 1*10K, 25,600 -> 2.6*10K)
 * - >= 10,000,000: divided by 100M with '*100M' unit (e.g. 100,000,000 -> 1*100M, 610,000,000 -> 6.1*100M)
 */
export function formatFloatingDamageParts(amount: number): {
  main: string;
  unit: string;
} {
  const safe = Math.max(0, Math.round(amount));
  if (safe >= 10_000_000) {
    const scaled = safe / 100_000_000;
    const raw = scaled >= 1 ? scaled.toFixed(1) : scaled.toFixed(2);
    const trimmed = raw.replace(/\.0$/, '').replace(/(\.\d)0$/, '$1');
    return {main: trimmed, unit: '*100M'};
  }
  if (safe >= 10_000) {
    const scaled = safe / 10_000;
    const raw = scaled >= 100 ? Math.round(scaled).toString() : scaled.toFixed(1);
    const trimmed = raw.replace(/\.0$/, '');
    return {main: trimmed, unit: '*10K'};
  }
  return {main: safe.toLocaleString('en-US'), unit: ''};
}
