"""Author one isolated native Unreal 5.9 Sofia drive QA level only.
Requires the verified Stage10 Sofia 1,119 source tiles and Stage11 compiled C++.
Does not alter existing maps, project GameMode or input config.
"""
import unreal
LEVEL="/Game/QA/SofiaNativeDrive_VisualOnly"
if unreal.EditorAssetLibrary.does_asset_exist(LEVEL):
 raise RuntimeError("Stage11 native-drive QA map already exists; no overwrite")
if not unreal.EditorLevelLibrary.new_level(LEVEL):
 raise RuntimeError("Could not create source-gated Sofia native driving QA map")
world=unreal.EditorLevelLibrary.get_editor_world()
if not world:
 raise RuntimeError("No editor world after new_level")
streamer_class=unreal.load_class(None,"/Script/DyrakRacingUE.DyrakSofiaVisualStreamer")
drive_class=unreal.load_class(None,"/Script/DyrakRacingUE.DyrakSofiaDriveSession")
if not streamer_class or not drive_class:
 raise RuntimeError("Stage11 compiled C++ Unreal classes missing")
streamer=unreal.EditorLevelLibrary.spawn_actor_from_class(
 streamer_class,unreal.Vector(-51200,-51200,0))
session=unreal.EditorLevelLibrary.spawn_actor_from_class(
 drive_class,unreal.Vector(-76800,-76800,0))
if not streamer or not session:
 raise RuntimeError("Could not place source-only streamer or standalone drive session")
streamer.set_actor_label("QA_Sofia_SourcePinned_1119Cells_CameraFollow")
session.set_actor_label("QA_Sofia_Standalone_W_S_A_D_Space_E_97MeshCar")
if not unreal.EditorLevelLibrary.save_current_level():
 raise RuntimeError("Unable to save native drive QA map")
unreal.log("DYRAK_SOFIA_STAGE11_NATIVE_DRIVE_QA_MAP_PASS "+LEVEL)
