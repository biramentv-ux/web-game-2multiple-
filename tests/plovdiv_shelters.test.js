'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),{project,key}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles'),{classify,nearFootprint}=require('../scripts/import_plovdiv_shelters.cjs');
const worldModule=require('../src/osm/plovdiv_world'),world=worldModule.currentWorld(),profile=cityProfile('plovdiv');
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
globalThis.__DYRAK_SHELTER_THREE=THREE;
const replaceThree=s=>s.replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_SHELTER_THREE;');
const dataUrl=url(f('plovdiv_shelters_data.js')),source=import(dataUrl);
const mappedDataUrl=url(f('plovdiv_mapped_objects_data.js')),mappedData=import(mappedDataUrl);
const mapped=import(url(replaceThree(f('plovdiv_mapped_objects.js')).replace("from '/plovdiv_mapped_objects_data.js'","from '"+mappedDataUrl+"'")));
const landmarkDataUrl=url(f('plovdiv_landmarks_data.js'));
const landmarkUrl=url(replaceThree(f('plovdiv_landmarks.js')).replace("from '/plovdiv_landmarks_data.js'","from '"+landmarkDataUrl+"'"));
const visual=import(url(replaceThree(f('plovdiv_shelters.js')).replace("from '/plovdiv_shelters_data.js'","from '"+dataUrl+"'").replace("from '/plovdiv_landmarks.js'","from '"+landmarkUrl+"'")));
const worldVisual=import(url('const THREE=globalThis.__DYRAK_SHELTER_THREE;\n'+f('osm_world.js').replace(/^import .*;$/gm,'')+'\nexport {surfaceGrid};'));
test('explicit OSM shelter=yes only, exact original stop IDs/projections, existing building shelter exclusions',async()=>{
 const {PLOVDIV_SHELTERS:d}=await source,{PLOVDIV_MAPPED_OBJECTS:p}=await mappedData;
 assert.equal(d.city,'Plovdiv');assert.equal(d.sourceSha256,world.graph.source.sourceSha256);assert.equal(d.license,'ODbL-1.0');
 assert.match(d.attribution,/OpenStreetMap/);assert.deepEqual(d.stats,{explicitYes:337,buildingTaggedShelterWays:3,skippedNearExplicit:1,notExistingStop:0,accepted:336});
 assert.equal(Object.keys(d.tiles).length,127);
 const stops=new Map(Object.values(p.tiles).flat().filter(x=>x.kind==='bus_stop').map(x=>[x.id,x]));
 const ids=new Set();
 for(const [cell,list] of Object.entries(d.tiles))for(const item of list){
  assert.match(item.id,/^\d+$/);assert.ok(!ids.has(item.id)&&stops.has(item.id));ids.add(item.id);
  assert.equal(classify(item.tags),true);assert.deepEqual(item.v,project(item.lat,item.lon,profile.origin));assert.equal(key(...item.v),cell);
  assert.deepEqual(item.v,stops.get(item.id).v);assert.equal(item.lat,stops.get(item.id).lat);assert.equal(item.lon,stops.get(item.id).lon);
  assert.ok(d.explicitShelterFootprints.every(p=>!nearFootprint(...item.v,p.ring)));
 }
 assert.equal(ids.size,336);
 for(const p of d.explicitShelterFootprints)assert.deepEqual(p.ring,p.nodes.map(coords=>project(...coords,profile.origin)));
 for(const t of [{highway:'bus_stop'},{highway:'bus_stop',shelter:'no'},{highway:'bus_stop',shelter:'yes',access:'private'},
  {public_transport:'platform',shelter:'yes'},{highway:'bus_stop',shelter:'yes',layer:'invalid'}])assert.equal(classify(t),false);
});
test('real Plovdiv shelter geometry follows only existing visible posts, exact DSM and safety radius; existing furniture unchanged',async()=>{
 const {PLOVDIV_SHELTERS:d}=await source,{createPlovdivMappedObjects}=await mapped,{createPlovdivShelters,shelterPlacements,SHELTER_TRIANGLE_CAP}=await visual,{surfaceGrid}=await worldVisual;
 let cells=0,accepted=0,triangles=0,eligibleVisible=0,filtered=0;
 for(const [cell,items] of Object.entries(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  const grid=surfaceGrid(packet);if(!grid)continue;
  const before=JSON.stringify(packet),furniture=createPlovdivMappedObjects(packet,grid.height,{quality:'ultra'});
  if(!furniture){grid.geo.dispose();continue;}
  const posts=furniture.userData.osmMappedProps.positions,copy=JSON.stringify(posts),priorPositions=furniture.geometry.attributes.position.array.slice();
  eligibleVisible+=posts.filter(p=>items.some(i=>i.id===p.id)).length;
  const expected=shelterPlacements(packet,grid.height,posts,{quality:'ultra'}),mesh=createPlovdivShelters(packet,grid.height,posts,{quality:'ultra'});
  assert.equal(JSON.stringify(packet),before);assert.equal(JSON.stringify(posts),copy);assert.deepEqual(furniture.geometry.attributes.position.array,priorPositions);
  assert.ok(expected.length<=20);
  if(mesh){
   const meta=mesh.userData.osmShelters,position=mesh.geometry.attributes.position;
   assert.ok(meta.triangles<=SHELTER_TRIANGLE_CAP);assert.equal(meta.triangles,meta.count*60);assert.equal(position.count,meta.triangles*3);
   assert.deepEqual(meta.positions,expected);assert.equal(mesh.material.map,null);
   for(const entry of meta.positions){
    const item=items.find(n=>n.id===entry.id),post=posts.find(p=>p.id===entry.id);
    assert.deepEqual([entry.x,entry.z],item.v);assert.equal(entry.y,grid.height(...item.v));assert.equal(entry.y,post.y);
   }
   for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    assert.ok(meta.positions.some(a=>Math.hypot(x-a.x,z-a.z)<=1.201&&y>=a.y-.002&&y<=a.y+2.572));
   }
   assert.ok(position.array.every(Number.isFinite));assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
   cells++;accepted+=meta.count;triangles+=meta.triangles;mesh.geometry.dispose();mesh.material.dispose();
  }
  furniture.geometry.dispose();furniture.material.dispose();grid.geo.dispose();
 }
 filtered=eligibleVisible-accepted;console.log({renderedCells:cells,accepted,eligibleVisible,filtered,triangles});
 assert.ok(cells>=20&&accepted>=30);
});
test('lower/coarse unchanged; explicit visible post, exact center, road/building overlap and wrong-city guards',async()=>{
 const {PLOVDIV_SHELTERS:d}=await source,{shelterPlacements,createPlovdivShelters}=await visual;
 const cell=Object.keys(d.tiles)[0],item=d.tiles[cell][0],[x,z]=item.v;
 const post={kind:'bus_stop',id:item.id,x,y:0,z},tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[[x-10,z+10,x+10,z+10,5,0,0]],streetscape:{buildings:[]}};
 assert.equal(shelterPlacements(tile,()=>0,[post],{quality:'ultra'}).length,1);
 for(const [quality,mobile] of [['low',false],['medium',false],['high',true],['ultra',true]])assert.equal(createPlovdivShelters(tile,()=>0,[post],{quality,mobile}),null);
 for(const posts of [[],[{...post,id:'unknown'}],[{...post,x:x+1}],[{...post,y:1}]])assert.equal(createPlovdivShelters(tile,()=>0,posts,{quality:'ultra'}),null);
 for(const t of [{...tile,city:'Sofia'},{...tile,realOsm:false},{...tile,origin:{lat:1,lon:1}},{...tile,cell:'invalid'},{...tile,edges:[]}])assert.equal(createPlovdivShelters(t,()=>0,[post],{quality:'ultra'}),null);
 for(const edge of [[x-10,z,x+10,z,9,0,0],[x-10,z,x+10,z,9,1,1]])
  assert.equal(createPlovdivShelters({...tile,edges:[...tile.edges,edge]},()=>0,[post],{quality:'ultra'}),null);
 const b={outline:[[x-3,z-3],[x+3,z-3],[x+3,z+3],[x-3,z+3]]};
 assert.equal(createPlovdivShelters({...tile,streetscape:{buildings:[b]}},()=>0,[post],{quality:'ultra'}),null);
 assert.match(f('sw.js'),/plovdiv_shelters_data\.js/);
 assert.match(f('osm_world.js'),/createPlovdivShelters\(data,surface.height,mapped\?\.positions/);
});

test('original shallow pitched roof stays inside existing envelope and 60-triangle budget, with contrasting upper surface',async()=>{
 const {PLOVDIV_SHELTERS:d}=await source,{createPlovdivShelters}=await visual;
 const cell=Object.keys(d.tiles)[0],item=d.tiles[cell][0],[x,z]=item.v;
 const post={kind:'bus_stop',id:item.id,x,y:0,z},tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[[x-10,z+10,x+10,z+10,5,0,0]],streetscape:{buildings:[]}};
 for(const quality of ['high','ultra']){
  const mesh=createPlovdivShelters(tile,()=>0,[post],{quality});assert.ok(mesh);assert.equal(mesh.userData.osmShelters.triangles,60);
  const p=mesh.geometry.attributes.position,c=mesh.geometry.attributes.color,n=mesh.geometry.attributes.normal;
  const ys={front:[],back:[]},bottom=[];const topColors=[],sideColors=[];
  for(let i=0;i<36;i++){
   const yy=p.getY(i),zz=p.getZ(i)-z,xx=p.getX(i)-x;
   assert.ok(Math.abs(xx)<=1.051&&Math.abs(zz)<=.431&&yy>=2.449&&yy<=2.571);
   if(yy>2.49)(zz>0?ys.front:ys.back).push(yy);else bottom.push(yy);
   if(n.getY(i)>.9)topColors.push(c.getX(i));else if(Math.abs(n.getY(i))<.1)sideColors.push(c.getX(i));
  }
  assert.ok(ys.front.length&&ys.back.length&&bottom.length);
  assert.ok(ys.front.every(v=>Math.abs(v-2.51)<1e-5));assert.ok(ys.back.every(v=>Math.abs(v-2.57)<1e-5));assert.ok(bottom.every(v=>Math.abs(v-2.45)<1e-5));
  assert.ok(topColors.length&&sideColors.length&&Math.min(...topColors)>Math.max(...sideColors));
  const support=Array.from(p.array.slice(36*3));assert.ok(support.every(Number.isFinite));assert.equal(support.length,144*3);
  mesh.geometry.dispose();mesh.material.dispose();
 }
});
