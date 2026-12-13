"""Author two native Unreal 5.9 materials that use REAL OSM-tagged RGB
vertex colors, multiplied with pinned Stage 8 Poly Haven CC0 PBR maps.
This does not turn OSM user contributions into independently surveyed truth.
Requires preexisting audited Stage 8 Texture2D assets, no downloads.
"""
import unreal
A=unreal.AssetToolsHelpers.get_asset_tools()
E=unreal.MaterialEditingLibrary
DIR="/Game/Materials"
TEX="/Game/Textures/CC0"
SPEC=[
 ("M_OSMTaggedFacade","beige_wall_001",0.02),
 ("M_OSMTaggedRoof","roof_tiles",0.0),
]
for name, prefix, metallic in SPEC:
 dest=DIR+"/"+name
 if unreal.EditorAssetLibrary.does_asset_exist(dest):
  raise FileExistsError("Refusing to overwrite an existing tagged material: "+dest)
 diffuse=unreal.EditorAssetLibrary.load_asset(TEX+"/T_"+prefix+"_diff")
 rough=unreal.EditorAssetLibrary.load_asset(TEX+"/T_"+prefix+"_rough")
 normal=unreal.EditorAssetLibrary.load_asset(TEX+"/T_"+prefix+"_nor_dx")
 for item in (diffuse,rough,normal):
  if not isinstance(item,unreal.Texture2D):
   raise RuntimeError("Stage8 PBR source Texture2D is missing")
 mat=A.create_asset(name,DIR,unreal.Material,unreal.MaterialFactoryNew())
 if not isinstance(mat,unreal.Material):
  raise RuntimeError("Unable to create "+dest)
 mat.set_editor_property("two_sided",False)
 color_sample=E.create_material_expression(mat,unreal.MaterialExpressionTextureSample,-670,-330)
 color_sample.set_editor_property("texture",diffuse)
 vertex=E.create_material_expression(mat,unreal.MaterialExpressionVertexColor,-670,-10)
 multiply=E.create_material_expression(mat,unreal.MaterialExpressionMultiply,-340,-180)
 if not E.connect_material_expressions(color_sample,"RGB",multiply,"A"):
  raise RuntimeError("Cannot connect CC0 texture to multiply")
 if not E.connect_material_expressions(vertex,"",multiply,"B"):
  raise RuntimeError("Cannot connect OSM tagged vertex RGB")
 if not E.connect_material_property(multiply,"",unreal.MaterialProperty.MP_BASE_COLOR):
  raise RuntimeError("Cannot connect tagged base color")
 rough_exp=E.create_material_expression(mat,unreal.MaterialExpressionTextureSample,-400,150)
 rough_exp.set_editor_property("texture",rough)
 E.connect_material_property(rough_exp,"R",unreal.MaterialProperty.MP_ROUGHNESS)
 normal_exp=E.create_material_expression(mat,unreal.MaterialExpressionTextureSample,-400,330)
 normal_exp.set_editor_property("texture",normal)
 E.connect_material_property(normal_exp,"RGB",unreal.MaterialProperty.MP_NORMAL)
 metal=E.create_material_expression(mat,unreal.MaterialExpressionScalarParameter,-400,510)
 metal.set_editor_property("parameter_name",unreal.Name("Metallic"))
 metal.set_editor_property("default_value",metallic)
 E.connect_material_property(metal,"",unreal.MaterialProperty.MP_METALLIC)
 issues=E.recompile_material(mat)
 if issues:
  raise RuntimeError("Unreal shader compilation error for "+dest+": "+str(issues))
 if not unreal.EditorAssetLibrary.save_loaded_asset(mat):
  raise RuntimeError("Failed saving "+dest)
 unreal.log("DYRAK_STAGE9_TAGGED_PBR_SUCCESS "+dest)
unreal.log("DYRAK_STAGE9_TAGGED_MATERIALS_2_PASS")
