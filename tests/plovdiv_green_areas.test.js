'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),{project}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles');
const {simpleTriangles,buildArea,cellKeys,area}=require('../scripts/import_plovdiv_green_areas.cjs');
const worldModule=require('../src/osm/plovdiv_world'),world=worldModule.currentWorld(),profile=cityProfile('plovdiv');
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
globalThis.__DYRAK_GREEN_THREE=THREE;
const dataUrl=url(f('plovdiv_green_areas_data.js'));
const visual=import(url(f('plovdiv_green_areas.js').replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_GREEN_THREE;').replace("from '/plovdiv_green_areas_data.js'","from '"+dataUrl+"'")));
const source=import(dataUrl);
const draper=import(url(f('osm_world.js').replace(/^import .*;$/gm,'')));
test('source pin, original exact projection, simple rings and tile-clipped area conservation',async()=>{
 const {PLOVDIV_GREEN_AREAS:d}=await source,{clipConvexToCell}=await visual;
 assert.equal(d.city,'Plovdiv');assert.equal(d.sourceSha256,world.graph.source.sourceSha256);assert.equal(d.license,'ODbL-1.0');
 assert.match(d.attribution,/OpenStreetMap/);
 const counts={park:0,grass:0};
 for(const [id,a] of Object.entries(d.areas)){
  assert.equal(id,a.id);counts[a.kind]++;assert.deepEqual(a.ring,a.nodes.map(p=>project(...p,profile.origin)));
  assert.deepEqual(a.faces,simpleTriangles(a.ring));assert.ok(a.nodes.every(([lat,lon])=>lat>=profile.bbox.minLat&&lat<=profile.bbox.maxLat&&lon>=profile.bbox.minLon&&lon<=profile.bbox.maxLon));
  let sum=0;for(const cell of cellKeys(a.ring)){
   assert.ok(d.tiles[cell].includes(id));const [x,z]=cell.split(':').map(n=>Number(n)*512);
   for(const face of a.faces){const clipped=clipConvexToCell(face.map(i=>a.ring[i]),cell);
    assert.ok(clipped.every(([a,b])=>a>=x-1e-8&&a<=x+512+1e-8&&b>=z-1e-8&&b<=z+512+1e-8));
    sum+=Math.abs(area(clipped));
   }
  }
  assert.ok(Math.abs(sum-Math.abs(area(a.ring)))<1e-4);
 }
 assert.deepEqual(counts,{park:173,grass:314});assert.deepEqual(counts,{park:d.stats.park,grass:d.stats.grass});
 assert.equal(Object.keys(d.tiles).length,156);
 assert.ok(d.stats.relationMember>0&&d.stats.invalid>0);
});
test('reject open/missing/multipolygon members, bowties and backtracked edges; preserve concave notch',async()=>{
 const {clipConvexToCell}=await visual;
 const points=new Map([['1',[42.14,24.74]],['2',[42.14,24.75]],['3',[42.15,24.75]],['4',[42.15,24.74]]]);
 const way={id:1,tags:{leisure:'park'},refs:[1,2,3,4,1]};
 assert.ok(buildArea(way,points,new Set()).value);
 assert.equal(buildArea(way,points,new Set(['1'])).error,'relationMember');
 assert.equal(buildArea({...way,refs:[1,2,3,4]},points,new Set()).error,'open');
 assert.equal(buildArea({...way,refs:[1,2,5,4,1]},points,new Set()).error,'missing');
 assert.equal(simpleTriangles([[0,0],[10,10],[0,10],[10,0]]),null);
 assert.equal(simpleTriangles([[0,0],[20,0],[10,0],[20,20],[0,20]]),null);
 const concave=[[0,0],[600,0],[600,100],[100,100],[100,600],[0,600]];
 const faces=simpleTriangles(concave);assert.ok(faces);
 let total=0;for(const cell of cellKeys(concave))for(const face of faces){
  const poly=clipConvexToCell(face.map(i=>concave[i]),cell);total+=Math.abs(area(poly));
  for(const [x,z] of poly)assert.ok(x<=100+1e-8||z<=100+1e-8);
 }
 assert.ok(Math.abs(total-Math.abs(area(concave)))<1e-6);
});
test('real Plovdiv terrain-draped visual mesh uses finite cell-contained triangles, below road/shoulder, no packet mutation',async()=>{
 const {createPlovdivGreenAreas}=await visual,{PLOVDIV_GREEN_AREAS:d}=await source;const {drapeRoadFootprint}=await draper;
 let tiles=0,triangles=0,areas=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  const before=JSON.stringify(packet),mesh=createPlovdivGreenAreas(packet,drapeRoadFootprint,{quality:'ultra'});
  assert.equal(JSON.stringify(packet),before);if(!mesh)continue;
  const pos=mesh.geometry.attributes.position,meta=mesh.userData.osmGreenAreas;
  assert.ok(meta.triangles<=12288);assert.equal(pos.count,meta.triangles*3);
  assert.ok(pos.array.every(Number.isFinite));assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
  const [x,z]=cell.split(':').map(v=>Number(v)*512),n=packet.terrain.n,step=512/(n-1),values=packet.terrain.values;
  for(let i=0;i<pos.count;i++){
   const X=pos.getX(i),Z=pos.getZ(i),Y=pos.getY(i);
   assert.ok(X>=x-.002&&X<=x+512+.002&&Z>=z-.002&&Z<=z+512+.002);
   const u=Math.max(0,Math.min(n-1,(X-x)/step)),v=Math.max(0,Math.min(n-1,(Z-z)/step));
   const ix=Math.min(n-2,Math.floor(u)),iz=Math.min(n-2,Math.floor(v)),s=u-ix,t=v-iz;
   const a=values[iz*n+ix],b=values[iz*n+ix+1],c=values[(iz+1)*n+ix+1],e=values[(iz+1)*n+ix];
   const ground=s>=t?a+(b-a)*s+(c-b)*t:a+(e-a)*t+(c-e)*s;
   assert.ok(Y-ground>.008&&Y-ground<.020,'terrain lift '+(Y-ground));
  }
  tiles++;triangles+=meta.triangles;areas+=meta.areas.length;
  mesh.geometry.dispose();mesh.material.dispose();
 }
 console.log({tilesWithGreenAreas:tiles,triangles,areaCellInstances:areas});assert.ok(tiles>50);
 const real=worldModule.tilePayload(Object.keys(d.tiles)[0],world);
 if(real){assert.equal(createPlovdivGreenAreas({...real,city:'Sofia'},drapeRoadFootprint),null);
  assert.equal(createPlovdivGreenAreas({...real,realOsm:false},drapeRoadFootprint),null);
  assert.equal(createPlovdivGreenAreas({...real,terrain:{n:2,values:[0,0,NaN,0]}},drapeRoadFootprint),null);}
});

test('tier caps, cache inclusion and no changes to road mesh ordering',async()=>{
 const {PLOVDIV_GREEN_AREAS:d}=await source,{createPlovdivGreenAreas}=await visual,{drapeRoadFootprint}=await draper;
 const cell=Object.keys(d.tiles).sort((a,b)=>d.tiles[b].length-d.tiles[a].length)[0];
 const tile=worldModule.tilePayload(cell,world);assert.ok(tile);
 for(const [quality,mobile,cap] of [['low',false,2048],['medium',false,4096],['high',false,8192],['ultra',false,12288],['ultra',true,2048]]){
  const mesh=createPlovdivGreenAreas(tile,drapeRoadFootprint,{quality,mobile});
  if(mesh){assert.ok(mesh.userData.osmGreenAreas.triangles<=cap);mesh.geometry.dispose();mesh.material.dispose();}
 }
 assert.match(f('sw.js'),/plovdiv_green_areas_data\.js/);
 assert.match(f('osm_world.js'),/createPlovdivGreenAreas\(data,drapeRoadFootprint,[\s\S]*?const shoulders=new THREE.Mesh\(roadGeometry/);
});

// Colour depends only on the rendered world vertex, not on cell or traversal order.
test('desktop High/Ultra green tones vary continuously by world X/Z; lower and mobile remain flat',async()=>{
 const {PLOVDIV_GREEN_AREAS:d}=await source,{createPlovdivGreenAreas}=await visual;
 const {drapeRoadFootprint}=await draper;
 let varied=0,checked=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const [quality,mobile] of [['low',false],['medium',false],['high',true],['ultra',true],['high',false],['ultra',false]]){
   const mesh=createPlovdivGreenAreas(packet,drapeRoadFootprint,{quality,mobile});if(!mesh)continue;
   const pos=mesh.geometry.attributes.position,color=mesh.geometry.attributes.color;
   let v=0;
   for(const a of mesh.userData.osmGreenAreas.areas){
    const base=new THREE.Color(a.kind==='park'?0x527b44:0x67854c);
    for(let i=0;i<a.triangles*3;i++,v++){
     const x=pos.getX(v),z=pos.getZ(v);
     const enabled=!mobile&&['high','ultra'].includes(quality);
     const tone=enabled?1+.045*Math.sin(x*.039+z*.017)+.025*Math.cos(x*.013-z*.031):1;
     assert.equal(color.getX(v),Math.fround(base.r*tone));
     assert.equal(color.getY(v),Math.fround(base.g*tone));
     assert.equal(color.getZ(v),Math.fround(base.b*tone));
     if(enabled&&Math.abs(tone-1)>.0001)varied++;
     checked++;
    }
   }
   assert.equal(v,pos.count);mesh.geometry.dispose();mesh.material.dispose();
  }
 }
 assert.ok(checked>1000&&varied>1000);
 console.log({greenToneVerticesChecked:checked,variedDesktopVertices:varied});
});test('grass microtexture is shared only on desktop High/Ultra with continuous world UVs',async()=>{
 const {PLOVDIV_GREEN_AREAS:d}=await source,{createPlovdivGreenAreas}=await visual,{drapeRoadFootprint}=await draper;
 let shared=null,cells=0,vertices=0;
 for(const cell of Object.keys(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet)continue;
  for(const [quality,mobile] of [['low',false],['medium',false],['high',true],['ultra',true],['high',false],['ultra',false]]){
   const mesh=createPlovdivGreenAreas(packet,drapeRoadFootprint,{quality,mobile});if(!mesh)continue;
   const enabled=!mobile&&['high','ultra'].includes(quality),pos=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv,map=mesh.material.map;
   if(!enabled){assert.equal(map,null);assert.equal(uv,undefined);}
   else{
    assert.ok(map?.isDataTexture);assert.ok(uv);assert.equal(uv.count,pos.count);if(!shared)shared=map;assert.equal(map,shared);
    for(let i=0;i<pos.count;i++){assert.equal(uv.getX(i),Math.fround(pos.getX(i)/8));assert.equal(uv.getY(i),Math.fround(pos.getZ(i)/8));}
    cells++;vertices+=pos.count;
   }
   mesh.geometry.dispose();mesh.material.dispose();
  }
 }
 assert.ok(cells>100&&vertices>10000);assert.equal(shared.image.width,128);assert.equal(shared.image.height,128);
 assert.equal(shared.image.data.length,65536);assert.equal(shared.wrapS,THREE.RepeatWrapping);assert.equal(shared.wrapT,THREE.RepeatWrapping);
 assert.equal(shared.colorSpace,THREE.NoColorSpace);assert.equal(shared.generateMipmaps,true);assert.equal(shared.minFilter,THREE.LinearMipmapLinearFilter);
 const data=shared.image.data,tones=new Set();for(let i=0;i<data.length;i+=4){assert.ok(data[i]>=218&&data[i]<=255);assert.equal(data[i],data[i+1]);assert.equal(data[i],data[i+2]);assert.equal(data[i+3],255);tones.add(data[i]);}
 assert.ok(tones.size>=12);
 console.log({grassMicrotextureCells:cells,worldUvVertices:vertices,baseTextureBytes:data.length,distinctTones:tones.size});
});
