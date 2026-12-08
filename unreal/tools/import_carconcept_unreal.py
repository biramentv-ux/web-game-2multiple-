"""Editor-only, license-aware CarConcept LOD import for DyrakRacingUE.

Execute ONLY via Unreal Editor's Python plugin after the exact UE 5.9
Preview 2 build has been installed and independently verified.
Does not connect to network or change the existing web game.
"""
from pathlib import Path
import hashlib
import json

import unreal


def import_reference_car() -> None:
    root = Path(unreal.Paths.project_dir()).resolve().parents[1]
    model = root / "public" / "assets" / "cars" / "CarConcept_LOD1.glb"
    legal = root / "public" / "assets" / "cars" / "KHRONOS-CARCONCEPT-METADATA.json"
    manifest_file = root / "public" / "assets" / "cars" / "carconcept-manifest.json"
    if not model.is_file() or not legal.is_file() or not manifest_file.is_file():
        raise FileNotFoundError("Pinned CarConcept source, manifest, and attribution are required")
    metadata = json.loads(legal.read_text(encoding="utf-8"))
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"))
    licenses = [item.get("license") for item in metadata.get("legal", [])]
    if "CC-BY-4.0" not in licenses:
        raise ValueError("CarConcept import denied: source attribution missing")
    digest = hashlib.sha256(model.read_bytes()).hexdigest()
    expected = manifest.get("lod", {})
    if digest != expected.get("sha256") or model.stat().st_size != expected.get("bytes"):
        raise ValueError("CarConcept import denied: pinned LOD SHA-256 or size mismatch")

    task = unreal.AssetImportTask()
    task.set_editor_property("filename", str(model))
    task.set_editor_property("destination_path", "/Game/Vehicles/CarConcept")
    task.set_editor_property("automated", True)
    task.set_editor_property("save", True)
    task.set_editor_property("replace_existing", False)
    unreal.AssetToolsHelpers.get_asset_tools().import_asset_tasks([task])
    paths = task.get_editor_property("imported_object_paths")
    if not paths:
        raise RuntimeError("GLB import failed; verify Interchange glTF importer in Preview 2")
    unreal.log(f"Dyrak preview CarConcept import completed: {len(paths)} assets; source SHA-256 {digest[:12]}...; preserve CC BY 4.0 attribution")


if __name__ == "__main__":
    import_reference_car()
