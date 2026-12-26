'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const THREE=require('three');
const source=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const strip=file=>source(file).replace(/^import .*;$/gm,'');
const moduleText=s=>import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
globalThis.__STATIC_THREE=THREE;
const three='const THREE=globalThis.__STATIC_THREE;\n';
const names=['OSM building footprints','OSM footprint derived roof polygons / heights approximate',
 'Approximate architectural lintels and window sills','OSM wall approximate window panes'];
async function helpers(){
 globalThis.__STATIC_FACADE=await moduleText(three+strip('sofia_facade_pbr.js'));
 globalThis.__STATIC_ROOF=await moduleText(strip('sofia_roof_shapes.js'));
 globalThis.__STATIC_COLORS=await moduleText(strip('sofia_building_colors.js'));
 const prefix=three+'const {facadeMaterial,roofMaterial}=globalThis.__STATIC_FACADE;\n'+
  'const {roofPlan}=globalThis.__STATIC_ROOF;\nconst {buildingColors}=globalThis.__STATIC_COLORS;\n';
 const street=strip('sofia_streetscape.js');
 // Reference = exact pre-packing constructor; disable only five exact packing hooks.
 const hooks=street.match(/  if\(packBuildings\)packExactStaticTriangles\((?:geometry|geo)\);\n/g);
 assert.equal(hooks?.length,5);
 const original=street.replace(/  if\(packBuildings\)packExactStaticTriangles\((?:geometry|geo)\);\n/g,'');
 const [packed,baseline,world]=await Promise.all([
  moduleText(prefix+street),moduleText(prefix+original),
  moduleText(three+strip('osm_world.js')+'\nexport {surfaceGrid};')
 ]);
 return {packed,baseline,surfaceGrid:world.surfaceGrid};
}
function bytes(g){return Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)+(g.index?.array.byteLength||0);}
const bits=a=>new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length);
function equivalent(a,b,label){
 assert.deepEqual(Object.keys(a.attributes),Object.keys(b.attributes),label);
 assert.equal(a.index,null);
 const count=a.attributes.position.count;
 assert.equal(b.index?.count??b.attributes.position.count,count,label+' expanded vertex count');
 for(const [name,attr] of Object.entries(a.attributes)){
  const other=b.attributes[name],source=bits(attr),target=bits(other);
  assert.equal(attr.itemSize,other.itemSize,label+name);
  assert.equal(attr.normalized,other.normalized,label+name);
  for(let i=0;i<count;i++){
   const to=(b.index?b.index.array[i]:i)*attr.itemSize,from=i*attr.itemSize;
   for(let j=0;j<attr.itemSize;j++)if(source[from+j]!==target[to+j]){
    assert.fail(label+' '+name+' changed at expanded vertex '+i+':'+j);
   }
  }
 }
 a.computeBoundingBox();b.computeBoundingBox();a.computeBoundingSphere();b.computeBoundingSphere();
 assert.deepEqual(a.boundingBox,b.boundingBox,label+' bounds');
 assert.deepEqual(a.boundingSphere,b.boundingSphere,label+' sphere');
 assert.ok(bytes(b)<=bytes(a),label+' payload cannot increase');
}
const fake={cell:'0:0',streetscape:{buildings:[
 {id:'123456789',outline:[[0,0],[20,0],[20,12],[0,12]],height:14,roof:{shape:'gabled',height:2.2}},
 {id:'123456790',outline:[[24,8],[40,8],[40,20],[24,20]],height:11}
],trees:[],lamps:[]}};
function dispose(g){g.traverse(n=>n.geometry?.dispose());}
test('exact static triangle packing preserves full tuples, seams, -0, and ownership',async()=>{
 const {packed}=await helpers(),{packExactStaticTriangles}=packed;
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,1,1,0,0,0,0,1,1,0,0,1,0],3));
 geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,-0,0,1,1,0,1],2));
 geometry.setAttribute('normal',new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1,0,0,1,0,0,1,0,0,1],3));
 const original=geometry.clone(),copy=geometry.clone();
 assert.equal(packExactStaticTriangles(geometry),geometry);
 assert.equal(geometry.index.count,6);assert.equal(geometry.attributes.position.count,5,'UV sign seam retained');
 equivalent(original,geometry,'synthetic');
 assert.notEqual(copy.attributes.position.array.buffer,geometry.attributes.position.array.buffer);
 geometry.dispose();
 assert.deepEqual(copy.attributes.position.array,original.attributes.position.array);
 // Return unchanged when index overhead would increase payload.
 const noDuplicate=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
 const attr=noDuplicate.attributes.position;
 assert.equal(packExactStaticTriangles(noDuplicate),noDuplicate);assert.equal(noDuplicate.index,null);
 assert.equal(noDuplicate.attributes.position,attr);
 noDuplicate.addGroup(0,3,0);
 assert.equal(packExactStaticTriangles(noDuplicate).index,null,'grouped geometry bypassed');
 noDuplicate.dispose();original.dispose();copy.dispose();
});
test('large static triangle packing selects safe uint32 indices and bounds pathological work',async()=>{
 const {packed}=await helpers(),pack=packed.packExactStaticTriangles;
 const g=new THREE.BufferGeometry(),count=99999,unique=65538;
 const p=new Float32Array(count*3),uv=new Float32Array(count*2),n=new Float32Array(count*3);
 for(let i=0;i<count;i++){p[i*3]=i%unique;n[i*3+1]=1;}
 g.setAttribute('position',new THREE.BufferAttribute(p,3));
 g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
 g.setAttribute('normal',new THREE.BufferAttribute(n,3));
 const original=g.clone();pack(g);
 assert.ok(g.index.array instanceof Uint32Array);assert.equal(g.attributes.position.count,unique);
 assert.equal(g.index.array[65537],65537);assert.equal(g.index.array[65538],0);
 equivalent(original,g,'wide index');
 const tooLarge=new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(new Float32Array(120003*3),3));
 const attr=tooLarge.attributes.position;pack(tooLarge);
 assert.equal(tooLarge.index,null);assert.equal(tooLarge.attributes.position,attr);
 g.dispose();original.dispose();tooLarge.dispose();
});
test('all building meshes keep exact rendered triangles and mobile/low/medium fallback; visual raycasts agree',async()=>{
 const {packed,baseline}=await helpers();
 const {MeshBVH,acceleratedRaycast}=await import('three-mesh-bvh');
 const oldTile=JSON.stringify(fake);
 for(const options of [{quality:'low'},{quality:'medium'},{quality:'high',lowPower:true},{quality:'ultra',lowPower:true},{quality:'high'},{quality:'ultra'}]){
  const old=baseline.generateStreetFeatures(fake,()=>4,options),next=packed.generateStreetFeatures(fake,()=>4,options);
  assert.deepEqual(next.children.map(n=>n.name),old.children.map(n=>n.name));
  const high=!options.lowPower&&['high','ultra'].includes(options.quality);
  for(let i=0;i<old.children.length;i++){
   const a=old.children[i],b=next.children[i];
   equivalent(a.geometry,b.geometry,a.name);
   assert.equal(a.castShadow,b.castShadow);assert.equal(a.receiveShadow,b.receiveShadow);
   assert.equal(a.material.type,b.material.type);
   if(high)assert.ok(b.geometry.index,a.name+' packed');
   else assert.equal(b.geometry.index,null,a.name+' fallback unchanged');
  }
  if(high){
   const a=old.children.find(m=>m.name===names[0]),b=next.children.find(m=>m.name===names[0]);
   // Standard facade raycasts before and after pack, plus the same indirect
   // visual camera BVH algorithm, over several locations/directions.
   const rays=[
    [new THREE.Vector3(10,9,-10),new THREE.Vector3(0,0,1)],
    [new THREE.Vector3(-10,9,6),new THREE.Vector3(1,0,0)],
    [new THREE.Vector3(10,8,30),new THREE.Vector3(0,0,-1)],
    [new THREE.Vector3(40,8,14),new THREE.Vector3(-1,0,0)]
   ];
   const reference=rays.map(([o,d])=>new THREE.Raycaster(o,d,.01,100).intersectObject(a).map(h=>h.distance));
   assert.ok(reference.some(h=>h.length));
   for(let i=0;i<rays.length;i++){
    const [o,d]=rays[i];assert.deepEqual(new THREE.Raycaster(o,d,.01,100).intersectObject(b).map(h=>h.distance),reference[i]);
   }
   const exact=b.geometry.index.array.slice();
   b.geometry.boundsTree=new MeshBVH(b.geometry,{indirect:true,targetLeafSize:12});
   b.raycast=acceleratedRaycast;
   for(let i=0;i<rays.length;i++){
    const [o,d]=rays[i],ray=new THREE.Raycaster(o,d,.01,100);ray.firstHitOnly=true;
    const hit=ray.intersectObject(b)[0],expected=reference[i][0];
    assert.equal(hit?.distance,expected);
   }
   assert.deepEqual(b.geometry.index.array,exact,'indirect BVH preserves triangle order');
   delete b.geometry.boundsTree;
  }
  dispose(old);dispose(next);
 }
 assert.equal(JSON.stringify(fake),oldTile);
});
test('real Sofia and Plovdiv Center cells reduce static payload with bit-identical expanded vertices',async t=>{
 const {packed,baseline,surfaceGrid}=await helpers();
 const maps=require('../src/maps');
 for(const [id,city] of [['plovdiv-osm','plovdiv'],['sofia-osm','sofia']]){
  assert.ok(maps.MAPS[id],city+' verified map required');
  const world=require('../src/osm/'+city+'_world'),spawn=maps.spawnPosition(id,0,'Center');
  const cells=world.tileAround(spawn.x,spawn.z,1);
  assert.equal(cells.length,9);
  let before=0,after=0,triangles=0,packedMeshes=0,meshes=0;
  const byMesh=Object.fromEntries(names.map(n=>[n,{before:0,after:0,triangles:0,packed:0,meshes:0}]));
  for(const key of cells){
   const tile=world.tilePayload(key),saved=JSON.stringify(tile),surface=surfaceGrid(tile);assert.ok(surface);
   const options={quality:'ultra'};
   const old=baseline.generateStreetFeatures(tile,surface.height,options),next=packed.generateStreetFeatures(tile,surface.height,options);
   assert.deepEqual(old.children.map(n=>n.name),next.children.map(n=>n.name));
   for(const name of names){
    const a=old.children.find(m=>m.name===name),b=next.children.find(m=>m.name===name);
    assert.equal(Boolean(a),Boolean(b));if(!a)continue;
    equivalent(a.geometry,b.geometry,city+':'+key+':'+name);
    assert.equal(a.castShadow,b.castShadow);assert.equal(a.receiveShadow,b.receiveShadow);
    const oldBytes=bytes(a.geometry),newBytes=bytes(b.geometry),n=a.geometry.attributes.position.count/3;
    before+=oldBytes;after+=newBytes;triangles+=n;packedMeshes+=Number(Boolean(b.geometry.index));meshes++;
    const stat=byMesh[name];stat.before+=oldBytes;stat.after+=newBytes;stat.triangles+=n;stat.packed+=Number(Boolean(b.geometry.index));stat.meshes++;
   }
   assert.equal(JSON.stringify(tile),saved,'OSM source intact');
   surface.geo.dispose();dispose(old);dispose(next);
  }
  assert.ok(packedMeshes>0&&triangles>0);assert.ok(after<before*.9,'material reduction required');
  t.diagnostic(JSON.stringify({city,cells:cells.length,meshes,packedMeshes,triangles,before,after,byMesh,scope:'vertex/index payload only; not overall VRAM/FPS'}));
 }
});
