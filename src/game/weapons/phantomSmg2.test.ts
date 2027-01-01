import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PHANTOM_PROTOTYPE_CONFIG,
  PHANTOM_SMG2_VERIFIED,
  activateSkill,
  computeShotDamage,
  computeWeaponSpreadRad,
  createPhantomWeaponState,
  getEffectiveFireIntervalMs,
  startReload,
  toggleFireMode,
  updatePhantomWeapon,
} from './phantomSmg2';

test('verified initial weapon constants match spec (45 mag / 200 reserve / 80ms)', () => {
  const state = createPhantomWeaponState();
  assert.equal(state.ammoInMag, 45);
  assert.equal(state.reserveAmmo, 200);
  assert.equal(PHANTOM_SMG2_VERIFIED.fireIntervalMs, 80);
  assert.equal(getEffectiveFireIntervalMs(state, DEFAULT_PHANTOM_PROTOTYPE_CONFIG), 80);
});

test('auto fire enforces 80ms fire interval and consumes mag ammo', () => {
  const state = createPhantomWeaponState();
  const cfg = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG};

  const e1 = updatePhantomWeapon(state, cfg, 16, true, true, false, 0);
  assert.equal(e1.filter((e) => e.type === 'shot').length, 1);
  assert.equal(state.ammoInMag, 44);

  // 40ms later should NOT fire yet
  const e2 = updatePhantomWeapon(state, cfg, 40, true, false, false, 40);
  assert.equal(e2.filter((e) => e.type === 'shot').length, 0);
  assert.equal(state.ammoInMag, 44);

  // Another 45ms reaches 85ms >= 80ms -> fires second shot
  const e3 = updatePhantomWeapon(state, cfg, 45, true, false, false, 85);
  assert.equal(e3.filter((e) => e.type === 'shot').length, 1);
  assert.equal(state.ammoInMag, 43);
});

test('dry fire triggers once mag hits 0 and reload refills properly from reserve', () => {
  const state = createPhantomWeaponState();
  const cfg = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG, reloadDurationMs: 1000};
  state.ammoInMag = 1;
  state.reserveAmmo = 10;

  const shotEv = updatePhantomWeapon(state, cfg, 16, true, true, false, 0);
  assert.equal(shotEv[0]?.type, 'shot');
  assert.equal(state.ammoInMag, 0);

  updatePhantomWeapon(state, cfg, 80, false, false, false, 80);
  const dryEv = updatePhantomWeapon(state, cfg, 16, true, true, false, 96);
  assert.equal(dryEv[0]?.type, 'dry_fire');

  const rs = startReload(state, cfg, 100);
  assert.equal(rs?.type, 'reload_start');
  assert.equal(state.isReloading, true);

  const mid = updatePhantomWeapon(state, cfg, 500, false, false, false, 600);
  assert.equal(mid.length, 0);
  assert.equal(state.isReloading, true);

  const done = updatePhantomWeapon(state, cfg, 600, false, false, false, 1200);
  assert.equal(done[0]?.type, 'reload_complete');
  assert.equal(state.ammoInMag, 10);
  assert.equal(state.reserveAmmo, 0);
});

test('partial reload preserves remaining reserve accurately', () => {
  const state = createPhantomWeaponState();
  const cfg = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG, reloadDurationMs: 500};
  state.ammoInMag = 30;
  state.reserveAmmo = 200;

  startReload(state, cfg, 0);
  updatePhantomWeapon(state, cfg, 550, false, false, false, 550);
  assert.equal(state.ammoInMag, 45);
  assert.equal(state.reserveAmmo, 185);
});

test('mode switch toggles auto and burst3 and burst fires up to 3 rounds', () => {
  const state = createPhantomWeaponState();
  const cfg = {...DEFAULT_PHANTOM_PROTOTYPE_CONFIG};
  const sw = toggleFireMode(state, 0);
  assert.equal(sw.type, 'mode_change');
  assert.equal(state.fireMode, 'burst3');

  let shots = 0;
  shots += updatePhantomWeapon(state, cfg, 16, false, true, false, 16).filter((e) => e.type === 'shot').length;
  shots += updatePhantomWeapon(state, cfg, 85, false, false, false, 101).filter((e) => e.type === 'shot').length;
  shots += updatePhantomWeapon(state, cfg, 85, false, false, false, 186).filter((e) => e.type === 'shot').length;
  shots += updatePhantomWeapon(state, cfg, 85, false, false, false, 271).filter((e) => e.type === 'shot').length;

  assert.equal(shots, 3);
  assert.equal(state.ammoInMag, 42);
});

test('skill activation scales fire rate, damage, spread, and expires cleanly', () => {
  const state = createPhantomWeaponState();
  const cfg = {
    ...DEFAULT_PHANTOM_PROTOTYPE_CONFIG,
    skillDurationMs: 2000,
    skillCooldownMs: 5000,
    skillFireRateMultiplier: 0.75,
    skillDamageMultiplier: 1.25,
    skillRecoilMultiplier: 0.5,
  };

  const baseDmg = computeShotDamage(state, cfg, false);
  const baseSpread = computeWeaponSpreadRad(state, cfg, false);

  const act = activateSkill(state, cfg, 0);
  assert.equal(act?.type, 'skill_activate');
  assert.equal(state.skillActive, true);
  assert.equal(getEffectiveFireIntervalMs(state, cfg), 60);
  assert.ok(computeShotDamage(state, cfg, false) > baseDmg);
  assert.ok(computeWeaponSpreadRad(state, cfg, false) < baseSpread);

  // Cannot re-trigger while active
  assert.equal(activateSkill(state, cfg, 500), null);

  // Advance past duration -> skill_end
  const endEvs = updatePhantomWeapon(state, cfg, 2100, false, false, false, 2100);
  assert.ok(endEvs.some((e) => e.type === 'skill_end'));
  assert.equal(state.skillActive, false);

  // Still on cooldown -> cannot re-trigger
  assert.equal(activateSkill(state, cfg, 2200), null);

  // Finish cooldown -> can re-trigger
  updatePhantomWeapon(state, cfg, 3200, false, false, false, 5400);
  assert.equal(activateSkill(state, cfg, 5400)?.type, 'skill_activate');
});

test('skill E consumes no magazine ammo and enforces 1000-round limit', () => {
  const state = createPhantomWeaponState();
  const cfg = {
    ...DEFAULT_PHANTOM_PROTOTYPE_CONFIG,
    skillDurationMs: 120000,
    skillCooldownMs: 120000,
    skillAmmoLimit: 1000,
  };

  // Start with empty magazine to confirm Skill E still fires freely
  state.ammoInMag = 0;
  state.reserveAmmo = 123;

  const act = activateSkill(state, cfg, 0);
  assert.equal(act?.type, 'skill_activate');
  assert.equal(startReload(state, cfg, 10), null);

  let shots = 0;
  let sawDryFire = false;
  for (let i = 1; i <= 1005; i++) {
    const evs = updatePhantomWeapon(state, cfg, 100, true, i === 1, false, i * 100);
    for (const e of evs) {
      if (e.type === 'shot') shots += 1;
      if (e.type === 'dry_fire') sawDryFire = true;
    }
  }

  assert.equal(shots, 1000);
  assert.equal(state.skillShotsFired, 1000);
  assert.equal(sawDryFire, true);
  assert.equal(state.ammoInMag, 0);
  assert.equal(state.reserveAmmo, 123);

  // Verify burst3 during Skill E also fires without consuming magazine ammo
  state.ammoInMag = 15;
  state.skillShotsFired = 0;
  state.fireCooldownMs = 0;
  toggleFireMode(state, 200000);
  let burstShots = 0;
  burstShots += updatePhantomWeapon(state, cfg, 16, false, true, false, 200016).filter((e) => e.type === 'shot').length;
  burstShots += updatePhantomWeapon(state, cfg, 100, false, false, false, 200116).filter((e) => e.type === 'shot').length;
  burstShots += updatePhantomWeapon(state, cfg, 100, false, false, false, 200216).filter((e) => e.type === 'shot').length;
  assert.equal(burstShots, 3);
  assert.equal(state.ammoInMag, 15);
  assert.equal(state.skillShotsFired, 3);

  // Expiring Skill E resets skillShotsFired and preserves ammoInMag
  const endEvs = updatePhantomWeapon(state, cfg, 120000, false, false, false, 320216);
  assert.ok(endEvs.some((e) => e.type === 'skill_end'));
  assert.equal(state.skillShotsFired, 0);
  assert.equal(state.ammoInMag, 15);
});

