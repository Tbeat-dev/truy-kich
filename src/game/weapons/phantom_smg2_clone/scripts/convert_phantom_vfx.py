"""Convert Phantom's custom Unity particle components into a portable VFX manifest.

The source uses custom SSJJParticle MonoBehaviours, not Unity's ParticleSystem.
This converter preserves their authored numeric settings, transform hierarchy,
material/texture references, and event config for a browser-side renderer.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import UnityPy


def ref_path_id(value: Any) -> int | None:
    if value is None:
        return None
    if isinstance(value, dict):
        return value.get("m_PathID")
    return getattr(value, "path_id", None)


def main(source: Path, output: Path) -> None:
    env = UnityPy.load(str(source))
    objects = {obj.path_id: obj for obj in env.objects}
    names: dict[int, str] = {}
    trees: dict[int, dict[str, Any]] = {}
    for path_id, obj in objects.items():
        try:
            tree = obj.read_typetree()
        except Exception:
            continue
        trees[path_id] = tree
        if obj.type.name == "GameObject":
            names[path_id] = tree.get("m_Name", "")
        elif obj.type.name == "Texture2D":
            names[path_id] = tree.get("m_Name", "")
        elif obj.type.name == "Material":
            names[path_id] = tree.get("m_Name", "")
        elif obj.type.name == "Mesh":
            names[path_id] = tree.get("m_Name", "")

    def resolve_ref(ref: Any) -> dict[str, Any] | None:
        if not isinstance(ref, dict):
            return None
        path_id = ref.get("m_PathID")
        file_id = ref.get("m_FileID", 0)
        if not path_id:
            return None
        return {"fileId": file_id, "pathId": path_id, "name": names.get(path_id, "")}

    particles = []
    systems = []
    muzzle = []
    transforms = []
    for path_id, obj in objects.items():
        if obj.type.name not in {"MonoBehaviour", "Transform"}:
            continue
        tree = trees.get(path_id)
        if not tree:
            continue
        try:
            script_name = tree.get("m_Script", {}).get("m_PathID")
            script_name = names.get(script_name, "")
            # Script names are not populated in `names`; resolve from MonoScript.
            if not script_name and isinstance(tree.get("m_Script"), dict):
                script_obj = objects.get(tree["m_Script"].get("m_PathID"))
                if script_obj:
                    script_name = script_obj.read().m_Name
        except Exception:
            script_name = ""
        go_ref = tree.get("m_GameObject")
        go_name = names.get(ref_path_id(go_ref), "")

        if obj.type.name == "Transform":
            father = tree.get("m_Father", {})
            transforms.append({
                "pathId": path_id,
                "gameObject": go_name,
                "parentPathId": ref_path_id(father),
                "localPosition": tree.get("m_LocalPosition"),
                "localRotation": tree.get("m_LocalRotation"),
                "localScale": tree.get("m_LocalScale"),
                "children": [ref_path_id(x) for x in tree.get("m_Children", [])],
            })
            continue

        if script_name not in {"SSJJParticle", "SSJJParticleSystem", "PaticlePrefabInstancecs", "GunFirePaticlePrefabInstance"}:
            continue
        # Keep authored values and curves, but replace Unity PPtrs with readable refs.
        portable = dict(tree)
        for key, value in list(portable.items()):
            if isinstance(value, dict) and "m_PathID" in value:
                portable[key] = resolve_ref(value)
        for key in ("mesh", "mater", "texture", "instance", "m_GameObject", "m_Script"):
            if key in portable:
                portable[key] = resolve_ref(tree.get(key))
        record = {"pathId": path_id, "script": script_name, "gameObject": go_name, "settings": portable}
        if script_name == "SSJJParticle":
            particles.append(record)
        elif script_name == "SSJJParticleSystem":
            systems.append(record)
        else:
            muzzle.append(record)

    config_text = []
    for obj in env.objects:
        if obj.type.name == "TextAsset":
            try:
                data = obj.read()
                content = data.m_Script
                if isinstance(content, bytes):
                    content = content.decode("utf-8", "replace")
                if data.m_Name in {"particleEffectConfig", "effectConfig", "soundconfig", "particle_logic"}:
                    config_text.append({"name": data.m_Name, "text": content})
            except Exception:
                pass

    output.mkdir(parents=True, exist_ok=True)
    manifest = {
        "source": source.name,
        "sourceEngine": "Unity 2019.4 custom SSJJ particle components",
        "conversion": "Authored SSJJParticle curves/settings + transform tree + object references; browser runtime must render these descriptors.",
        "counts": {"particles": len(particles), "systems": len(systems), "muzzleComponents": len(muzzle), "transforms": len(transforms)},
        "particles": particles,
        "systems": systems,
        "muzzleComponents": muzzle,
        "transforms": transforms,
        "configs": config_text,
    }
    (output / "phantom-vfx-unity-converted.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(manifest["counts"], indent=2))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("usage: convert_phantom_vfx.py <unity-bundle> <output-dir>")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
