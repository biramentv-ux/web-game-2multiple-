#!/usr/bin/env node
'use strict';
// Static *potential* component visibility analysis, not a GPU draw-call benchmark.
// This intentionally does NOT load Unreal, modify assets, or infer FPS.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const manifest=JSON.parse(fs.readFileSync(path.join(root,
  'unreal/DyrakRacingUE/Content/Vehicles/CarConcept/carconcept_hierarchy.json'),'utf8'));
const keepDistant=new Set([
  'BodyWindshieldWipers','BodyWindshieldWipersBase',
  'InteriorFloormats','InteriorPedalAccel','InteriorPedalAccelArm',
  'InteriorPedalBrake','InteriorPedalBrakeArm','InteriorSteeringEmblem'
]);
const meshes=manifest.nodes.filter(n=>n.asset);
assert.equal(manifest.nodes.length,101);
assert.equal(meshes.length,97);
const tiny=meshes.filter(n=>keepDistant.has(n.name));
assert.equal(tiny.length,8);
assert.equal(new Set(tiny.map(n=>n.name)).size,8);
for(const n of meshes) assert.ok(!n.name.startsWith('Wheel')||!keepDistant.has(n.name));
const maxDistM=50; // must stay in sync with C++ preview property default
const result={
  scope:'visual-only theoretical component visibility; NOT measured draw calls or FPS',
  original_mesh_components:97,
  original_transform_nodes:101,
  small_cosmetic_component_count:tiny.length,
  small_details:tiny.map(n=>n.name),
  near_camera_20m_mesh_components:97,
  distant_camera_60m_potential_mesh_components:97-tiny.length,
  approved_culling_distance_m:maxDistM,
  assets_modified:false,
  materials_changed:false,
  physics_or_network_changed:false,
  reminder:'Actual GPU draw calls and frame times must be measured independently in UE on an idle GPU'
};
console.log(JSON.stringify(result,null,2));
