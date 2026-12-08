"""Author two physically based, collision-free visual-only Unreal materials.

Run from Unreal Editor's bundled Python plugin against the isolated worktree.
Assets are deterministic, contain NO external texture/license dependencies,
and are not allowed to overwrite pre-existing materials.
"""
import unreal

MATERIALS = (
    ("M_Terrain", (0.18, 0.25, 0.14), 0.92, 0.0, 0.5),
    ("M_Asphalt", (0.024, 0.029, 0.035), 0.86, 0.0, 0.45),
)
TOOLS = unreal.AssetToolsHelpers.get_asset_tools()
EDIT = unreal.MaterialEditingLibrary
DIR = "/Game/Materials"


def expression(material, expression_type, prop, value, x, y):
    cls = (unreal.MaterialExpressionVectorParameter
           if isinstance(value, tuple)
           else unreal.MaterialExpressionScalarParameter)
    exp = EDIT.create_material_expression(material, cls, x, y)
    if exp is None:
        raise RuntimeError(f"Failed creating {prop} expression")
    exp.set_editor_property("parameter_name", unreal.Name(prop))
    if isinstance(value, tuple):
        exp.set_editor_property("default_value", unreal.LinearColor(*value, 1.0))
    else:
        exp.set_editor_property("default_value", float(value))
    if not EDIT.connect_material_property(exp, "", expression_type):
        raise RuntimeError(f"Cannot connect {prop} to {expression_type}")
    return exp


def create(name, color, roughness, metallic, specular):
    full = f"{DIR}/{name}"
    if unreal.EditorAssetLibrary.does_asset_exist(full):
        raise FileExistsError(f"Refusing to overwrite material {full}")
    mat = TOOLS.create_asset(name, DIR, unreal.Material, unreal.MaterialFactoryNew())
    if not isinstance(mat, unreal.Material):
        raise RuntimeError(f"MaterialFactoryNew failed: {full}")
    mat.set_editor_property("two_sided", False)
    expression(mat, unreal.MaterialProperty.MP_BASE_COLOR,
               "BaseColor", color, -500, -250)
    expression(mat, unreal.MaterialProperty.MP_ROUGHNESS,
               "Roughness", roughness, -500, -20)
    expression(mat, unreal.MaterialProperty.MP_METALLIC,
               "Metallic", metallic, -500, 140)
    expression(mat, unreal.MaterialProperty.MP_SPECULAR,
               "Specular", specular, -500, 300)
    errs = EDIT.recompile_material(mat)
    if errs:
        raise RuntimeError(f"Material compilation errors for {name}: {list(errs)}")
    if not unreal.EditorAssetLibrary.save_loaded_asset(mat):
        raise RuntimeError(f"Could not save material {full}")
    if not unreal.EditorAssetLibrary.does_asset_exist(full):
        raise RuntimeError(f"Saved material is not loadable: {full}")
    unreal.log(f"DYRAK_PBR_CREATED {full} roughness={roughness} metallic={metallic}")
    return mat


for spec in MATERIALS:
    create(*spec)
unreal.log("DYRAK_PBR_MATERIAL_BUILD_SUCCESS_COUNT=2")
