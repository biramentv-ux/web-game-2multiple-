'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const vendor=pathToFileURL(path.resolve(__dirname,'../node_modules/three/build/three.module.js')).href;
const source=(name)=>fs.readFileSync(require.resolve('../public/'+name),'utf8').replace("'/vendor/three.module.js'",JSON.stringify(vendor));
const data=(s)=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const vortexURL=data(source('vortex_gt.js'));
async function geometry(){return import(vortexURL);}
function triangles(root){
 let count=0;root.traverse(o=>{if(o.isMesh)count+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});return count;
}
test('first-party Vortex GT is a bounded distinct sculpted 3D design, with deterministic LOD and four wheel pivots',async()=>{
 const THREE=await import(vendor),m=await geometry();
 const totals=[],meshes=[],sizes=[];
 for(const q of ['low','high','ultra']){
   const car=m.createVortexGT({quality:q}),p=m.vortexDetail({quality:q});
   assert.equal(car.userData.dyrakLod,q);assert.equal(car.userData.dyrakVortex,true);
   const count=triangles(car);assert.ok(count>200&&count<=p.maxTriangles,`${q}: ${count}`);totals.push(count);
   let meshCount=0;car.traverse(o=>{if(o.isMesh){
     meshCount++;assert.ok(o.material.isMeshStandardMaterial);assert.equal(o.material.map,null);
     assert.equal(o.castShadow,false);assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));
     assert.ok(o.geometry.attributes.normal.array.every(Number.isFinite));
   }});meshes.push(meshCount);
   const bounds=new THREE.Box3().setFromObject(car),size=bounds.getSize(new THREE.Vector3());
   assert.ok(size.x<2.5&&size.z<5&&size.y<1.6);sizes.push(size.toArray());
   const body=car.getObjectByName('Sculpted Vortex GT body'),canopy=car.getObjectByName('Swept panoramic canopy');
   assert.ok(body.geometry.attributes.position.count>100);assert.ok(canopy.geometry.attributes.position.count>60);
   // Front and rear wheel groups are centered at fixed independent visual pivots.
   for(const side of ['Left','Right'])for(const axle of ['Front','Rear']){
     const wheel=car.getObjectByName('Wheel'+side+axle);
     assert.ok(wheel?.isGroup);assert.equal(wheel.position.x,side==='Left'?-.99:.99);
     assert.equal(wheel.position.z,axle==='Front'?1.43:-1.45);
     assert.equal(wheel.children.filter(o=>o.name==='Directional spoke').length,p.spokes);
   }
   assert.equal(!!car.getObjectByName('Diffuser vane'),q==='ultra');
   assert.equal(!!car.getObjectByName('Mirror'),q!=='low');
 }
 assert.ok(totals[0]<totals[1]&&totals[1]<totals[2]);assert.ok(meshes[0]<meshes[1]&&meshes[1]<meshes[2]);
 assert.equal(m.vortexDetail({quality:'ultra',mobile:true}).lod,'low');
 assert.equal(triangles(m.createVortexGT({quality:'ultra',mobile:true})),totals[0]);
 assert.equal(m.vortexDetail({quality:'auto'}).lod,'low');
 console.log('Vortex GT LOD triangles',totals,'meshes',meshes,'bounds',sizes);
});
test('Vortex selectable visual overlay uses no remote fetch, preserves original node and rotates wheels only',async()=>{
 const THREE=await import(vendor);
 const code=source('polyfork.js').replace("'/vortex_gt.js'",JSON.stringify(vortexURL));
 const m=await import(data(code));
 const origFetch=global.fetch;
 let requests=0;global.fetch=async()=>{requests++;throw Error('offline');};
 try{
   const status=[],skins=m.createPolyforkSkins(s=>status.push(s));
   const node=new THREE.Group(),original=new THREE.Group(),shadow=new THREE.Group();
   shadow.name='Soft vehicle contact shadow';node.add(original,shadow);node.position.set(13,1,7);
   await skins.select('dyrak-vortex-gt');
   assert.equal(skins.selected,'dyrak-vortex-gt');assert.equal(requests,0);assert.match(status.at(-1),/Vortex GT/);
   skins.apply(node);
   const overlay=node.userData.polyforkOverlay;assert.ok(overlay?.isGroup);
   assert.equal(original.visible,false);assert.equal(shadow.visible,true);
   assert.equal(overlay.userData.dyrakWheelGroups.length,4);
   const size=new THREE.Box3().setFromObject(overlay).getSize(new THREE.Vector3());
   assert.ok(size.x<=2.42001&&size.z<=4.72001&&size.y<=1.94001);
   const wheels=overlay.userData.dyrakWheelGroups;
   skins.animate(node,{speed:12,wheelAngle:.3},.05);
   assert.ok(wheels.every(w=>w.rotation.x<0));
   assert.ok(wheels.filter(w=>w.name.endsWith('Front')).every(w=>w.rotation.y>0));
   assert.ok(wheels.filter(w=>w.name.endsWith('Rear')).every(w=>w.rotation.y===0));
   assert.deepEqual(node.position.toArray(),[13,1,7]);
   let disposed=0;overlay.traverse(o=>{if(o.isMesh)o.geometry.addEventListener('dispose',()=>disposed++);});
   await skins.select('procedural');
   assert.equal(node.userData.polyforkOverlay,null);assert.equal(original.visible,true);assert.equal(shadow.visible,true);
   assert.ok(disposed>0);assert.equal(requests,0);
 }finally{global.fetch=origFetch;}
});
