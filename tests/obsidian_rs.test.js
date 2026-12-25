'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {pathToFileURL}=require('node:url');
const vendor=pathToFileURL(path.resolve(__dirname,'../node_modules/three/build/three.module.js')).href;
const source=(name)=>fs.readFileSync(require.resolve('../public/'+name),'utf8').replace("'/vendor/three.module.js'",JSON.stringify(vendor));
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const obsidianURL=data(source('obsidian_rs.js')),vortexURL=data(source('vortex_gt.js'));
function triangles(root){let n=0;root.traverse(o=>{if(o.isMesh)n+=(o.geometry.index?.count||o.geometry.attributes.position.count)/3;});return n;}

test('Obsidian RS is a distinct original raised rally silhouette with bounded LOD and four visual wheel groups',async()=>{
 const THREE=await import(vendor),m=await import(obsidianURL),vortex=await import(vortexURL);
 const counts=[],meshCounts=[],boundsList=[];
 for(const q of ['low','high','ultra']){
  const car=m.createObsidianRS({quality:q}),p=m.obsidianDetail({quality:q});assert.equal(car.userData.dyrakLod,q);assert.equal(car.userData.dyrakObsidian,true);
  const count=triangles(car);assert.ok(count>1000&&count<=p.maxTriangles,`${q}: ${count}`);counts.push(count);
  let meshes=0;car.traverse(o=>{if(o.isMesh){meshes++;assert.ok(o.material.isMeshStandardMaterial);assert.equal(o.material.map,null);assert.equal(o.castShadow,false);assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));assert.ok(o.geometry.attributes.normal.array.every(Number.isFinite));}});meshCounts.push(meshes);
  const size=new THREE.Box3().setFromObject(car).getSize(new THREE.Vector3());boundsList.push(size.toArray());
  const comparison=new THREE.Box3().setFromObject(vortex.createVortexGT({quality:q})).getSize(new THREE.Vector3());
  assert.ok(size.x<2.5&&size.z<5&&size.y<1.94);assert.ok(size.y>comparison.y+.18);
  assert.ok(car.getObjectByName('Angular rally body'));assert.ok(car.getObjectByName('Upright rally cabin'));assert.ok(car.getObjectByName('Rear mud flap'));assert.equal(!!car.getObjectByName('Roof scoop rib'),q==='ultra');
  for(const side of ['Left','Right'])for(const axle of ['Front','Rear']){
   const w=car.getObjectByName('Wheel'+side+axle);assert.ok(w?.isGroup);assert.equal(w.children.filter(o=>o.name==='Rally spoke').length,p.spokes);
  }
  assert.equal(triangles(m.createObsidianRS({quality:q})),count);
 }
 assert.ok(counts[0]<counts[1]&&counts[1]<counts[2]);assert.ok(meshCounts[0]<meshCounts[1]&&meshCounts[1]<meshCounts[2]);
 assert.equal(m.obsidianDetail({quality:'ultra',mobile:true}).lod,'low');assert.equal(triangles(m.createObsidianRS({quality:'ultra',mobile:true})),counts[0]);
 console.log('Obsidian RS LOD triangles',counts,'meshes',meshCounts,'bounds',boundsList);
});
test('Switch between original local visual models without fetching, preserving base and releasing obsolete resources',async()=>{
 const THREE=await import(vendor),m=await import(data(source('polyfork.js').replace("'/obsidian_rs.js'",JSON.stringify(obsidianURL)).replace("'/vortex_gt.js'",JSON.stringify(vortexURL))));
 const oldFetch=global.fetch;let requests=0;global.fetch=async()=>{requests++;throw Error('offline');};
 const status=[],skins=m.createPolyforkSkins(s=>status.push(s));
 const node=new THREE.Group(),original=new THREE.Group(),shadow=new THREE.Group();shadow.name='Soft vehicle contact shadow';node.add(original,shadow);node.position.set(1,2,3);
 try{
  await skins.select('dyrak-obsidian-rs');assert.match(status.at(-1),/Obsidian RS/);skins.apply(node);
  const overlay=node.userData.polyforkOverlay;assert.ok(overlay.getObjectByName('DYRAK Obsidian RS / original cosmetic'));assert.equal(original.visible,false);assert.equal(shadow.visible,true);
  const size=new THREE.Box3().setFromObject(overlay).getSize(new THREE.Vector3());assert.ok(size.x<=2.42001&&size.z<=4.72001&&size.y<=1.94001);
  const wheels=overlay.userData.dyrakWheelGroups;assert.equal(wheels.length,4);skins.animate(node,{speed:12,wheelAngle:.3},.05);assert.ok(wheels.every(w=>w.rotation.x<0));assert.ok(wheels.filter(w=>w.name.endsWith('Front')).every(w=>w.rotation.y>0));
  let disposed=0;overlay.traverse(o=>{if(o.isMesh)o.geometry.addEventListener('dispose',()=>disposed++);});
  await skins.select('dyrak-vortex-gt');assert.ok(disposed>0);skins.apply(node);assert.ok(node.userData.polyforkOverlay.getObjectByName('DYRAK Vortex GT / original cosmetic'));
  await skins.select('procedural');assert.equal(node.userData.polyforkOverlay,null);assert.equal(original.visible,true);assert.equal(shadow.visible,true);assert.deepEqual(node.position.toArray(),[1,2,3]);assert.equal(requests,0);
 }finally{global.fetch=oldFetch;}
});
