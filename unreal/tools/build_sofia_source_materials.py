"""Build three source-material-category-only preview Unreal PBR materials.
No photographs of individual buildings, no claimed cadastral fidelity.
All source OSM RGB vertex colours are kept; this is a rendering prototype.
Existing packages must never be overwritten.
"""
import unreal
TOOLS=unreal.AssetToolsHelpers.get_asset_tools()
E=unreal.MaterialEditingLibrary
DIR="/Game/Materials"
SPECS=[
 ("M_OSMSourceGlass", (0.13,0.28,0.35), 0.08,0.12,0.72),
 ("M_OSMSourceConcrete",(0.47,0.46,0.43), 0.90,0.0,0.35),
 ("M_OSMSourceMetal", (0.36,0.37,0.39), 0.33,0.88,0.51)
]
for name,(r,g,b),rough,metal,spec in SPECS:
 path=DIR+"/"+name
 if unreal.EditorAssetLibrary.does_asset_exist(path):
  raise RuntimeError("Refusing overwrite source category material "+path)
 mat=TOOLS.create_asset(name,DIR,unreal.Material,unreal.MaterialFactoryNew())
 if not isinstance(mat,unreal.Material):
  raise RuntimeError("Failed to create "+path)
 base=E.create_material_expression(mat,unreal.MaterialExpressionVectorParameter,-700,-140)
 base.set_editor_property("parameter_name",unreal.Name("ApproximateSourceCategoryColour"))
 base.set_editor_property("default_value",unreal.LinearColor(r,g,b,1.0))
 vcolor=E.create_material_expression(mat,unreal.MaterialExpressionVertexColor,-700,80)
 mul=E.create_material_expression(mat,unreal.MaterialExpressionMultiply,-320,-30)
 if not E.connect_material_expressions(base,"RGB",mul,"A"):
  raise RuntimeError("Cannot connect base colour")
 if not E.connect_material_expressions(vcolor,"",mul,"B"):
  raise RuntimeError("Cannot connect original OSM RGB")
 if not E.connect_material_property(mul,"",unreal.MaterialProperty.MP_BASE_COLOR):
  raise RuntimeError("Cannot connect base")
 for target,label,value,y in [
  (unreal.MaterialProperty.MP_ROUGHNESS,"ApproximateRoughness",rough,220),
  (unreal.MaterialProperty.MP_METALLIC,"ApproximateMetallic",metal,400),
  (unreal.MaterialProperty.MP_SPECULAR,"ApproximateSpecular",spec,580)]:
  node=E.create_material_expression(mat,unreal.MaterialExpressionScalarParameter,-430,y)
  node.set_editor_property("parameter_name",unreal.Name(label))
  node.set_editor_property("default_value",value)
  if not E.connect_material_property(node,"",target):
   raise RuntimeError("Cannot connect "+label)
 error=E.recompile_material(mat)
 if error:
  raise RuntimeError("PBR material shader compilation: "+str(error))
 if not unreal.EditorAssetLibrary.save_loaded_asset(mat):
  raise RuntimeError("Unable to save "+path)
 unreal.log("DYRAK_SOFIA_STAGE11_SOURCE_CATEGORY_PBR_READY "+path)
unreal.log("DYRAK_SOFIA_STAGE11_SOURCE_MATERIALS_3_PASS")
