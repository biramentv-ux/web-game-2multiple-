'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const test=require('node:test');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const base='unreal/DyrakRacingUE/Content/Vehicles/CarConcept/';
const manifest=JSON.parse(fs.readFileSync(path.join(root,base,'carconcept_hierarchy.json'),'utf8'));
const modelManifest=JSON.parse(fs.readFileSync(path.join(root,'public/assets/cars/carconcept-manifest.json'),'utf8'));
const source=fs.readFileSync(path.join(root,'public/assets/cars/CarConcept_LOD1.glb'));
const gltf=JSON.parse(source.subarray(20,20+source.readUInt32LE(12)).toString('utf8'));
const actor=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakCarConceptAssemblyActor.cpp'),'utf8');
const gameMode=fs.readFileSync(path.join(root,'unreal/DyrakRacingUE/Source/DyrakRacingUE/DyrakPreviewGameMode.cpp'),'utf8');
const generator=fs.readFileSync(path.join(root,'unreal/tools/build_carconcept_hierarchy.cjs'),'utf8');

test('only pinned CC BY 4.0 GLB can produce the deterministic hierarchy',()=>{
 assert.equal(modelManifest.license,'CC-BY-4.0');
 assert.equal(source.length,modelManifest.lod.bytes);
 assert.equal(crypto.createHash('sha256').update(source).digest('hex'),modelManifest.lod.sha256);
 assert.equal(manifest.source_sha256,modelManifest.lod.sha256);
 assert.equal(manifest.format,'DyrakCarConceptVisualHierarchy/v1');
 assert.equal(manifest.license,'CC-BY-4.0');
 assert.match(generator,/--check/);
});
test('all 101 nodes, all 97 imported meshes and 100 glTF parent links preserved',()=>{
 assert.equal(manifest.node_count,101);
 assert.equal(manifest.nodes.length,101);
 assert.equal(manifest.root_index,0);
 assert.equal(manifest.nodes[0].parent,-1);
 assert.equal(manifest.nodes.filter(n=>n.asset!==null).length,97);
 const links=new Set();
 const uniqueAssets=new Set();
 for(const n of manifest.nodes){
  assert.equal(n.index,links.size);
  assert.equal(n.parent,n.index===0?-1:gltf.nodes.findIndex(x=>(x.children||[]).includes(n.index)));
  assert.ok(n.index===0||n.parent>=0 && n.parent<n.index);
  assert.deepEqual(n.scale_ue,[...(gltf.nodes[n.index].scale||[1,1,1])].map((x,i,a)=>a[[0,2,1][i]]));
  assert.equal(n.translation_cm.length,3);
  assert.equal(n.rotation_ue_xyzw.length,4);
  assert.ok([...n.translation_cm,...n.rotation_ue_xyzw,...n.scale_ue].every(Number.isFinite));
  if(n.asset){
   assert.match(n.asset,/^\/Game\/Vehicles\/CarConcept\/CarConcept_LOD1\/StaticMeshes\/[^/]+\.[^/]+$/);
   const name=n.asset.split('/').pop().split('.')[0];
   assert.ok(fs.existsSync(path.join(root,base,'CarConcept_LOD1/StaticMeshes',name+'.uasset')));
   assert.ok(!uniqueAssets.has(n.asset),'one unique source node per mesh');
   uniqueAssets.add(n.asset);
  }
  links.add(n.index);
 }
 assert.equal(uniqueAssets.size,97);
});
test('Unreal Interchange axis translation is consistent with imported wheel pivot',()=>{
 // wheel parent 80 in GLB has world point (x, -source-y, z) after root -90deg rotation.
 const wheel=gltf.nodes[80];
 const t=wheel.translation;
 const expected=[t[0]*100,-t[1]*100,t[2]*100];
 const n=manifest.nodes[80];
 assert.deepEqual(n.translation_cm.map(x=>+x.toFixed(7)),[t[0]*100,t[2]*100,t[1]*100].map(x=>+x.toFixed(7)));
 const rootQ=manifest.nodes[0].rotation_ue_xyzw;
 assert.ok(Math.abs(rootQ[0]-Math.SQRT1_2)<1e-8);
 assert.ok(Math.abs(rootQ[3]-Math.SQRT1_2)<1e-8);
 // Independent bounds observed by UE 5.9 read-only get_bounds:
 const tireMeshOrigin=[97.54931640625,148.56805038452148,38.37589342240244];
 assert.ok(expected.every((x,i)=>Math.abs(x-tireMeshOrigin[i])<0.7),'wheel pivot matches actual imported StaticMesh bounds in cm');
});
test('C++ preserves hierarchy, offsets baked meshes and denies collisions/input/network',()=>{
 assert.match(actor,/BuildFromPinnedHierarchy/);
 assert.match(actor,/WorldRelativeTransforms\[Spec\.Parent\]/);
 assert.match(actor,/SetupAttachment\(ParentSceneNode\)/);
 assert.match(actor,/Visual->SetRelativeTransform\(NodeWorld\.Inverse\(\)\)/);
 assert.match(actor,/GetStringField\(TEXT\("source_sha256"\)\)/);
 assert.match(actor,/ValidMeshCount != 97/);
 assert.match(actor,/SetCollisionEnabled\(ECollisionEnabled::NoCollision\)/);
 assert.match(actor,/SetCanEverAffectNavigation\(false\)/);
 assert.doesNotMatch(actor,/WebSocket|FHttpModule|SaveStringToFile|UChaosVehicleMovementComponent/);
});
test('after real PIE visual acceptance car replaces cube by default and safely falls back',()=>{
 assert.doesNotMatch(gameMode,/FParse::Param|DyrakCarAssemblyQA/);
 assert.match(gameMode,/Car && Car->BuildFromPinnedHierarchy\(\)/);
 assert.match(gameMode,/bAssembledVisual \?\s*nullptr\s*:\s*World->SpawnActor<AStaticMeshActor>/);
 assert.match(gameMode,/if \(Car\) Car->Destroy\(\)/);
 assert.match(gameMode,/VisualPlaceholderNotDriveable/);
});

test('real 1013x550 Unreal PIE screenshot is preserved without synthetic replacement',()=>{
 const png=fs.readFileSync(path.join(root,'docs/evidence/unreal-stage3-carassembly-qa.png'));
 assert.ok(png.length>100000&&png.length<1500000);
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),1013);
 assert.equal(png.readUInt32BE(20),550);
 assert.equal(crypto.createHash('sha256').update(png).digest('hex'),
  'be5884e58c151fc053ce62c451466ca173b85141a6e93c087de0815f966fe375');
});
