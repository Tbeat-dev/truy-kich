# Phantom II local prototype pack

This pack was extracted from the locally cached Truy Kich client bundles logged as `weapon/phantom_smg2`, `weapon/phantom_smg2$2`, and the related sound bundles. `tables/Weapon.csv` includes the `phantom_smg2` row. `decoded/` contains Unity-decoded textures, text configs, and serialized mesh data; `original-bundles/` preserves each original bundle for a Unity importer.

The readable action and effect maps are in `decoded/` (`hand.DAE.action`, `particleEffectConfig`, `effectConfig`, and `soundconfig`). `inventory.json` maps each exported file back to its Unity object and bundle.

The usable TypeScript ammo/timing scaffold is `src/game/weapons/phantomSmg2.ts`. It emits shot, reload, mode, secondary-fire, and skill events for a test-map renderer to connect to the assets. The client table verifies a 45-round magazine, 200 reserve rounds, 80 ms fire interval, and one round per shot. Damage and authoritative recoil/special-skill rules were not recoverable from these local files, so the scaffold exposes damage as a test-map setting and leaves effect playback to the listener.

To regenerate the extraction, install UnityPy into a local Python target and run `scripts/extract_phantom_bundle.py` with the Wooduan preload directory and this folder as arguments.
