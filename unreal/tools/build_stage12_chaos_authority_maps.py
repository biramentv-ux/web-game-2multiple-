"""Create two isolated native UE5.9 QA-only maps, fail-closed and no overwrite.
SofiaChaosContacts tests real Chaos rigid-body contact on source-matched road;
SofiaAuthorityBridge runs an input-only 10-client WS loopback server QA.
"""
import unreal
SCENES=[
 ("/Game/QA/SofiaChaosContacts_VisualOnly",
  "/Script/DyrakRacingUE.DyrakChaosCollisionQA",
  "QA_Chaos_RigidBody_RealRoadSource_BarrierNotProduction"),
 ("/Game/QA/SofiaAuthorityBridge_VisualOnly",
  "/Script/DyrakRacingUE.DyrakAuthorityBridgeQA",
  "QA_ExistingAuthoritativeNodeWS_10Clients_InputOnly"),
]
for level,actor_path,label in SCENES:
 if unreal.EditorAssetLibrary.does_asset_exist(level):
  raise RuntimeError("Refusing to overwrite "+level)
 klass=unreal.load_class(None,actor_path)
 if not klass:
  raise RuntimeError("Unreal native C++ class missing: "+actor_path)
 if not unreal.EditorLevelLibrary.new_level(level):
  raise RuntimeError("Could not create source-gated "+level)
 actor=unreal.EditorLevelLibrary.spawn_actor_from_class(klass,unreal.Vector(0,0,0))
 if not actor:
  raise RuntimeError("Could not instantiate QA scene "+label)
 actor.set_actor_label(label)
 if not unreal.EditorLevelLibrary.save_current_level():
  raise RuntimeError("Could not save real native .umap "+level)
 unreal.log("DYRAK_STAGE12_REAL_UE_QA_MAP_READY "+level)
unreal.log("DYRAK_STAGE12_BOTH_REAL_QA_MAPS_PASS")
