'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const os=require('node:os');
const root=path.join(__dirname,'..');
const base=path.join(root,'public','assets','vehicles3d');
const ids=['street-fox','iron-v8','aero-r'];
test('GLB assets: nine SHA-256 verified meshes, three LODs per original car',async()=>{
 const {verifyGarage3D}=await import('../scripts/verify_garage_3d.mjs');
 assert.deepEqual(await verifyGarage3D(),{vehicles:3,lods:9});
});
test('GLB files can be parsed independently by glTF-Transform',async()=>{
 const {NodeIO}=await import('@gltf-transform/core');
 const {inspectGarageGLB}=await import('../scripts/verify_garage_3d.mjs');
 for(const id of ids)for(const lod of ['low','high','ultra']){
   const buf=await fs.readFile(path.join(base,id+'-'+lod+'.glb'));
   const info=inspectGarageGLB(buf,{id,lod});
   const doc=await new NodeIO().readBinary(new Uint8Array(buf));
   assert.ok(doc.getRoot().listMeshes().length>20);
   assert.ok(info.triangles>=250);
   const names=doc.getRoot().listNodes().map(x=>x.getName());
   assert.ok(names.includes('WheelLeftFront'));
   assert.ok(names.includes('WheelRightRear'));
   const textures=doc.getRoot().listTextures();
   assert.equal(textures.length,lod==='low'?2:4);
   assert.equal(info.textures,textures.length);
   for(const texture of textures){
     assert.equal(texture.getMimeType(),'image/png');
     const image=texture.getImage();
     assert.ok(image?.byteLength>1000);
     const dimension=lod==='low'?128:
       texture.getName().endsWith('_paintAlbedo')||texture.getName().endsWith('_metallicRoughness')?
         (lod==='ultra'?2048:1024):(lod==='ultra'?1024:512);
     assert.equal(new DataView(image.buffer,image.byteOffset,image.byteLength).getUint32(16),dimension);
   }
   const paint=doc.getRoot().listMaterials().find(m=>m.getName()==='DYRAK_Studio_Paint');
   assert.ok(paint?.getBaseColorTexture());
   assert.ok(paint?.getMetallicRoughnessTexture());
   if(lod!=='low'){
     assert.ok(paint.getNormalTexture());
     for(const feature of ['SeatCushionLeft','SeatCushionRight','Dashboard','SteeringWheel','DigitalCluster'])
       assert.ok(names.includes(feature),'missing high LOD cockpit: '+feature);
   }else{
     assert.ok(!names.includes('SeatCushionLeft'));
     assert.equal(paint.getNormalTexture(),null);
   }
 }
});
test('GLB files reject corrupted magic, length and unknown embedded scene',async()=>{
 const {inspectGarageGLB}=await import('../scripts/verify_garage_3d.mjs');
 const original=await fs.readFile(path.join(base,'street-fox-low.glb'));
 const ok=()=>inspectGarageGLB(Buffer.from(original),{id:'street-fox',lod:'low'});
 assert.ok(ok().triangles>250);
 for(const offset of [0,4,8,16]){
   const corrupted=Buffer.from(original);corrupted.writeUInt32LE(0,offset);
   assert.throws(()=>inspectGarageGLB(corrupted,{id:'street-fox',lod:'low'}),/GLB/);
 }
 assert.throws(()=>inspectGarageGLB(original,{id:'iron-v8',lod:'low'}),/Missing native/);
 const corrupted=Buffer.from(original);
 const jsonLength=corrupted.readUInt32LE(12);
 const json=JSON.parse(corrupted.subarray(20,20+jsonLength).toString('utf8'));
 const binStart=20+jsonLength+8;
 const pngView=json.bufferViews[json.images[0].bufferView];
 corrupted[binStart+(pngView.byteOffset||0)]=0;
 assert.throws(()=>inspectGarageGLB(corrupted,{id:'street-fox',lod:'low'}),/PNG/);
});
test('manifest hash prevents tampered models, and LODs are tied to the SVG source',async()=>{
 const {verifyGarage3D}=await import('../scripts/verify_garage_3d.mjs');
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'dyrak-3d-'));
 try{
   await fs.cp(base,temp,{recursive:true});
   const orig=await fs.readFile(path.join(temp,'iron-v8-low.glb'));
   orig[orig.length-5]^=1;
   await fs.writeFile(path.join(temp,'iron-v8-low.glb'),orig);
   await assert.rejects(verifyGarage3D({directory:temp}),/hash\/triangles/);
 }finally{await fs.rm(temp,{recursive:true,force:true});}
});
test('browser lookup rejects unexpected remote URLs and has bounded mobile LOD',async()=>{
 const text=await fs.readFile(path.join(root,'public','garage_3d.js'),'utf8');
 const {choose3DQuality,checkGarage3DManifest,inspectGarageGLB}=await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
 const m=JSON.parse(await fs.readFile(path.join(base,'manifest.json'),'utf8'));
 assert.equal(choose3DQuality({mobile:true,quality:'ultra'}),'low');
 assert.equal(choose3DQuality({mobile:false,quality:'high'}),'high');
 assert.equal(choose3DQuality({mobile:false,quality:'ultra'}),'ultra');
 assert.equal(choose3DQuality({mobile:true,quality:'ultra'}),'low');
 assert.equal(choose3DQuality({quality:'medium'}),'low');
 assert.equal(Object.keys(checkGarage3DManifest(m)).length,3);
 m.vehicles['aero-r'].lods.high.src='https://invalid.invalid/attack.glb';
 assert.throws(()=>checkGarage3DManifest(m),/GLB манифест/);
 const buf=await fs.readFile(path.join(base,'aero-r-low.glb'));
 assert.ok(inspectGarageGLB(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),{id:'aero-r',lod:'low'}).nodes?.length>20);
});
test('racing, garage UI and Pages build reference the native GLB loader and animations',async()=>{
 const read=p=>fs.readFile(path.join(root,p),'utf8');
 const [html,game,polyfork,viewer,build,native]=await Promise.all(
  ['public/index.html','public/game.js','public/polyfork.js','public/garage_3d_preview.js',
   'scripts/build_github_pages.mjs','scripts/build_native.mjs'].map(read));
 assert.match(html,/id="garage-3d-toggle"/);
 assert.match(html,/id="garage-3d-canvas"/);
 for(const id of ids)assert.ok(html.includes('value="dyrak-'+id+'-3d"'));
 assert.match(game,/createGarage3DPreview\(\)/);
 assert.match(game,/polyforkSkins\.animate\(node,car,dt\)/);
 assert.match(polyfork,/source:'dyrak3d'/);
 assert.match(viewer,/loadNativeGarageCar/);
 assert.match(viewer,/createGarageStudioReflections/);
 const reflection=await read('public/garage_reflections.js');
 assert.match(reflection,/SpotLight/);
 assert.match(reflection,/castShadow=false/);
 assert.match(build,/verifyGarage3D\(\)/);
 assert.match(native,/verifyGarage3D\(\)/);
});
