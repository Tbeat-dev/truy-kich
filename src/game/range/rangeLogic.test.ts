import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RANGE_BOUNDS,
  STATIC_OBSTACLES,
  applyTargetDamage,
  computeAccuracyPct,
  createInitialRangeStats,
  createInitialTargets,
  resetAllTargets,
  resolvePlayerMovement,
  updateTargets,
} from './rangeLogic';

test('player movement clamps cleanly inside firing range bounds', () => {
  const farLeft = resolvePlayerMovement(0, 0, -999, 0);
  assert.equal(farLeft.x, RANGE_BOUNDS.minX + RANGE_BOUNDS.playerRadius);

  const farBack = resolvePlayerMovement(0, 0, 0, 999);
  assert.equal(farBack.z, RANGE_BOUNDS.maxZ - RANGE_BOUNDS.playerRadius);

  const farForward = resolvePlayerMovement(2.5, -3, 0, -999);
  assert.equal(farForward.z, RANGE_BOUNDS.minZ + RANGE_BOUNDS.playerRadius);
});

test('player collides with concrete cover barrier instead of walking through', () => {
  const cover = STATIC_OBSTACLES.find((b) => b.id === 'cover_center_22m')!;
  const beforeZ = cover.maxZ + 0.6;
  const moved = resolvePlayerMovement(0, beforeZ, 0, -2.0);
  assert.ok(moved.z >= cover.maxZ + RANGE_BOUNDS.playerRadius - 0.001);
});

test('target damage, headshot scoring, knockdown, respawn, and accuracy work', () => {
  const targets = createInitialTargets();
  const stats = createInitialRangeStats();
  const t = targets[0];

  stats.shotsFired = 4;
  const hit1 = applyTargetDamage(t, 42, true, stats);
  assert.equal(hit1.eliminated, false);
  assert.equal(t.hp, t.maxHp - 42);
  assert.equal(stats.headshots, 1);

  const hit2 = applyTargetDamage(t, 80, false, stats);
  assert.equal(hit2.eliminated, true);
  assert.equal(t.isDown, true);
  assert.equal(stats.targetsEliminated, 1);
  assert.equal(computeAccuracyPct(stats), 50);

  // Respawn after timer
  updateTargets(targets, 2500, 3);
  assert.equal(t.isDown, false);
  assert.equal(t.hp, t.maxHp);

  // Moving target updates position
  const moving = targets.find((x) => x.moveAmplitude > 0)!;
  updateTargets(targets, 16, 1.5);
  assert.notEqual(moving.x, moving.baseX);

  resetAllTargets(targets);
  assert.equal(moving.x, moving.baseX);
});
