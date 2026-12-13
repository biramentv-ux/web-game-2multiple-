"""Create original, deterministic PBR city materials for the optional Plovdiv
visual QA overlay. No asset downloads or third-party photographic textures.
Run with UE 5.9's own PythonScript commandlet, in an isolated worktree.
"""
import unreal

SPECS = [
    ("M_CityFacade", (0.36, 0.37, 0.34), 0.76, 0.02, 0.46, None),
    ("M_CityRoof", (0.16, 0.19, 0.23), 0.80, 0.02, 0.48, None),
    ("M_CityLeaves", (0.045, 0.23, 0.085), 0.94, 0.00, 0.40, None),
    ("M_CityTrunk", (0.14, 0.075, 0.037), 0.88, 0.00, 0.45, None),
    ("M_CityMetal", (0.17, 0.19, 0.23), 0.50, 0.72, 0.50, None),
    ("M_CityGlow", (1.0, 0.80, 0.45), 0.23, 0.05, 0.50, (12.0, 8.0, 3.2)),
]
FOLDER = "/Game/Materials"
EDIT = unreal.MaterialEditingLibrary
ASSETS = unreal.AssetToolsHelpers.get_asset_tools()

def set_parameter(material, name, value, material_property, y):
    cls = (unreal.MaterialExpressionVectorParameter if isinstance(value, tuple)
           else unreal.MaterialExpressionScalarParameter)
    exp = EDIT.create_material_expression(material, cls, -500, y)
    exp.set_editor_property("parameter_name", unreal.Name(name))
    if isinstance(value, tuple):
        exp.set_editor_property("default_value", unreal.LinearColor(*value, 1.0))
    else:
        exp.set_editor_property("default_value", float(value))
    if not EDIT.connect_material_property(exp, "", material_property):
        raise RuntimeError(f"Failed connecting {name}")
    return exp

for name, color, roughness, metallic, specular, emissive in SPECS:
    target = f"{FOLDER}/{name}"
    if unreal.EditorAssetLibrary.does_asset_exist(target):
        raise FileExistsError(f"Refusing overwrite: {target}")
    asset = ASSETS.create_asset(name, FOLDER, unreal.Material, unreal.MaterialFactoryNew())
    if not isinstance(asset, unreal.Material):
        raise RuntimeError(f"Failed creating material: {target}")
    asset.set_editor_property("two_sided", False)
    set_parameter(asset, "BaseColor", color, unreal.MaterialProperty.MP_BASE_COLOR, -350)
    set_parameter(asset, "Roughness", roughness, unreal.MaterialProperty.MP_ROUGHNESS, -100)
    set_parameter(asset, "Metallic", metallic, unreal.MaterialProperty.MP_METALLIC, 70)
    set_parameter(asset, "Specular", specular, unreal.MaterialProperty.MP_SPECULAR, 240)
    if emissive is not None:
        set_parameter(asset, "LampEmissive", emissive,
                      unreal.MaterialProperty.MP_EMISSIVE_COLOR, 400)
    errors = EDIT.recompile_material(asset)
    if errors:
        raise RuntimeError(f"UE shader compilation failed for {target}: {errors}")
    if not unreal.EditorAssetLibrary.save_loaded_asset(asset):
        raise RuntimeError(f"Could not save material {target}")
    unreal.log(f"DYRAK_STAGE7_MATERIAL_SUCCESS {target}")

unreal.log("DYRAK_STAGE7_ALL_6_PBR_MATERIALS_SUCCESS")
