"""Import three pinned Poly Haven CC0 materials and author native UE 5.9 PBR
instances with no material/photo scraping or platform-dependent dependencies.
Use UnrealEditor-Cmd -run=pythonscript -AllowCommandletRendering in worktree.
"""
import json
import pathlib
import unreal

ROOT = pathlib.Path(__file__).resolve().parents[1]
SRC = ROOT / "SourceAssets" / "CC0"
MAN = json.loads((SRC / "manifest.json").read_text(encoding="utf-8"))
assert MAN["license"] == "CC0-1.0" and len(MAN["files"]) == 9
A = unreal.AssetToolsHelpers.get_asset_tools()
E = unreal.MaterialEditingLibrary
DIR = "/Game/Materials"
TEX = "/Game/Textures/CC0"
materials = [
    ("beige_wall_001", "M_PhotoPlaster", 0.02),
    ("brick_wall_001", "M_PhotoBrick", 0.01),
    ("roof_tiles", "M_PhotoRoofTiles", 0.00),
]
texture_paths = {}
for asset_id, name, metallic in materials:
    textures = {}
    for suffix in ("diff", "rough", "nor_dx"):
        native_name = "T_" + asset_id + "_" + suffix
        dest = TEX + "/" + native_name
        if unreal.EditorAssetLibrary.does_asset_exist(dest):
            raise FileExistsError("Refusing to overwrite texture: " + dest)
        entry = next(i for i in MAN["files"] if i["asset"] == asset_id and i["file"].endswith("_"+suffix+"_1k.jpg"))
        source = SRC / entry["file"]
        import_task = unreal.AssetImportTask()
        import_task.filename = str(source)
        import_task.destination_path = TEX
        import_task.destination_name = native_name
        import_task.automated = True
        import_task.replace_existing = False
        import_task.save = True
        A.import_asset_tasks([import_task])
        texture = unreal.EditorAssetLibrary.load_asset(dest)
        if not isinstance(texture, unreal.Texture2D):
            raise RuntimeError("Texture import failed: "+dest)
        if suffix == "nor_dx":
            texture.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_NORMALMAP)
            texture.set_editor_property("srgb", False)
        elif suffix == "rough":
            texture.set_editor_property("srgb", False)
        if not unreal.EditorAssetLibrary.save_loaded_asset(texture):
            raise RuntimeError("Texture save failed: " + dest)
        textures[suffix] = texture
        texture_paths[entry["file"]] = dest

    material_path = DIR + "/" + name
    if unreal.EditorAssetLibrary.does_asset_exist(material_path):
        raise FileExistsError("Refusing to overwrite material: "+material_path)
    material = A.create_asset(name,DIR,unreal.Material,unreal.MaterialFactoryNew())
    if not isinstance(material, unreal.Material):
        raise RuntimeError("Could not create " + name)
    material.set_editor_property("two_sided",False)
    for index,(suffix,prop) in enumerate((
        ("diff",unreal.MaterialProperty.MP_BASE_COLOR),
        ("rough",unreal.MaterialProperty.MP_ROUGHNESS),
        ("nor_dx",unreal.MaterialProperty.MP_NORMAL),
    )):
        expr = E.create_material_expression(material,unreal.MaterialExpressionTextureSample,-400,index*200)
        expr.set_editor_property("texture",textures[suffix])
        if not E.connect_material_property(expr,"RGB",prop):
            raise RuntimeError("Failed connecting "+suffix)
    param = E.create_material_expression(material,unreal.MaterialExpressionScalarParameter,-380,680)
    param.set_editor_property("parameter_name",unreal.Name("Metallic"))
    param.set_editor_property("default_value",metallic)
    E.connect_material_property(param,"",unreal.MaterialProperty.MP_METALLIC)
    issues=E.recompile_material(material)
    if issues:
        raise RuntimeError("Material shader issues: "+name+" "+str(issues))
    if not unreal.EditorAssetLibrary.save_loaded_asset(material):
        raise RuntimeError("Material save failed: "+material_path)
    unreal.log("DYRAK_CC0_PBR_READY "+material_path)

# Additional completely original deterministic window glass + warm trim.
for name,color,rough,metallic in (
    ("M_WindowGlassPreview",(0.025,0.065,0.095),0.17,0.32),
    ("M_WindowTrimPreview",(0.74,0.69,0.59),0.83,0.01),
):
    asset_path=DIR+"/"+name
    if unreal.EditorAssetLibrary.does_asset_exist(asset_path):
        raise FileExistsError("Refusing overwrite "+asset_path)
    mat=A.create_asset(name,DIR,unreal.Material,unreal.MaterialFactoryNew())
    mat.set_editor_property("two_sided",True)
    for y,key,value,prop in (
       (-400,"Color",color,unreal.MaterialProperty.MP_BASE_COLOR),
       (-200,"Roughness",rough,unreal.MaterialProperty.MP_ROUGHNESS),
       (0,"Metallic",metallic,unreal.MaterialProperty.MP_METALLIC),
    ):
        cls=unreal.MaterialExpressionVectorParameter if isinstance(value,tuple) else unreal.MaterialExpressionScalarParameter
        expr=E.create_material_expression(mat,cls,-500,y)
        expr.set_editor_property("parameter_name",unreal.Name(key))
        expr.set_editor_property("default_value",unreal.LinearColor(*value,1) if isinstance(value,tuple) else value)
        E.connect_material_property(expr,"",prop)
    issues=E.recompile_material(mat)
    if issues: raise RuntimeError("Window material shader issues "+str(issues))
    if not unreal.EditorAssetLibrary.save_loaded_asset(mat):
        raise RuntimeError("Window material save failed")
    unreal.log("DYRAK_CC0_WINDOW_MATERIAL_READY "+asset_path)
unreal.log("DYRAK_CC0_STAGE8_9_TEXTURES_5_MATERIALS_SUCCESS")
