'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),{project}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles');
const {assemble,triangulate,buildRelation,tileKeys,area,inside}=require('../scripts/import_plovdiv_maritsa.cjs');
const worldModule=require('../src/osm/plovdiv_world'),world=worldModule.currentWorld(),profile=cityProfile('plovdiv');
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
globalThis.__DYRAK_WATER_THREE=THREE;
const dataUrl=url(f('plovdiv_maritsa_data.js'));
const clipSrc=f('plovdiv_green_areas.js').split('export function clipConvexToCell')[1].split('const signedArea=')[0];
const clipUrl=url('export function clipConvexToCell'+clipSrc);
const visual=import(url(f('plovdiv_maritsa.js').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_WATER_THREE;').replace("from '/plovdiv_maritsa_data.js'","from '"+dataUrl+"'").replace("from '/plovdiv_green_areas.js'","from '"+clipUrl+"'")));
const source=import(dataUrl),draper=import(url(f('osm_world.js').replace(/^import .*;$/gm,'')));
test('three exact Maritsa relations, 61 preserved holes, all original node projections and exact hole-aware triangulations',async()=>{
 const {PLOVDIV_MARITSA:d}=await source;
 assert.equal(d.city,'Plovdiv');assert.equal(d.sourceSha256,world.graph.source.sourceSha256);assert.equal(d.license,'ODbL-1.0');
 assert.match(d.attribution,/OpenStreetMap/);assert.deepEqual(d.stats,{relations:3,outerRings:3,holes:61,omitted:[]});
 assert.deepEqual(Object.keys(d.areas),['12546662','12546663','12569913']);assert.equal(Object.keys(d.tiles).length,132);
 for(const [id,value] of Object.entries(d.areas))for(const [i,p] of value.polys.entries()){
  const [outer,...holes]=p.rings;
  for(const r of p.rings){
   assert.equal(r.refs.length,r.nodes.length);assert.equal(new Set(r.refs).size,r.refs.length);
   assert.deepEqual(r.ring,r.nodes.map(coords=>project(...coords,profile.origin)));
  }
  assert.deepEqual(p.faces,triangulate(outer.ring,holes.map(h=>h.ring)));
  const ring=p.rings.flatMap(r=>r.ring);
  const total=p.faces.reduce((n,face)=>n+Math.abs(area(face.map(i=>ring[i]))),0);
  assert.ok(Math.abs(total-Math.abs(area(outer.ring))+holes.reduce((n,h)=>n+Math.abs(area(h.ring)),0))<.001);
  for(const key of tileKeys(outer.ring))assert.ok(d.tiles[key].some(([a,b])=>a===id&&b===i));
 }
});
test('exact ID ring stitching supports reversed pieces; missing refs, ambiguous junctions, invalid or crossing holes fail closed',()=>{
 const ways=new Map([['1',['a','b','c']],['2',['a','d','c']],['3',['h','i','j','k','h']]]);
 const members=[{id:'1',role:'outer',type:'way'},{id:'2',role:'outer',type:'way'},{id:'3',role:'inner',type:'way'}];
 assert.deepEqual(assemble(members.slice(0,2),ways),[['a','b','c','d']]);
 assert.equal(assemble([members[0]],ways),null);
 assert.equal(assemble([members[0],{id:'unknown'}],ways),null);
 assert.equal(assemble([...members.slice(0,2),{id:'1'}],ways),null);
 const point=new Map([['a',[42.14,24.74]],['b',[42.14,24.76]],['c',[42.16,24.76]],['d',[42.16,24.74]],
  ['h',[42.145,24.745]],['i',[42.145,24.75]],['j',[42.15,24.75]],['k',[42.15,24.745]]]);
 const relation={id:1,members};
 assert.equal(buildRelation(relation,ways,point).polys[0].rings.length,2);
 const missing=new Map(point);missing.delete('k');assert.equal(buildRelation(relation,ways,missing),null);
 const escaped=new Map(point);escaped.set('k',[42.17,24.74]);assert.equal(buildRelation(relation,ways,escaped),null);
 assert.equal(buildRelation({...relation,members:[...members,{type:'relation',id:'4',role:'inner'}]},ways,point),null);
 const outer=[[0,0],[10,0],[10,10],[0,10]],hole=[[2,2],[8,2],[8,8],[2,8]];
 const faces=triangulate(outer,[hole]);assert.ok(faces);
 const ring=[...outer,...hole];
 assert.equal(faces.reduce((n,f)=>n+Math.abs(area(f.map(i=>ring[i]))),0),64);
 assert.equal(triangulate(outer,[[[9,9],[12,9],[12,12],[9,12]]]),null);
});
test('exact bridge corridor subtraction preserves remaining footprint and never covers bridge interior',async()=>{
 const {bridgeCorridor,subtractBridgeCorridor}=await visual;
 const square=[[0,0],[0,10],[10,10],[10,0]];
 assert.equal(bridgeCorridor([5,-10,5,20,2,0,0]),null);
 const planes=bridgeCorridor([5,-10,5,20,2,1,1]),pieces=subtractBridgeCorridor(square,planes);
 assert.ok(Math.abs(pieces.reduce((n,p)=>n+Math.abs(area(p)),0)-63)<1e-8);
 assert.ok(pieces.every(p=>p.every(v=>planes.some(fn=>fn(v)<=1e-8))));
});
test('real Plovdiv cells render water only inside clipped source polygons excluding holes and unsurveyed bridge corridors',async()=>{
 const {PLOVDIV_MARITSA:d}=await source,{createPlovdivMaritsa,bridgeCorridor}=await visual,{drapeRoadFootprint}=await draper;
 let cells=0,triangles=0,bridgeCells=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  const before=JSON.stringify(packet),mesh=createPlovdivMaritsa(packet,drapeRoadFootprint,{quality:'ultra'});
  assert.equal(JSON.stringify(packet),before);if(!mesh)continue;
  const pos=mesh.geometry.attributes.position,meta=mesh.userData.osmMaritsa;
  assert.ok(meta.triangles<=12288);assert.equal(pos.count,meta.triangles*3);assert.ok(pos.array.every(Number.isFinite));
  const [x,z]=cell.split(':').map(v=>Number(v)*512),n=packet.terrain.n,step=512/(n-1),values=packet.terrain.values;
  const bridgePlanes=packet.edges.map(bridgeCorridor).filter(Boolean);
  if(bridgePlanes.length)bridgeCells++;
  for(let i=0;i<pos.count;i++){
   const X=pos.getX(i),Z=pos.getZ(i),Y=pos.getY(i);
   assert.ok(X>=x-.002&&X<=x+512+.002&&Z>=z-.002&&Z<=z+512+.002);
   assert.ok(bridgePlanes.every(planes=>planes.some(fn=>fn([X,Z])<=.002)),'water intersects unsurveyed bridge corridor');
   const u=Math.max(0,Math.min(n-1,(X-x)/step)),v=Math.max(0,Math.min(n-1,(Z-z)/step));
   const ix=Math.min(n-2,Math.floor(u)),iz=Math.min(n-2,Math.floor(v)),s=u-ix,t=v-iz;
   const a=values[iz*n+ix],b=values[iz*n+ix+1],c=values[(iz+1)*n+ix+1],e=values[(iz+1)*n+ix];
   const ground=s>=t?a+(b-a)*s+(c-b)*t:a+(e-a)*t+(c-e)*s;
   assert.ok(Y-ground>.018&&Y-ground<.026,'terrain lift '+(Y-ground));
  }
  let offset=0;
  for(const entry of meta.polys){
   const [outer,...holes]=d.areas[entry.id].polys[entry.index].rings;
   for(let j=offset;j<offset+entry.triangles*3;j+=3){
    const p=[(pos.getX(j)+pos.getX(j+1)+pos.getX(j+2))/3,(pos.getZ(j)+pos.getZ(j+1)+pos.getZ(j+2))/3];
    assert.ok(inside(p,outer.ring)&&!holes.some(h=>inside(p,h.ring)));
   }
   offset+=entry.triangles*3;
  }
  assert.equal(offset,pos.count);cells++;triangles+=meta.triangles;mesh.geometry.dispose();mesh.material.dispose();
 }
 console.log({renderedCells:cells,triangles,bridgeCells});assert.ok(cells>=20&&bridgeCells>0);
});
test('quality caps and fail-closed Sofia or missing provenance; PWA and render order',async()=>{
 const {PLOVDIV_MARITSA:d}=await source,{createPlovdivMaritsa}=await visual,{drapeRoadFootprint}=await draper;
 let packet;for(const cell of Object.keys(d.tiles)){const p=worldModule.tilePayload(cell,world);if(p&&createPlovdivMaritsa(p,drapeRoadFootprint)){packet=p;break;}}
 assert.ok(packet);
 for(const [quality,mobile,cap] of [['low',false,2048],['medium',false,4096],['high',false,8192],['ultra',false,12288],['ultra',true,2048]]){
  const mesh=createPlovdivMaritsa(packet,drapeRoadFootprint,{quality,mobile});if(mesh){assert.ok(mesh.userData.osmMaritsa.triangles<=cap);mesh.geometry.dispose();mesh.material.dispose();}
 }
 assert.equal(createPlovdivMaritsa({...packet,city:'Sofia'},drapeRoadFootprint),null);
 assert.equal(createPlovdivMaritsa({...packet,realOsm:false},drapeRoadFootprint),null);
 assert.equal(createPlovdivMaritsa({...packet,terrain:{n:2,values:[0,0,NaN,0]}},drapeRoadFootprint),null);
 assert.match(f('sw.js'),/plovdiv_maritsa_data\.js/);
 assert.match(f('osm_world.js'),/createPlovdivMaritsa\(data,drapeRoadFootprint,[\s\S]*?const shoulders=new THREE.Mesh\(roadGeometry/);
});
