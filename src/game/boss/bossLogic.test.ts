import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateCritBuff,
  activateEmpPulse,
  activateMedkit,
  activateShieldBoost,
  applyDamageToBoss,
  applyDamageToPlayer,
  computeBossHitDamage,
  createBossCombatStats,
  createBossState,
  createPlayerSurvivalState,
  formatFloatingDamageParts,
  resolveArenaPlayerMovement,
  triggerBossStagger,
} from './bossLogic';

test('computeBossHitDamage applies weakpoint and critical multipliers accurately', () => {
  const normalBody = computeBossHitDamage({
    baseDamage: 24,
    headshotMultiplier: 1.75,
    zone: 'body',
    skillActive: false,
    critBuffActive: false,
    breakdownLevel: 1,
    bossStaggered: false,
    rng: 0.99, // never crit
  });
  const critCore = computeBossHitDamage({
    baseDamage: 24,
    headshotMultiplier: 1.75,
    zone: 'core',
    skillActive: true,
    critBuffActive: true,
    breakdownLevel: 3,
    bossStaggered: true,
    rng: 0.01, // guaranteed crit
  });

  assert.equal(normalBody.isCrit, false);
  assert.equal(normalBody.isWeakpoint, false);
  assert.equal(critCore.isCrit, true);
  assert.equal(critCore.isWeakpoint, true);
  assert.ok(critCore.amount > normalBody.amount * 5);
});

test('applyDamageToBoss advances phases 1 -> 2 -> 3 and handles defeat', () => {
  const boss = createBossState(1);
  const player = createPlayerSurvivalState();
  const stats = createBossCombatStats();

  // Drop to ~55% -> Phase 2
  const r1 = applyDamageToBoss(
    boss,
    player,
    stats,
    Math.round(boss.maxHp * 0.45),
    true,
    true,
    'core',
  );
  assert.equal(r1.phaseChanged, 2);
  assert.equal(boss.phase, 2);
  assert.equal(boss.enraged, true);
  assert.equal(stats.critHits, 1);

  // Drop to ~20% -> Phase 3
  const r2 = applyDamageToBoss(
    boss,
    player,
    stats,
    Math.round(boss.maxHp * 0.35),
    false,
    false,
    'body',
  );
  assert.equal(r2.phaseChanged, 3);
  assert.equal(boss.phase, 3);

  // Finish Boss
  const r3 = applyDamageToBoss(boss, player, stats, boss.hp, true, true, 'head');
  assert.equal(r3.bossDefeated, true);
  assert.equal(boss.attackState, 'defeated');
  assert.equal(stats.bossesDefeated, 1);
});

test('shield absorbs damage first and consumables + EMP work cleanly', () => {
  const boss = createBossState(1);
  const player = createPlayerSurvivalState();

  applyDamageToPlayer(player, 60000);
  assert.ok(player.shield < player.maxShield);
  assert.ok(player.hp < player.maxHp);

  assert.equal(activateMedkit(player), true);
  assert.equal(player.medkitCharges, 2);
  assert.ok(player.hp > 180000);

  assert.equal(activateShieldBoost(player), true);
  assert.equal(player.shield, player.maxShield);

  assert.equal(activateCritBuff(player), true);
  assert.ok(player.critBuffRemainingSec > 0);

  player.energy = 60;
  assert.equal(activateEmpPulse(player, boss), true);
  assert.equal(player.energy, 20);
  assert.equal(triggerBossStagger(boss, 2.5), true);
  assert.equal(boss.attackState, 'staggered');
});

test('resolveArenaPlayerMovement keeps player inside expanded arena and out of Boss cylinder', () => {
  const boss = createBossState(1);
  const clamped = resolveArenaPlayerMovement(0, 44, 0, 12, boss);
  assert.ok(Math.hypot(clamped.x, clamped.z) < 46.0);

  const pushed = resolveArenaPlayerMovement(boss.x, boss.z + 1.5, 0, 0, boss);
  assert.ok(Math.hypot(pushed.x - boss.x, pushed.z - boss.z) >= 3.5);
});

test('formatFloatingDamageParts formats *10K and *100M units accurately', () => {
  assert.deepEqual(formatFloatingDamageParts(8420), {main: '8,420', unit: ''});
  assert.deepEqual(formatFloatingDamageParts(10000), {main: '1', unit: '*10K'});
  assert.deepEqual(formatFloatingDamageParts(25600), {main: '2.6', unit: '*10K'});
  assert.deepEqual(formatFloatingDamageParts(10000000), {main: '0.1', unit: '*100M'});
  assert.deepEqual(formatFloatingDamageParts(100000000), {main: '1', unit: '*100M'});
  assert.deepEqual(formatFloatingDamageParts(610000000), {main: '6.1', unit: '*100M'});
});

test('computeBossHitDamage supports critTier 0 (normal), 1 (crit), and 2 (over-crit >100%)', () => {
  const normal = computeBossHitDamage({
    baseDamage: 24,
    headshotMultiplier: 1.75,
    zone: 'body',
    skillActive: false,
    critBuffActive: false,
    breakdownLevel: 1,
    bossStaggered: false,
    rng: 0.99,
  });
  const crit = computeBossHitDamage({
    baseDamage: 24,
    headshotMultiplier: 1.75,
    zone: 'body',
    skillActive: false,
    critBuffActive: false,
    breakdownLevel: 1,
    bossStaggered: false,
    critChanceAdd: 0.8, // 104% total -> 4% super-crit; rng 0.5 stays tier 1
    rng: 0.5,
  });
  const superCrit = computeBossHitDamage({
    baseDamage: 24,
    headshotMultiplier: 1.75,
    zone: 'body',
    skillActive: false,
    critBuffActive: false,
    breakdownLevel: 1,
    bossStaggered: false,
    critChanceAdd: 1.0, // 124% total -> 24% super-crit; rng 0.1 triggers tier 2
    rng: 0.1,
  });

  assert.equal(normal.isCrit, false);
  assert.equal(normal.critTier, 0);
  assert.equal(crit.isCrit, true);
  assert.equal(crit.critTier, 1);
  assert.equal(superCrit.isCrit, true);
  assert.equal(superCrit.critTier, 2);
  assert.ok(superCrit.amount > crit.amount);
});
