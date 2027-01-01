"""Extract the cached Phantom SMG II Unity bundles for local prototyping.

Usage:
  python scripts/extract_phantom_bundle.py <preload-cache-dir> <output-dir>

Requires UnityPy on PYTHONPATH. Original bundles are copied intact; decoded
textures, audio clips, text assets, and an object inventory are exported next
to them for inspection and conversion into the local FPS prototype.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import UnityPy


BUNDLES = {
    "weapon/phantom_smg2": "9f67a36c4fae7424b32e9f93bff04d06",
    "weapon/phantom_smg2$2": "d56db525510b0ac0902d171bb0232d2d",
    "sound/weapon/phantom_smg2": "4e726de0e14716793b6cd4a579b7dcd4",
    "sound/weapon/phantom_smg_explode": "45745d509331920cd2ed60df1d8199c3",
    "sound/weapon/phantom_smg": "23170bbfe2ab76ef3d7f77ac7891aa95",
}
TABLE_BUNDLE = "f8315a45f6b3c5a477784b4174393616"
TABLES = {"Weapon", "WeaponSkill", "WeaponSkinInfo", "PlayerAnimation", "MoveEntity", "WeaponCross"}


def safe_name(value: str) -> str:
    return "".join(c if c.isalnum() or c in "._-" else "_" for c in value).strip("._") or "unnamed"


def main(cache: Path, output: Path) -> None:
    originals = output / "original-bundles"
    decoded = output / "decoded"
    originals.mkdir(parents=True, exist_ok=True)
    decoded.mkdir(parents=True, exist_ok=True)
    inventory: list[dict[str, object]] = []

    for bundle_name, digest in BUNDLES.items():
        source = cache / digest / "data"
        if not source.is_file():
            inventory.append({"bundle": bundle_name, "hash": digest, "missing": True})
            continue
        target = originals / f"{safe_name(bundle_name.replace('/', '__'))}_{digest}.bundle"
        shutil.copy2(source, target)
        env = UnityPy.load(str(source))
        for index, obj in enumerate(env.objects):
            try:
                data = obj.read()
                name = getattr(data, "m_Name", "") or f"object_{index}"
                record: dict[str, object] = {
                    "bundle": bundle_name,
                    "hash": digest,
                    "path_id": obj.path_id,
                    "type": obj.type.name,
                    "name": name,
                }
                stem = f"{safe_name(bundle_name.replace('/', '__'))}__{index:04d}__{safe_name(name)}"
                if obj.type.name == "Texture2D":
                    image = data.image
                    if image:
                        dest = decoded / f"{stem}.png"
                        image.save(dest)
                        record["export"] = str(dest.relative_to(output))
                elif obj.type.name == "AudioClip":
                    samples = data.samples
                    paths = []
                    for sample_name, sample in samples.items():
                        dest = decoded / f"{stem}__{safe_name(sample_name)}.wav"
                        sample.write(dest)
                        paths.append(str(dest.relative_to(output)))
                    if paths:
                        record["export"] = paths
                elif obj.type.name == "TextAsset":
                    payload = data.m_Script
                    if isinstance(payload, str):
                        payload = payload.encode("utf-8", "replace")
                    dest = decoded / f"{stem}.txt"
                    dest.write_bytes(payload)
                    record["export"] = str(dest.relative_to(output))
                elif obj.type.name in {"Mesh", "AnimationClip"}:
                    try:
                        exported = data.export()
                        if isinstance(exported, str) and exported.lstrip().startswith(("v ", "g ", "o ")):
                            dest = decoded / f"{stem}.obj"
                            dest.write_text(exported, encoding="utf-8")
                            # Remove the JSON-wrapped OBJ produced by earlier versions.
                            (decoded / f"{stem}.json").unlink(missing_ok=True)
                        else:
                            dest = decoded / f"{stem}.json"
                            dest.write_text(json.dumps(exported, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
                        record["export"] = str(dest.relative_to(output))
                    except Exception as exc:
                        record["export_error"] = f"{type(exc).__name__}: {exc}"
                inventory.append(record)
            except Exception as exc:
                inventory.append({
                    "bundle": bundle_name,
                    "hash": digest,
                    "path_id": obj.path_id,
                    "type": obj.type.name,
                    "read_error": f"{type(exc).__name__}: {exc}",
                })

    # Keep the game tables needed to identify weapon variants and their skill,
    # animation, and cross-weapon mappings beside the raw asset bundles.
    table_source = cache / TABLE_BUNDLE / "data"
    if table_source.is_file():
        table_dir = output / "tables"
        table_dir.mkdir(parents=True, exist_ok=True)
        table_env = UnityPy.load(str(table_source))
        for obj in table_env.objects:
            if obj.type.name != "TextAsset":
                continue
            data = obj.read()
            if data.m_Name not in TABLES:
                continue
            payload = data.m_Script
            if isinstance(payload, str):
                (table_dir / f"{safe_name(data.m_Name)}.csv").write_text(payload, encoding="utf-8")
            else:
                (table_dir / f"{safe_name(data.m_Name)}.bin").write_bytes(payload)
        shutil.copy2(table_source, originals / f"tables_{TABLE_BUNDLE}.bundle")
    else:
        inventory.append({"bundle": "tables", "hash": TABLE_BUNDLE, "missing": True})

    (output / "inventory.json").write_text(json.dumps(inventory, ensure_ascii=False, indent=2), encoding="utf-8")
    counts: dict[str, int] = {}
    for row in inventory:
        key = str(row.get("type", "missing"))
        counts[key] = counts.get(key, 0) + 1
    print(json.dumps({"output": str(output), "objects": len(inventory), "counts": counts}, indent=2))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: extract_phantom_bundle.py <preload-cache-dir> <output-dir>")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
