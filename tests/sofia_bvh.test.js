'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const THREE=require('three');
const root=path.join(__dirname,'..');
function code(name){return fs.readFileSync(path.join(root,'public',name),'utf8');}
async function loadPolicy(){
 return import('data:text/javascript;base64,'+
  Buffer.from(code('sofia_bvh_policy.js')).toString('base64'));
}
async function loadBvhManager(policy,lib){
 globalThis.__DYRAK_BVH_THREE=THREE;
 globalThis.__DYRAK_BVH_POLICY=policy;
 globalThis.__DYRAK_BVH_LIB=lib;
 const source=code('sofia_bvh.js')
  .replace("import * as THREE from '/vendor/three.module.js';",
    'const THREE=globalThis.__DYRAK_BVH_THREE;')
  .replace("import {shouldIndexOsmMesh,cameraClearance} from '/sofia_bvh_policy.js';",
    'const {shouldIndexOsmMesh,cameraClearance}=globalThis.__DYRAK_BVH_POLICY;')
  .replace("import('/vendor/three-mesh-bvh.module.js')",
    'Promise.resolve(globalThis.__DYRAK_BVH_LIB)');
 return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
test('desktop BVH policy is bounded; mobile and low/medium never create visual BVHs',async()=>{
 const {shouldIndexOsmMesh,cameraClearance}=await loadPolicy();
 assert.equal(shouldIndexOsmMesh({quality:'high',mobile:false,triangles:4500,limit:8}),true);
 assert.equal(shouldIndexOsmMesh({quality:'ultra',mobile:true,triangles:4500,limit:8}),false);
 assert.equal(shouldIndexOsmMesh({quality:'medium',mobile:false,triangles:4500,limit:8}),false);
 assert.equal(shouldIndexOsmMesh({quality:'high',triangles:90000,limit:8}),false);
 assert.equal(shouldIndexOsmMesh({quality:'high',triangles:500,limit:0}),false);
 assert.equal(cameraClearance(4,8),3.3);
 assert.equal(cameraClearance(null,8),1.7); // null represents zero-length hit, clamped
 assert.equal(cameraClearance(Infinity,8),null);
 assert.equal(cameraClearance(9,8),null);
});
test('BVH raycasts hit identical static triangles and released tiles do not retain trees',async()=>{
 const policy=await loadPolicy(),lib=await import('three-mesh-bvh');
 const {createSofiaBvh}=await loadBvhManager(policy,lib);
 const geometry=new THREE.PlaneGeometry(20,20,50,50);
 const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
 mesh.name='OSM building footprints';
 const group=new THREE.Group(),parent=new THREE.Group();
 group.add(mesh);parent.add(group);
 const ray=new THREE.Raycaster(new THREE.Vector3(0,0,4),new THREE.Vector3(0,0,-1),.01,8);
 const original=ray.intersectObject(mesh)[0];
 assert.ok(original);
 const manager=createSofiaBvh({quality:'high',mobile:false});
 manager.track(group);
 await new Promise(resolve=>setTimeout(resolve,240));
 assert.equal(manager.indexedMeshes,1);
 assert.ok(geometry.boundsTree);
 const next=ray.intersectObject(mesh)[0];
 assert.ok(next);
 assert.ok(Math.abs(next.distance-original.distance)<1e-8);
 assert.ok(Math.abs(manager.obstructionDistance(
   new THREE.Vector3(0,0,4),new THREE.Vector3(0,0,-4))-3.3)<1e-6);
 manager.forget(group);
 assert.equal(manager.indexedMeshes,0);
 assert.equal(geometry.boundsTree,undefined);
 assert.ok(Math.abs(ray.intersectObject(mesh)[0].distance-original.distance)<1e-8);
 manager.dispose();
 assert.equal(manager.enabled,false);
 geometry.dispose();mesh.material.dispose();
});
test('BVH is strictly cosmetic and preserves existing authoritative vehicle simulator',()=>{
 const game=code('game.js'),osm=code('osm_world.js');
 assert.match(osm,/staticBvh\?\.track\(group\)/);
 assert.match(osm,/staticBvh\?\.forget\(group\)/);
 assert.match(game,/osmCameraObstructionDistance\(focus,desired\)/);
 assert.match(game,/cameraMode!==2/);
 assert.doesNotMatch(fs.readFileSync(path.join(root,'src','vehicle_engine.js'),'utf8'),/three-mesh-bvh/);
 assert.doesNotMatch(fs.readFileSync(path.join(root,'src','osm','physics6dof.js'),'utf8'),/three-mesh-bvh/);
});
