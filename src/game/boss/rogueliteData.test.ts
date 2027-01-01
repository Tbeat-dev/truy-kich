import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOTAL_STAGES,
  UPGRADE_CARDS,
  buildStageEnemyQueue,
  createDefaultModifiers,
  createEnemyEntity,
  getStageConfig,
  rollCardDraft,
  stepEnemyAi,
} from './rogueliteData';

test('30 Roguelite stages escalate cleanly with Bosses at 5/10/15/20/25/30', () => {
  assert.equal(TOTAL_STAGES, 30);
  const bossStages: number[] = [];
  for (let s = 1; s <= TOTAL_STAGES; s++) {
    const cfg = getStageConfig(s);
    assert.equal(cfg.stage, s);
    if (cfg.isBossStage) bossStages.push(s);
    const queue = buildStageEnemyQueue(cfg);
    assert.equal(queue.length, cfg.normalCount + cfg.eliteCount);
  }
  assert.deepEqual(bossStages, [5, 10, 15, 20, 25, 30]);
  assert.ok(getStageConfig(29).enemyHpScale > getStageConfig(1).enemyHpScale);
  assert.ok(getStageConfig(9).eliteCount >= 1);
  assert.ok(getStageConfig(25).eliteCount >= 1);
});

test('all upgrade cards have unique ids and mutate modifiers accurately', () => {
  const ids = new Set(UPGRADE_CARDS.map((c) => c.id));
  assert.equal(ids.size, UPGRADE_CARDS.length);
  assert.ok(UPGRADE_CARDS.length >= 20);

  const mods = createDefaultModifiers();
  const dmgCard = UPGRADE_CARDS.find((c) => c.id === 'atk_overdrive')!;
  dmgCard.apply(mods);
  assert.ok(mods.damageMult > 1.3);
  assert.ok(mods.critChanceAdd >= 0.1);

  const draft = rollCardDraft(12, new Map(), 3);
  assert.equal(draft.length, 3);
  assert.equal(new Set(draft.map((d) => d.id)).size, 3);
});

test('enemy AI advances toward preferred distance, stays in arena bounds, and fires', () => {
  const cfg = getStageConfig(6);
  const enemy = createEnemyEntity(1, 'brute', 0, -40, cfg);
  enemy.fireCooldownSec = 0.05;
  const fired = stepEnemyAi(enemy, 0, 20, 46, 0.1);
  assert.equal(fired, true);
  assert.ok(Math.hypot(enemy.x, enemy.z) < 46);
  assert.ok(enemy.z > -40);
});
