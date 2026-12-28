'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),{project,key}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles'),{classify}=require('../scripts/import_plovdiv_urban_services.cjs');
const worldModule=require('../src/osm/plovdiv_world'),world=worldModule.currentWorld(),profile=cityProfile('plovdiv');
const f=n=>fs.readFileSync(path.join(__dirname,'../public',n),'utf8'),url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
globalThis.__DYRAK_SERVICES_THREE=THREE;
const replaceThree=s=>s.replace("import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_SERVICES_THREE;');
const files=['plovdiv_urban_services_data.js','plovdiv_mapped_objects_data.js','plovdiv_landmarks_data.js','plovdiv_shelters_data.js'];
const dataUrls=Object.fromEntries(files.map(n=>[n,url(f(n))]));
const dataModules=Promise.all(files.map(n=>import(dataUrls[n])));
function wired(name,other={}){
 let src=replaceThree(f(name));for(const [n,ref] of Object.entries({...dataUrls,...other}))src=src.replace("from '/"+n+"'","from '"+ref+"'");return url(src);
}
const landmarkUrl=wired('plovdiv_landmarks.js');
const visual=import(wired('plovdiv_urban_services.js',{'plovdiv_landmarks.js':landmarkUrl}));
const mapped=import(wired('plovdiv_mapped_objects.js')),landmark=import(landmarkUrl),shelter=import(wired('plovdiv_shelters.js',{'plovdiv_landmarks.js':landmarkUrl}));
const packSource=f('sofia_streetscape.js').split('export function packExactStaticTriangles')[1].split('// Original compact metal luminaire')[0];
const packUrl=url('const THREE=globalThis.__DYRAK_SERVICES_THREE;\nexport function packExactStaticTriangles'+packSource);
const worldVisual=import(url('const THREE=globalThis.__DYRAK_SERVICES_THREE;\nimport {packExactStaticTriangles} from "'+packUrl+'";\n'+f('osm_world.js').replace(/^import .*;$/gm,'')+'\nexport {surfaceGrid};'));
test('all 186 genuine public service anchors preserve source tags, projection, unique ownership and no prior IDs',async()=>{
 const [{PLOVDIV_URBAN_SERVICES:d},{PLOVDIV_MAPPED_OBJECTS:p},{PLOVDIV_LANDMARKS:l}]=await dataModules;
 assert.equal(d.city,'Plovdiv');assert.equal(d.sourceSha256,world.graph.source.sourceSha256);assert.equal(d.license,'ODbL-1.0');
 assert.match(d.attribution,/OpenStreetMap/);assert.deepEqual(d.stats,{food_drink:95,parking_ticket:59,transit_ticket:1,information_board:3,information_map:27,post_box:1,duplicates:0});
 assert.equal(Object.keys(d.tiles).length,60);
 const ids=new Set(),existing=new Set([p,l].flatMap(a=>Object.values(a.tiles).flat().map(x=>x.id)));
 for(const [cell,list] of Object.entries(d.tiles))for(const item of list){
  assert.match(item.id,/^\d+$/);assert.ok(!ids.has(item.id)&&!existing.has(item.id));ids.add(item.id);
  assert.equal(classify(item.tags),item.kind);assert.deepEqual(item.v,project(item.lat,item.lon,profile.origin));assert.equal(key(...item.v),cell);
  assert.ok(item.lat>=profile.bbox.minLat&&item.lat<=profile.bbox.maxLat&&item.lon>=profile.bbox.minLon&&item.lon<=profile.bbox.maxLon);
 }
 assert.equal(ids.size,186);
 for(const tags of [{amenity:'vending_machine',vending:'fuel'},{amenity:'vending_machine'},{amenity:'vending_machine',vending:'coffee',indoor:'yes'},
  {tourism:'information',information:'guidepost'},{amenity:'post_box',access:'private'},{amenity:'post_box',layer:'invalid'}])assert.equal(classify(tags),null);
});
test('real Plovdiv cells use exact DSM, bounded non-interactive service props, no existing overlap; lossless packing integration',async()=>{
 const [{PLOVDIV_URBAN_SERVICES:d}]=await dataModules,{createPlovdivUrbanServices,urbanServicePlacements,URBAN_SERVICE_TRIANGLE_CAP}=await visual;
 const {createPlovdivMappedObjects}=await mapped,{createPlovdivLandmarks}=await landmark,{createPlovdivShelters}=await shelter,{surfaceGrid,packPlovdivStaticOverlays}=await worldVisual;
 let cells=0,accepted=0,triangles=0,filtered=0,packed=0,beforeBytes=0,afterBytes=0;
 const bytes=g=>Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0)+(g.index?.array.byteLength||0);
 const bits=a=>new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length);
 for(const [cell,items] of Object.entries(d.tiles)){
  const packet=worldModule.tilePayload(cell,world);if(!packet){filtered+=items.length;continue;}
  const grid=surfaceGrid(packet);if(!grid){filtered+=items.length;continue;}
  const options={quality:'ultra'},furniture=createPlovdivMappedObjects(packet,grid.height,options),landmarks=createPlovdivLandmarks(packet,grid.height,options);
  const shelters=createPlovdivShelters(packet,grid.height,furniture?.userData.osmMappedProps.positions,options);
  const existing=[...(furniture?.userData.osmMappedProps.positions??[]),...(landmarks?.userData.osmLandmarks.positions??[]),...(shelters?.userData.osmShelters.positions??[])];
  const before=JSON.stringify(packet),prior=JSON.stringify(existing),expected=urbanServicePlacements(packet,grid.height,existing,options),mesh=createPlovdivUrbanServices(packet,grid.height,existing,options);
  assert.equal(JSON.stringify(packet),before);assert.equal(JSON.stringify(existing),prior);assert.ok(expected.length<=20);
  if(mesh){
   const meta=mesh.userData.osmUrbanServices,pos=mesh.geometry.attributes.position;
   assert.ok(meta.triangles<=URBAN_SERVICE_TRIANGLE_CAP);assert.equal(pos.count,meta.triangles*3);assert.deepEqual(meta.positions,expected);
   for(const entry of meta.positions){
    const item=items.find(n=>n.id===entry.id);assert.deepEqual([entry.x,entry.z],item.v);assert.equal(entry.y,grid.height(...item.v));
   }
   for(let i=0;i<pos.count;i++)assert.ok(meta.positions.some(a=>Math.hypot(pos.getX(i)-a.x,pos.getZ(i)-a.z)<=.751&&pos.getY(i)>=a.y-.002&&pos.getY(i)<=a.y+1.75));
   assert.ok(pos.array.every(Number.isFinite));assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));assert.equal(mesh.material.map,null);
   const attrs=Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([k,a])=>[k,{bits:bits(a).slice(),size:a.itemSize}]));
   const group=new THREE.Group();group.add(mesh);beforeBytes+=bytes(mesh.geometry);
   packed+=packPlovdivStaticOverlays(group,packet,options);afterBytes+=bytes(mesh.geometry);
   const index=mesh.geometry.index?.array;
   for(const [k,a] of Object.entries(mesh.geometry.attributes)){
    const old=attrs[k],target=bits(a);
    for(let i=0;i<meta.triangles*3;i++)for(let j=0;j<a.itemSize;j++)assert.equal(target[(index?index[i]:i)*a.itemSize+j],old.bits[i*a.itemSize+j]);
   }
   cells++;accepted+=meta.count;triangles+=meta.triangles;filtered+=items.length-meta.count;mesh.geometry.dispose();mesh.material.dispose();
  }else{assert.equal(expected.length,0);filtered+=items.length;}
  for(const a of [furniture,landmarks,shelters])if(a){a.geometry.dispose();a.material.dispose();}
  grid.geo.dispose();
 }
 console.log({renderedCells:cells,accepted,filtered,triangles,packed,beforeBytes,afterBytes});assert.ok(cells>=20&&accepted>=50&&packed>0&&afterBytes<beforeBytes);
});
test('lower/coarse and unrelated city unchanged, reject roads/buildings/near existing props and wrong DSM; cache/runtime integration',async()=>{
 const [{PLOVDIV_URBAN_SERVICES:d}]=await dataModules,{urbanServicePlacements,createPlovdivUrbanServices}=await visual;
 const cell=Object.keys(d.tiles)[0],item=d.tiles[cell][0],[x,z]=item.v;
 const tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[],streetscape:{buildings:[]}};
 assert.ok(urbanServicePlacements(tile,()=>0,[],{quality:'ultra'}).some(p=>p.id===item.id));
 for(const [quality,mobile] of [['low',false],['medium',false],['high',true],['ultra',true]])assert.equal(createPlovdivUrbanServices(tile,()=>0,[],{quality,mobile}),null);
 for(const t of [{...tile,city:'Sofia'},{...tile,realOsm:false},{...tile,origin:{lat:1,lon:1}},{...tile,cell:'invalid'}])assert.equal(createPlovdivUrbanServices(t,()=>0,[],{quality:'ultra'}),null);
 assert.equal(createPlovdivUrbanServices(tile,()=>NaN,[],{quality:'ultra'}),null);
 for(const edge of [[x-10,z,x+10,z,9,0,0],[x-10,z,x+10,z,9,1,1]])
  assert.ok(!urbanServicePlacements({...tile,edges:[edge]},()=>0,[],{quality:'ultra'}).some(p=>p.id===item.id));
 const b={outline:[[x-3,z-3],[x+3,z-3],[x+3,z+3],[x-3,z+3]]};
 assert.ok(!urbanServicePlacements({...tile,streetscape:{buildings:[b]}},()=>0,[],{quality:'ultra'}).some(p=>p.id===item.id));
 assert.ok(!urbanServicePlacements(tile,()=>0,[{x,z,kind:'bench'}],{quality:'ultra'}).some(p=>p.id===item.id));
 assert.match(f('sw.js'),/plovdiv_urban_services_data\.js/);
 assert.match(f('osm_world.js'),/createPlovdivUrbanServices\(data,surface.height,existing/);
});
test('original parking ticket terminal has a sloped front display inside the unchanged 48-triangle footprint',async()=>{
 const [{PLOVDIV_URBAN_SERVICES:d}]=await dataModules,{createPlovdivUrbanServices}=await visual;
 const [cell,items]=Object.entries(d.tiles).find(([,nodes])=>nodes.some(n=>n.kind==='parking_ticket'));
 const item=items.find(n=>n.kind==='parking_ticket'),[x,z]=item.v;
 const tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[],streetscape:{buildings:[]}};
 const existing=items.filter(n=>n!==item).map(n=>({x:n.v[0],z:n.v[1],kind:n.kind}));
 for(const quality of ['high','ultra']){
  const mesh=createPlovdivUrbanServices(tile,()=>7,existing,{quality});assert.ok(mesh);
  const a=mesh.geometry.attributes.position,meta=mesh.userData.osmUrbanServices;
  assert.equal(meta.count,1);assert.equal(meta.triangles,48);assert.deepEqual(meta.positions,[{id:item.id,kind:'parking_ticket',x,y:7,z}]);
  let h=2166136261;for(const ch of item.id)h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
  const angle=(h%360)*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const local=i=>{const dx=a.getX(i)-x,dz=a.getZ(i)-z;return [c*dx-s*dz,a.getY(i)-7,s*dx+c*dz];};
  const frontAt=(start,end,y)=>Math.max(...Array.from({length:end-start},(_,i)=>local(start+i)).filter(v=>Math.abs(v[1]-y)<.001).map(v=>v[2]));
  const near=(a,b)=>assert.ok(Math.abs(a-b)<.003,`${a} vs ${b}`);
  near(frontAt(72,108,1.01),.17);near(frontAt(72,108,1.49),.05);
  near(frontAt(108,144,1.195),.186-(1.195-1.01)*.25);
  near(frontAt(108,144,1.425),.186-(1.425-1.01)*.25);
  for(let i=0;i<a.count;i++){const [lx,ly,lz]=local(i);assert.ok(Math.hypot(lx,lz)<=.351&&ly>=-.001&&ly<=1.491);}
  mesh.geometry.dispose();mesh.material.dispose();
 }
});
test('original public information board/map frames add only four compact rails at each mapped anchor',async()=>{
 const [{PLOVDIV_URBAN_SERVICES:d}]=await dataModules,{createPlovdivUrbanServices}=await visual;
 for(const kind of ['information_board','information_map']){
  const [cell,items]=Object.entries(d.tiles).find(([,nodes])=>nodes.some(n=>n.kind===kind));
  const item=items.find(n=>n.kind===kind),[x,z]=item.v;
  const tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[],streetscape:{buildings:[]}};
  const existing=items.filter(n=>n!==item).map(n=>({x:n.v[0],z:n.v[1],kind:n.kind}));
  for(const quality of ['high','ultra']){
   const mesh=createPlovdivUrbanServices(tile,()=>7,existing,{quality});assert.ok(mesh);
   const meta=mesh.userData.osmUrbanServices,a=mesh.geometry.attributes.position;
   assert.equal(meta.triangles,96);assert.deepEqual(meta.positions,[{id:item.id,kind,x,y:7,z}]);
   let h=2166136261;for(const ch of item.id)h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
   const theta=(h%360)*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
   const local=i=>{const dx=a.getX(i)-x,dz=a.getZ(i)-z;return [c*dx-s*dz,a.getY(i)-7,s*dx+c*dz];};
   const bounds=(start,end)=>{const v=Array.from({length:end-start},(_,i)=>local(start+i));return [0,1,2].map(j=>[Math.min(...v.map(p=>p[j])),Math.max(...v.map(p=>p[j]))]);};
   const railSpecs=[[-.62,.62,1.66,1.70],[-.62,.62,.90,.94],[-.62,-.58,.94,1.66],[.58,.62,.94,1.66]];
   for(let r=0;r<4;r++){const b=bounds(144+r*36,180+r*36),spec=railSpecs[r];for(let j=0;j<4;j++)assert.ok(Math.abs(b[Math.floor(j/2)][j%2]-spec[j])<.003);assert.ok(Math.abs(b[2][0]-.065)<.003&&Math.abs(b[2][1]-.085)<.003);}
   for(let i=0;i<a.count;i++){const [lx,ly,lz]=local(i);assert.ok(Math.hypot(lx,lz)<=.751&&ly>=-.001&&ly<=1.711);}
   mesh.geometry.dispose();mesh.material.dispose();
  }
 }
});

test('original vending cabinet trims and collection ledge remain within mapped food/drink anchor radius',async()=>{
 const [{PLOVDIV_URBAN_SERVICES:d}]=await dataModules,{createPlovdivUrbanServices}=await visual;
 const [cell,items]=Object.entries(d.tiles).find(([,nodes])=>nodes.some(n=>n.kind==='food_drink'));
 const item=items.find(n=>n.kind==='food_drink'),[x,z]=item.v;
 const tile={city:'Plovdiv',realOsm:true,origin:profile.origin,cell,edges:[],streetscape:{buildings:[]}};
 const existing=items.filter(n=>n!==item).map(n=>({x:n.v[0],z:n.v[1],kind:n.kind}));
 for(const quality of ['high','ultra']){
  const mesh=createPlovdivUrbanServices(tile,()=>7,existing,{quality});assert.ok(mesh);
  const a=mesh.geometry.attributes.position,meta=mesh.userData.osmUrbanServices;
  assert.equal(meta.triangles,96);assert.deepEqual(meta.positions,[{id:item.id,kind:'food_drink',x,y:7,z}]);
  let h=2166136261;for(const ch of item.id)h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
  const theta=(h%360)*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
  const local=i=>{const dx=a.getX(i)-x,dz=a.getZ(i)-z;return [c*dx-s*dz,a.getY(i)-7,s*dx+c*dz];};
  const bounds=(start,end)=>{const v=Array.from({length:end-start},(_,i)=>local(start+i));return [0,1,2].map(j=>[Math.min(...v.map(p=>p[j])),Math.max(...v.map(p=>p[j]))]);};
  const expected=[[-.3625,-.3275,.805,1.635,.329,.359],[.3275,.3625,.805,1.635,.329,.359],[-.28,.28,.7025,.7375,.3265,.3915]];
  for(let i=0;i<3;i++){const b=bounds(180+i*36,216+i*36).flat();for(let j=0;j<6;j++)assert.ok(Math.abs(b[j]-expected[i][j])<.003);}
  for(let i=0;i<a.count;i++){const [lx,ly,lz]=local(i);assert.ok(Math.hypot(lx,lz)<=.601&&ly>=-.001&&ly<=1.726);}
  mesh.geometry.dispose();mesh.material.dispose();
 }
 for(const opt of [{quality:'low'},{quality:'medium'},{quality:'high',mobile:true},{quality:'ultra',mobile:true}])assert.equal(createPlovdivUrbanServices(tile,()=>7,existing,opt),null);
});
