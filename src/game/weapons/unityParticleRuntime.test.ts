import assert from 'node:assert/strict';
import fs from 'node:fs';
import {describe, it} from 'node:test';
import {
  InventoryEntry,
  UnityConvertedVfxJson,
  buildInventoryLookup,
  computeSpriteSheetUv,
  evalAlphaCurve,
  evalColorCurve,
  evalKeyframeCurve,
  evalOneDValue,
  evalSizeCurve,
  mapGameplayEventToSystemNames,
  resolveParticleBindings,
  sampleParticleShape,
  unpackUnityRgb,
} from './unityParticleRuntime.ts';

describe('unityParticleRuntime', () => {
  it('evaluates oneDType constant, curve, and random ranges accurately', () => {
    assert.equal(evalOneDValue({oneDType: 0, _value: 2.5}), 2.5);
    assert.equal(evalOneDValue({oneDType: 2, _value: 0, _min: 1, _max: 5}, 0, 0.5), 3);
    assert.equal(
      evalOneDValue(
        {
          oneDType: 1,
          _value: 0,
          _anchors: [
            {_time: 0, _value: 0},
            {_time: 1, _value: 1},
          ],
          _maxCurveAnchorValue: 10,
        },
        0,
        0,
        0.25,
      ),
      2.5,
    );
  });

  it('interpolates size, alpha (0..255 ratios), and RGB color gradient curves', () => {
    assert.equal(evalKeyframeCurve([0, 0.5, 1], [1, 2, 4], 0.25), 1.5);
    assert.deepEqual(
      evalSizeCurve(
        {
          hasSizeEffector: 1,
          _keyFrameLifeTime: [0, 1],
          _sizeX: [1, 3],
          _sizeY: [2, 0],
          _sizeZ: [1, 1],
        },
        0.5,
      ),
      [2, 1, 1],
    );
    const midAlpha = evalAlphaCurve(
      {
        hasGradientColorEffector: 1,
        _alphas: [0, 1, 0],
        _alphaRatios: [0, 127.5, 255],
      },
      0.5,
      0.8,
    );
    assert.ok(Math.abs(midAlpha - 0.8) < 0.01);
    const [r, g, b] = evalColorCurve(
      {
        color: {colorType: 0, _value: 0xffffff},
        hasGradientColorEffector: 1,
        JustAlpha: 0,
        _colors: [0xff0000, 0x0000ff],
        _colorRatios: [0, 255],
      },
      0.5,
    );
    assert.ok(Math.abs(r - 0.5) < 0.02 && g < 0.01 && Math.abs(b - 0.5) < 0.02);
    assert.deepEqual(unpackUnityRgb(0x49f442).map((c) => Math.round(c * 255)), [0x49, 0xf4, 0x42]);
  });

  it('computes sprite sheet UV cells and deterministic cone/sphere shapes', () => {
    const [u0, v0, u1, v1] = computeSpriteSheetUv(2, 2, 0);
    assert.deepEqual([u0, v0, u1, v1], [0, 0.5, 0.5, 1]);
    const cone = sampleParticleShape({shapeType: 1, _radius: 2, _length: 10}, 1.2);
    assert.ok(cone.direction.z < 0);
    const sphere = sampleParticleShape({shapeType: 3, _radius: 3}, 2.4);
    assert.ok(Math.hypot(sphere.position.x, sphere.position.y, sphere.position.z) <= 3.001);
  });

  it('maps real gameplay events to authored SSJJParticleSystem names', () => {
    assert.deepEqual(mapGameplayEventToSystemNames('muzzle_right'), ['w_meiying_qiangkou_R']);
    assert.deepEqual(mapGameplayEventToSystemNames('muzzle_left'), ['w_meiying_qiangkou_L']);
    assert.deepEqual(mapGameplayEventToSystemNames('aura_right'), ['w_meiying_qiangshen_lv2_R']);
    assert.deepEqual(mapGameplayEventToSystemNames('aura_left'), ['w_meiying_qiangshen_lv2_L']);
    assert.deepEqual(mapGameplayEventToSystemNames('skill_activate'), [
      'w_meiying_huisu',
      'w_meiying_yishang_gaoji',
    ]);
    assert.deepEqual(mapGameplayEventToSystemNames('electric_ball'), ['w_meiying_dianqiu']);
  });

  it('resolves all 133 real Phantom II SSJJParticle materials & meshes via inventory.json', () => {
    const json = JSON.parse(
      fs.readFileSync(
        'public/assets/weapon/phantom_smg2_clone/vfx-converted/phantom-vfx-unity-converted.json',
        'utf8',
      ),
    ) as UnityConvertedVfxJson;
    const inv = JSON.parse(
      fs.readFileSync('public/assets/weapon/phantom_smg2_clone/inventory.json', 'utf8'),
    ) as InventoryEntry[];
    const decodedFiles = fs
      .readdirSync('public/assets/weapon/phantom_smg2_clone/decoded')
      .map((f) => `decoded/${f}`);

    const lookup = buildInventoryLookup(inv);
    const summary = resolveParticleBindings(json, lookup, decodedFiles);

    assert.equal(summary.totalParticles, 133);
    assert.equal(summary.materialsResolved, 133);
    assert.equal(summary.materialsMissing, 0);
    assert.equal(summary.quadMeshes, 70);
    assert.equal(summary.customMeshesResolved + summary.customMeshesMissing, 63);
    assert.ok(summary.customMeshesResolved >= 55);
    assert.equal(summary.missingPngCount, 0);
  });
});
