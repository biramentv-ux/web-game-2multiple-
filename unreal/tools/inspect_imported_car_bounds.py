"""Read-only mesh bounds QA for imported CarConcept assets, no writes to Content."""
import unreal, json, os
base="/Game/Vehicles/CarConcept/CarConcept_LOD1/StaticMeshes"
names=["BodyUnderside","BodyWindshield","BodyWindshieldWipers","Engine","BodyDoorLColor1","WheelFrontLRim","BodyHood","CarConcept_LOD1_node_84"]
report=[]
for name in names:
    path=f"{base}/{name}.{name}"
    a=unreal.EditorAssetLibrary.load_asset(path)
    if not a:
        report.append({"name":name,"loaded":False})
        continue
    rec={"name":name,"loaded":True,"type":a.get_class().get_name()}
    try:
        box=a.get_bounds()
        rec["origin"]=[float(box.origin.x),float(box.origin.y),float(box.origin.z)]
        rec["extent"]=[float(box.box_extent.x),float(box.box_extent.y),float(box.box_extent.z)]
    except Exception as e:
        rec["bounds_error"]=type(e).__name__
        try:
            mn=a.get_bounding_box()
            rec["bounding_box"]=str(mn)[:200]
        except Exception as err:
            rec["bounding_error"]=type(err).__name__
    report.append(rec)
dest=os.path.join(unreal.Paths.project_saved_dir(),"QA","car_mesh_bounds.json")
os.makedirs(os.path.dirname(dest),exist_ok=True)
with open(dest,"w",encoding="utf-8") as f:json.dump(report,f,indent=2)
unreal.log("DYRAK_BOUNDS_REPORT_WRITTEN="+str(len(report)))
