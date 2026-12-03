'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const THREE=require('three');
const root=path.join(__dirname,'..');
function read(name){return fs.readFileSync(path.join(root,name),'utf8');}
async function carModule(){
 globalThis.__DYRAK_KHRONOS_THREE=THREE;
 const code=read('public/khronos_car.js')
  .replace("import * as THREE from '/vendor/three.module.js';",
    'const THREE=globalThis.__DYRAK_KHRONOS_THREE;');
 return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
async function skinsModule(){
 const code=read('public/polyfork.js').replace(
   "import * as THREE from '/vendor/three.module.js';",
   'const THREE=globalThis.__DYRAK_KHRONOS_THREE;');
 return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
test('Khronos Car Concept manifest requires exact upstream git blob, CC-BY and trademark notice',async()=>{
 const car=await carModule();
 assert.deepEqual(Object.keys(car.VARIANTS),['carmine','pearl','graphite']);
 const m={id:car.CAR_ID,path:'/assets/cars/CarConcept.glb',
  bytes:11778688,sha256:'a'.repeat(64),
  sourceGitBlob:'c0f38c989a78cc4ba63253b5338705e0afb0142f',
  author:'Eric Chadwick',license:'CC-BY-4.0',
  licenseUrl:'https://creativecommons.org/licenses/by/4.0/',trademarkNotice:true};
 assert.equal(car.verifyCarManifest(m),m);
 assert.throws(()=>car.verifyCarManifest({...m,license:'CC0-1.0'}));
 assert.throws(()=>car.verifyCarManifest({...m,sourceGitBlob:'a'.repeat(40)}));
 assert.throws(()=>car.verifyCarManifest({...m,path:'https://other.invalid/car.glb'}));
 assert.throws(()=>car.verifyCarManifest({...m,trademarkNotice:false}));
});
test('real official Khronos CarConcept GLB is imported, verified and contains three variants',async()=>{
 const file=path.join(root,'public','assets','cars','CarConcept.glb');
 const manifestFile=path.join(root,'public','assets','cars','carconcept-manifest.json');
 assert.ok(fs.existsSync(file),'CarConcept glb not imported into verified local game assets');
 const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
 const bytes=fs.readFileSync(file);
 const car=await carModule();
 const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
 const inspected=car.inspectCarConcept(buffer,manifest);
 assert.ok(inspected.triangles>0);
 assert.ok(inspected.triangles<=car.MAX_CAR_TRIANGLES);
 const names=inspected.document.extensions?.KHR_materials_variants?.variants?.map(x=>x.name)||[];
 for(const name of Object.values(car.VARIANTS))assert.ok(names.includes(name),name);
 const mapped=new Set();
 for(const mesh of inspected.document.meshes||[])
  for(const primitive of mesh.primitives||[])
   for(const mapping of primitive.extensions?.KHR_materials_variants?.mappings||[])
    for(const index of mapping.variants||[])mapped.add(index);
 for(const name of Object.values(car.VARIANTS))
  assert.ok(mapped.has(names.indexOf(name)),'missing material mapping: '+name);
 const {inspect}=await import('../scripts/verify_khronos_carconcept.mjs');
 const confirmed=await inspect({required:true});
 assert.equal(confirmed.installed,true);
 assert.equal(confirmed.sha256,manifest.sha256);
});
test('CarConcept added to manual-select visual garage without altering car collision or remote players',async()=>{
 const skins=await skinsModule();
 for(const id of ['khronos-concept-carmine','khronos-concept-pearl','khronos-concept-graphite'])
  assert.equal(skins.safeSkinId(id),id);
 assert.equal(skins.assetGlbUrl('khronos-concept-carmine'),null);
 assert.match(skins.assetPageUrl('khronos-concept-carmine'),/KhronosGroup/);
 const html=read('public/index.html');
 for(const id of ['khronos-concept-carmine','khronos-concept-pearl','khronos-concept-graphite'])
  assert.ok(html.includes('value="'+id+'"'));
 assert.match(html,/Creative|CC BY 4\.0/);
 assert.match(read('public/polyfork.js'),/import\('\/khronos_car\.js'\)/);
 assert.match(read('public/game.js'),/if\(car\.id===myId\)\s*\{\s*polyforkSkins\.apply\(node\);\s*polyforkSkins\.animate\(node,car,dt\);/);
 assert.doesNotMatch(read('src/osm/physics6dof.js'),/khronos_car|CarConcept/);
});
