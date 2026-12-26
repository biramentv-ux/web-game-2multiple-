'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),{cityProfile}=require('../src/osm/city_profiles');
const worldModule=require('../src/osm/plovdiv_world'),world=worldModule.currentWorld(),profile=cityProfile('plovdiv');
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
globalThis.__STATIC_OVERLAY_THREE=THREE;
const replaceThree=s=>s.replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__STATIC_OVERLAY_THREE;');
const dataFiles=['plovdiv_green_areas_data.js','plovdiv_maritsa_data.js','plovdiv_mapped_objects_data.js','plovdiv_landmarks_data.js','plovdiv_shelters_data.js'];
const dataUrls=Object.fromEntries(dataFiles.map(n=>[n,url(f(n))]));
const dataModules=Promise.all(dataFiles.map(n=>import(dataUrls[n])));
function wired(name,other={}){
 let src=replaceThree(f(name));
 for(const [n,ref] of Object.entries({...dataUrls,...other}))src=src.replace("from '/"+n+"'","from '"+ref+"'");
 return url(src);
}
const greenUrl=wired('plovdiv_green_areas.js');
// Existing water module only needs the real clipping helper, to avoid large recursive data URLs in Node's test loader.
const clipSrc=f('plovdiv_green_areas.js').split('export function clipConvexToCell')[1].split('const signedArea=')[0];
const clipUrl=url('export function clipConvexToCell'+clipSrc);
const waterUrl=wired('plovdiv_maritsa.js',{'plovdiv_green_areas.js':clipUrl});
const mappedUrl=wired('plovdiv_mapped_objects.js'),landmarkUrl=wired('plovdiv_landmarks.js');
const shelterUrl=wired('plovdiv_shelters.js',{'plovdiv_landmarks.js':landmarkUrl});
const visuals=Promise.all([greenUrl,waterUrl,mappedUrl,landmarkUrl,shelterUrl].map(n=>import(n)));
const packSource=f('sofia_streetscape.js').split('export function packExactStaticTriangles')[1].split('// Original compact metal luminaire')[0];
const packUrl=url('const THREE=globalThis.__STATIC_OVERLAY_THREE;\nexport function packExactStaticTriangles'+packSource);
const worldVisual=import(url('const THREE=globalThis.__STATIC_OVERLAY_THREE;\nimport {packExactStaticTriangles} from "'+packUrl+'";\n'+f('osm_world.js').replace(/^import .*;$/gm,'')+'\nexport {surfaceGrid};'));
const bytes=geo=>Object.values(geo.attributes).reduce((n,a)=>n+a.array.byteLength,0)+(geo.index?.array.byteLength||0);
const rawBits=a=>new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length);
const tags=['osmGreenAreas','osmMaritsa','osmMappedProps','osmLandmarks','osmShelters'];
function snapshot(mesh){
 const g=mesh.geometry;
 assert.equal(g.index,null);
 return {geo:g,material:mesh.material,meta:JSON.stringify(mesh.userData),shadow:mesh.receiveShadow,cast:mesh.castShadow,
  bounds:g.boundingSphere,attrs:Object.fromEntries(Object.entries(g.attributes).map(([k,a])=>[k,{bits:rawBits(a).slice(),size:a.itemSize,normalized:a.normalized}])),
  triangles:g.attributes.position.count/3,bytes:bytes(g)};
}
function identical(mesh,old){
 const g=mesh.geometry;
 assert.equal(g,old.geo);assert.equal(mesh.material,old.material);assert.equal(JSON.stringify(mesh.userData),old.meta);
 assert.equal(mesh.receiveShadow,old.shadow);assert.equal(mesh.castShadow,old.cast);assert.equal(g.boundingSphere,old.bounds);
 assert.deepEqual(Object.keys(g.attributes),Object.keys(old.attrs));
 assert.equal((g.index?.count??g.attributes.position.count)/3,old.triangles);
 for(const [key,a] of Object.entries(g.attributes)){
  const src=old.attrs[key];assert.equal(a.itemSize,src.size);assert.equal(a.normalized,src.normalized);
  const target=rawBits(a),index=g.index?.array;
  for(let i=0;i<old.triangles*3;i++)for(let j=0;j<a.itemSize;j++)
   assert.equal(target[(index?index[i]:i)*a.itemSize+j],src.bits[i*a.itemSize+j],key+' exact float bits');
 }
 assert.ok(bytes(g)<=old.bytes);
}
test('all source-pinned Plovdiv overlay cells: exact expanded vertex bits, material and triangle order; measured byte savings per type',async()=>{
 const datas=await dataModules,[green,water,mapped,landmark,shelter]=await visuals,{surfaceGrid,drapeRoadFootprint,packPlovdivStaticOverlays}=await worldVisual;
 const cells=new Set(datas.flatMap(m=>Object.keys(Object.values(m)[0].tiles)));
 for(const quality of ['high','ultra']){
  const totals=Object.fromEntries(tags.map(k=>[k,{meshes:0,packed:0,triangles:0,before:0,after:0}]));
  for(const cell of cells){
   const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
   const grid=surfaceGrid(packet);if(!grid)continue;
   const group=new THREE.Group(),options={quality,mobile:false};
   const furniture=mapped.createPlovdivMappedObjects(packet,grid.height,options);
   const meshes=[green.createPlovdivGreenAreas(packet,drapeRoadFootprint,options),water.createPlovdivMaritsa(packet,drapeRoadFootprint,options),
    furniture,landmark.createPlovdivLandmarks(packet,grid.height,options),
    shelter.createPlovdivShelters(packet,grid.height,furniture?.userData.osmMappedProps.positions,options)].filter(Boolean);
   // Actual nested cityFeatures hierarchy for the furniture.
   const nested=new THREE.Group();group.add(nested);
   for(const mesh of meshes)(mesh===furniture?nested:group).add(mesh);
   const before=meshes.map(snapshot),packetBefore=JSON.stringify(packet);
   const packed=packPlovdivStaticOverlays(group,packet,options);
   assert.equal(JSON.stringify(packet),packetBefore);
   assert.equal(packed,meshes.filter(m=>m.geometry.index).length);
   for(let i=0;i<meshes.length;i++){
    const mesh=meshes[i],old=before[i],tag=tags.find(k=>mesh.userData[k]),t=totals[tag];
    identical(mesh,old);t.meshes++;t.before+=old.bytes;t.after+=bytes(mesh.geometry);t.triangles+=old.triangles;if(mesh.geometry.index)t.packed++;
    mesh.geometry.dispose();mesh.material.dispose();
   }
   grid.geo.dispose();
  }
  const total=Object.values(totals).reduce((a,t)=>({before:a.before+t.before,after:a.after+t.after,triangles:a.triangles+t.triangles,meshes:a.meshes+t.meshes,packed:a.packed+t.packed}),{before:0,after:0,triangles:0,meshes:0,packed:0});
  console.log(JSON.stringify({quality,total,totals,scope:'vertex/index buffer payload only, not GPU memory or FPS'}));
  assert.ok(total.packed>100&&total.after<total.before*.9);
  for(const k of ['osmMappedProps','osmLandmarks','osmShelters']){const t=totals[k];assert.ok(t.meshes>0&&t.packed>0&&t.after<t.before);}
  for(const k of ['osmGreenAreas','osmMaritsa']){const t=totals[k];assert.equal(t.packed,0);assert.equal(t.after,t.before);}
 }
});
test('strict allowlist, source and LOD guards: lower/coarse/Sofia and unrelated meshes retain original buffers',async()=>{
 const {packPlovdivStaticOverlays}=await worldVisual;
 const tile={city:'Plovdiv',realOsm:true,origin:profile.origin};
 const make=(name,meta)=>{
  const raw=new THREE.BoxGeometry(1,1,1),geo=raw.toNonIndexed();raw.dispose();geo.clearGroups();
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial());mesh.name=name;mesh.userData.osmLandmarks=meta;
  return mesh;
 };
 const name='Plovdiv OSM landmark anchors / original illustrative silhouettes',meta={triangles:12,sourceSha256:world.graph.source.sourceSha256,license:'ODbL-1.0'};
 const group=new THREE.Group(),valid=make(name,meta),other=make('OSM building footprints',meta),unverified=make(name,{...meta,sourceSha256:'0'.repeat(64)}),
  shared=make(name,meta),animated=make(name,meta);
 shared.userData.sharedUrbanAsset=true;animated.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
 group.add(valid,other,unverified,shared,animated);
 const originals=group.children.map(m=>m.geometry.attributes.position);
 for(const [quality,mobile,t] of [['low',false,tile],['medium',false,tile],['high',true,tile],['ultra',true,tile],['ultra',false,{...tile,city:'Sofia'}],['ultra',false,{...tile,realOsm:false}]]){
  assert.equal(packPlovdivStaticOverlays(group,t,{quality,mobile}),0);
  group.children.forEach((m,i)=>{assert.equal(m.geometry.index,null);assert.equal(m.geometry.attributes.position,originals[i]);});
 }
 assert.equal(packPlovdivStaticOverlays(group,tile,{quality:'high'}),1);
 assert.ok(valid.geometry.index);group.children.slice(1).forEach((m,i)=>{assert.equal(m.geometry.index,null);assert.equal(m.geometry.attributes.position,originals[i+1]);});
 assert.equal(packPlovdivStaticOverlays(group,tile,{quality:'ultra'}),0,'idempotent');
 group.children.forEach(m=>{m.geometry.dispose();m.material.dispose();});
 assert.match(f('osm_world.js'),/packPlovdivStaticOverlays\(group,data,\{quality:activeQuality/);
});
