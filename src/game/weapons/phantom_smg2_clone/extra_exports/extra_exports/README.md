# Additional cached weapon exports

Extracted from the local Wooduan preload cache. `song_cuc_twins_infinity2` is the cached `twins_infinity` bundle pair, which the client table identifies as the `TwinsInfinite` weapon family and whose tier II row is `twins_infinity2`. `core_sniper2` is the exact Core Sniper II bundle pair plus its sound bundle.

`comic_array_ii_candidate_sniper_guardian` contains only the cached base Sniper Guardian bundle pair. The local skin table includes `skin_sniper_guardian_comic`, but its dedicated skin bundle was not present in the logs/cache, so this folder does not include or claim to be that skin. The local cache has no bundle mapping for `spirits_sword2` (Tung Hoành II) or `grey_core2` (Lõi xám II), and the client tables do not identify “Comic Array II” or “Nanostarship II” by those names. Those need a matching in-game item name/weapon ID and a client cache containing their bundles.

Each weapon folder has its original bundle files, decoded OBJ/PNG/text/audio exports, and `inventory.json` mapping Unity objects to exported files.
