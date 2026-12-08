'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const car=JSON.parse(fs.readFileSync(path.join(root,
  'unreal/DyrakRacingUE/Content/Vehicles/CarConcept/carconcept_hierarchy.json'),'utf8'));
const cpp=fs.readFileSync(path.join(root,
  'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakCarConceptAssemblyActor.cpp'),'utf8');
const header=fs.readFileSync(path.join(root,
  'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakCarConceptAssemblyActor.h'),'utf8');
const sample=JSON.parse(require('node:child_process').execFileSync(process.execPath,[
  path.join(root,'unreal/tools/profile_carconcept_visibility.cjs')
],{encoding:'utf8'}));

test('Stage 4 keeps all 101 glTF transform nodes and all 97 mesh parts',()=>{
  assert.equal(car.nodes.length,101);
  assert.equal(car.nodes.filter(n=>n.asset).length,97);
  assert.equal(new Set(car.nodes.filter(n=>n.asset).map(n=>n.asset)).size,97);
  assert.match(cpp,/HierarchyNodeCount == 101 && LoadedMeshCount == 97/);
  assert.match(cpp,/NodeWorld\.Inverse\(\)/);
  assert.match(cpp,/SetupAttachment\(ParentSceneNode\)/);
});
test('only eight strictly enumerated microscopic details are distance-culling candidates',()=>{
  const names=sample.small_details;
  assert.equal(sample.small_cosmetic_component_count,8);
  assert.deepEqual(names.slice().sort(),[
    'BodyWindshieldWipers','BodyWindshieldWipersBase',
    'InteriorFloormats','InteriorPedalAccel','InteriorPedalAccelArm',
    'InteriorPedalBrake','InteriorPedalBrakeArm','InteriorSteeringEmblem'
  ].sort());
  assert.equal(sample.near_camera_20m_mesh_components,97);
  assert.equal(sample.distant_camera_60m_potential_mesh_components,89);
  assert.match(cpp,/ApprovedCosmeticCount != 8/);
  for(const name of names) assert.ok(cpp.includes('TEXT("'+name+'")'),name);
  assert.doesNotMatch(names.join(','),/Wheel(Front|Rear)|BodyDoor|InteriorSteeringWheel/);
});
test('native engine view cull only, no deletion or animation-physics modification',()=>{
  assert.match(cpp,/Visual->SetCullDistance\(SafeCullDistance\)/);
  assert.match(cpp,/if \(bEnableDistantCosmeticCull && IsTinyInteriorOrWiperDetail\(Spec.Name\)\)/);
  assert.match(header,/bEnableDistantCosmeticCull = true/);
  assert.match(header,/DistantCosmeticCullDistanceCm = 5000\.0f/);
  assert.match(cpp,/FMath::Clamp\(\s*DistantCosmeticCullDistanceCm, 1000\.0f, 100000\.0f\)/);
  assert.match(cpp,/SetCollisionEnabled\(ECollisionEnabled::NoCollision\)/);
  assert.match(cpp,/SetCanEverAffectNavigation\(false\)/);
  assert.doesNotMatch(cpp,/FHttpModule|WebSocket|ChaosVehicle|SetActorLocation|SetPhysicsLinearVelocity/);
  assert.ok(sample.scope.includes('NOT measured'));
});
test('opt-out restores full 97-part visual reference',()=>{
  assert.match(cpp,/if \(bEnableDistantCosmeticCull && IsTinyInteriorOrWiperDetail/);
  assert.match(header,/Set false for strict visual\/reference comparison/);
  assert.equal(sample.assets_modified,false);
  assert.equal(sample.physics_or_network_changed,false);
});
