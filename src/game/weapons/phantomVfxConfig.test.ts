import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {describe, it} from 'node:test';
import {
  PHANTOM_VFX_CONFIG_FILES,
  countMissingSoundClips,
  parseEffectConfigXml,
  parseParticleEffectConfigXml,
  parseParticleLogicXml,
  parseParticleRelativeXml,
  parseSoundConfigXml,
} from './phantomVfxConfig';

const DECODED_DIR = resolve(process.cwd(), 'public/assets/weapon/phantom_smg2_clone/decoded');

describe('phantomVfxConfig parsers', () => {
  it('parses particleEffectConfig event IDs and electric ball moveEntity', () => {
    const xml = readFileSync(resolve(DECODED_DIR, PHANTOM_VFX_CONFIG_FILES.particleEffectConfig), 'utf8');
    const parsed = parseParticleEffectConfigXml(xml);
    assert.equal(parsed.lineLinkEffects.length, 3);
    assert.equal(parsed.lineLinkEffects[0].lineLinkType, '2002');
    assert.equal(parsed.moveEntityEffects[0].moveEntityName, 'PHANTOM_SMG_ELECTRIC_BALL');
    assert.deepEqual(
      parsed.eventEffects.map((e) => e.eventId),
      ['100182', '100186', '100184'],
    );
    assert.deepEqual(
      parsed.playerStatusEffects.map((e) => e.playerStatus),
      ['1600105', '1600106'],
    );
  });

  it('parses effectConfig and flags .uf3d entries as Unity prefabs', () => {
    const xml = readFileSync(resolve(DECODED_DIR, PHANTOM_VFX_CONFIG_FILES.effectConfig), 'utf8');
    const prefabs = parseEffectConfigXml(xml);
    assert.equal(prefabs.length, 10);
    assert.ok(prefabs.every((p) => p.isUnityPrefab));
    assert.ok(prefabs.some((p) => p.name === 'phantom_smg2_w_meiying_dianqiu'));
  });

  it('parses particle_relative weapon slots and dual skin textures', () => {
    const xml = readFileSync(resolve(DECODED_DIR, PHANTOM_VFX_CONFIG_FILES.particleRelative), 'utf8');
    const rel = parseParticleRelativeXml(xml);
    assert.ok(rel.relativeEffects.length >= 6);
    assert.equal(rel.skinTextures.length, 2);
    assert.equal(rel.skinTextures[0].name, 'w_my_lv2_a_512.atf');
    assert.equal(rel.skinTextures[1].name, 'w_my_lv2_b_512.atf');
  });

  it('parses particle_logic View/IsRightFiring rules', () => {
    const xml = readFileSync(resolve(DECODED_DIR, PHANTOM_VFX_CONFIG_FILES.particleLogic), 'utf8');
    const rules = parseParticleLogicXml(xml);
    const rightFire = rules.find((r) => r.name === 'weapon_particle_fire_effect');
    assert.ok(rightFire);
    assert.equal(rightFire.supportsView, true);
    assert.equal(rightFire.requiresRightFiring, true);
  });

  it('parses soundconfig and detects missing .mp3 clips cleanly', () => {
    const xml = readFileSync(resolve(DECODED_DIR, PHANTOM_VFX_CONFIG_FILES.soundConfig), 'utf8');
    const sounds = parseSoundConfigXml(xml);
    assert.deepEqual(
      sounds.map((s) => s.eventId),
      ['100183', '100185', '100187'],
    );
    const missing = countMissingSoundClips(sounds, []);
    assert.equal(missing.length, 3);
  });
});
