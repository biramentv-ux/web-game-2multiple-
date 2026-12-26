'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),{project,key}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles'),{classify}=require('../scripts/import_plovdiv_landmarks.cjs');
const worldModule=require('../src/osm/plovdiv_world'),world=worldModule.currentWorld(),profile=cityProfile('plovdiv');
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
globalThis.__DYRAK_LANDMARK_THREE=THREE;
const dataUrl=url(f('plovdiv_landmarks_data.js')),source=import(dataUrl);
const visual=import(url(f('plovdiv_landmarks.js').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_LANDMARK_THREE;').replace("from '/plovdiv_landmarks_data.js'","from '"+dataUrl+"'")));
const worldVisual=import(url('const THREE=globalThis.__DYRAK_LANDMARK_THREE;\n'+f('osm_world.js').replace(/^import .*;$/gm,'')+'\nexport {surfaceGrid};'));
const prior=import(url(f('plovdiv_mapped_objects_data.js')));
test('all 50 authentic landmark nodes preserve OSM classification, coordinates, unique ownership and no prior furniture duplicates',async()=>{
 const {PLOVDIV_LANDMARKS:d}=await source,{PLOVDIV_MAPPED_OBJECTS:p}=await prior;
 assert.equal(d.city,'Plovdiv');assert.equal(d.sourceSha256,world.graph.source.sourceSha256);assert.equal(d.license,'ODbL-1.0');
 assert.match(d.attribution,/OpenStreetMap/);assert.deepEqual(d.stats,{statue:14,bust:14,sculpture:6,obelisk:2,stone:0,monument:14});
 assert.equal(Object.keys(d.tiles).length,21);
 const ids=new Set(),existing=new Set(Object.values(p.tiles).flat().map(x=>x.id));
 const counts=Object.fromEntries(Object.keys(d.stats).map(k=>[k,0]));
 for(const [cell,list] of Object.entries(d.tiles))for(const item of list){
  assert.match(item.id,/^\d+$/);assert.ok(!ids.has(item.id)&&!existing.has(item.id));ids.add(item.id);
  assert.equal(classify(item.tags),item.kind);counts[item.kind]++;
  assert.deepEqual(item.v,project(item.lat,item.lon,profile.origin));assert.equal(key(...item.v),cell);
  assert.ok(item.lat>=profile.bbox.minLat&&item.lat<=profile.bbox.maxLat&&item.lon>=profile.bbox.minLon&&item.lon<=profile.bbox.maxLon);
 }
 assert.equal(ids.size,50);assert.deepEqual(counts,d.stats);
 for(const tags of [{historic:'memorial',memorial:'plaque'},{tourism:'artwork',artwork_type:'mural'},
  {historic:'monument',access:'private'},{tourism:'artwork',artwork_type:'statue',bridge:'yes'},
  {historic:'monument',layer:'invalid'}])assert.equal(classify(tags),null);
});
test('real Plovdiv tiles render bounded original meshes centered at source nodes on actual DSM; reject road and building overlap',async()=>{
 const {PLOVDIV_LANDMARKS:d}=await source,{createPlovdivLandmarks,landmarkPlacements,LANDMARK_TRIANGLE_CAP}=await visual,{surfaceGrid}=await worldVisual;
 let cells=0,accepted=0,triangles=0,filtered=0;
 for(const [cell,items] of Object.entries(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet){filtered+=items.length;continue;}
  const grid=surfaceGrid(packet);if(!grid){filtered+=items.length;continue;}
  const before=JSON.stringify(packet),expected=landmarkPlacements(packet,grid.height,{quality:'ultra'}),mesh=createPlovdivLandmarks(packet,grid.height,{quality:'ultra'});
  assert.equal(JSON.stringify(packet),before);assert.ok(expected.length<=16);
  if(!mesh){assert.equal(expected.length,0);filtered+=items.length;grid.geo.dispose();continue;}
  const meta=mesh.userData.osmLandmarks,position=mesh.geometry.attributes.position;
  assert.ok(meta.triangles<=LANDMARK_TRIANGLE_CAP);assert.equal(position.count,meta.triangles*3);
  assert.deepEqual(meta.positions,expected.slice(0,meta.count));assert.equal(mesh.material.map,null);
  for(const entry of meta.positions){
   const item=items.find(n=>n.id===entry.id);assert.deepEqual([entry.x,entry.z],item.v);assert.equal(entry.y,grid.height(...item.v));
  }
  for(let i=0;i<position.count;i++){
   const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
   assert.ok(meta.positions.some(a=>Math.hypot(x-a.x,z-a.z)<=1.01&&y>=a.y-.002&&y<=a.y+2.7));
  }
  assert.ok(position.array.every(Number.isFinite));assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
  cells++;accepted+=meta.count;triangles+=meta.triangles;filtered+=items.length-meta.count;
  mesh.geometry.dispose();mesh.material.dispose();grid.geo.dispose();
 }
 console.log({renderedCells:cells,accepted,filtered,triangles});assert.ok(cells>=10&&accepted>=20);
});
test('fail-closed placement for wrong city or missing ground, real road corridor and building footprint; tier caps and cache wiring',async()=>{
 const {PLOVDIV_LANDMARKS:d}=await source,{landmarkPlacements,createPlovdivLandmarks}=await visual;
 const cell=Object.keys(d.tiles).sort((a,b)=>d.tiles[b].length-d.tiles[a].length)[0],item=d.tiles[cell][0],[x,z]=item.v;
 const tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[],streetscape:{buildings:[]}};
 for(const [quality,mobile,cap] of [['low',false,4],['medium',false,8],['high',false,12],['ultra',false,16],['ultra',true,4]])
  assert.ok(landmarkPlacements(tile,()=>0,{quality,mobile}).length<=cap);
 for(const t of [{...tile,city:'Sofia'},{...tile,realOsm:false},{...tile,origin:{lat:1,lon:1}},{...tile,cell:'invalid'}])assert.equal(createPlovdivLandmarks(t,()=>0),null);
 assert.equal(createPlovdivLandmarks(tile,()=>NaN),null);
 assert.ok(landmarkPlacements(tile,()=>0,{quality:'ultra'}).some(p=>p.id===item.id));
 for(const edge of [[x-10,z,x+10,z,9,0,0],[x-10,z,x+10,z,9,1,1]])
  assert.ok(!landmarkPlacements({...tile,edges:[edge]},()=>0,{quality:'ultra'}).some(p=>p.id===item.id));
 const b={outline:[[x-3,z-3],[x+3,z-3],[x+3,z+3],[x-3,z+3]]};
 assert.ok(!landmarkPlacements({...tile,streetscape:{buildings:[b]}},()=>0,{quality:'ultra'}).some(p=>p.id===item.id));
 assert.match(f('sw.js'),/plovdiv_landmarks_data\.js/);
 assert.match(f('osm_world.js'),/if\(activeCity==='plovdiv'\)\{\s*const landmarks=createPlovdivLandmarks/);
});
