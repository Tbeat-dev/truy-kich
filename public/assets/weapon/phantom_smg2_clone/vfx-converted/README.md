# Phantom II browser VFX conversion

`phantom-vfx-unity-converted.json` is exported from the original `weapon/phantom_smg2` Unity bundle. It contains the actual custom `SSJJParticle` and `SSJJParticleSystem` component settings, authored curves, local transforms, object names, and event config. Counts in this conversion: 133 SSJJParticle components, 14 particle-system components, 22 muzzle/prefab components, and 225 transforms.

The source is a custom Unity 2019.4/Wooduan particle implementation (`SSJJParticle`), not Unity's built-in ParticleSystem. Its `.uf3d` prefab and shader execution are engine-specific. The JSON preserves authoring data but is not a browser-ready GLB/Three.js particle scene by itself; a web runtime must interpret the descriptors, map material/texture references, and render the curves. Original Unity bundles remain under `../original-bundles/`.

Regenerate with `scripts/convert_phantom_vfx.py <bundle> <output-dir>` after installing UnityPy.
