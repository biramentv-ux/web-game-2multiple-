'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const THREE=require('three');
const read=f=>fs.readFileSync(path.join(__dirname,'../public',f),'utf8').replace(/^import .*;$/gm,'');
const asModule=s=>import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
globalThis.__PD_DETAIL_THREE=THREE;
const three='const THREE=globalThis.__PD_DETAIL_THREE;\n';
async function load(){
 globalThis.__PD_FACADE=await asModule(three+read('sofia_facade_pbr.js'));
 globalThis.__PD_ROOF=await asModule(read('sofia_roof_shapes.js'));
 globalThis.__PD_COLOR=await asModule(read('sofia_building_colors.js'));
 const prefix=three+'const {facadeMaterial,roofMaterial}=globalThis.__PD_FACADE;\nconst {roofPlan}=globalThis.__PD_ROOF;\nconst {buildingColors}=globalThis.__PD_COLOR;\n';
 return {...await asModule(prefix+read('sofia_streetscape.js')),
  ...await asModule(three+read('osm_world.js')+'\nexport {surfaceGrid};')};
}
const wall='OSM building footprints',roof='OSM footprint derived roof polygons / heights approximate',
 trim='Approximate architectural lintels and window sills',windows='OSM wall approximate window panes';
const dispose=g=>g.traverse(n=>{n.geometry?.dispose();n.material?.dispose();});
function expanded(g,name){
 const a=g.attributes[name],idx=g.index?.array;
 if(!idx)return a.array;
 const out=new Float32Array(idx.length*a.itemSize);
 for(let i=0;i<idx.length;i++)for(let j=0;j<a.itemSize;j++)out[i*a.itemSize+j]=a.array[idx[i]*a.itemSize+j];
 return out;
}
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength);
const digest=a=>crypto.createHash('sha256').update(bytes(a)).digest('hex');
function exact(a,b,label){
 assert.equal(a.length,b.length,label+' length');
 assert.equal(digest(a),digest(b),label+' exact expanded data');
}
function compare(before,after,detail){
 let extra=0;
 for(const old of before.children){
  const next=after.getObjectByName(old.name);assert.ok(next,old.name);
  assert.equal(next.castShadow,old.castShadow);assert.equal(next.receiveShadow,old.receiveShadow);
  if(old.name===windows&&detail){assert.equal(next.material.roughness,.32);assert.equal(next.material.metalness,.08);}
  else{assert.equal(next.material.roughness,old.material.roughness);assert.equal(next.material.metalness,old.material.metalness);}
  const a=old.geometry,b=next.geometry;
  for(const name of Object.keys(a.attributes)){
   const aa=expanded(a,name),bb=expanded(b,name);
   if(detail&&[trim,windows].includes(old.name)){
    if(name!=='color')exact(aa,bb.subarray(0,aa.length),old.name+' '+name);
    if(name==='position'){
     const added=(bb.length-aa.length)/9;
     assert.ok(added>=0&&added<=(old.name===trim?640:200));extra+=added;
    }
   }else if(!detail||old.name!==wall||name!=='color')exact(aa,bb,old.name+' '+name);
  }
  if(old.instanceMatrix)exact(old.instanceMatrix.array,next.instanceMatrix.array,'instances');
 }
 const added=after.children.filter(n=>!before.getObjectByName(n.name));
 assert.ok(added.every(n=>detail&&n.name===windows));
 for(const m of added){const count=(m.geometry.index?.count??m.geometry.attributes.position.count)/3;assert.ok(count<=200);extra+=count;}
 assert.ok(extra<=840);
 return extra;
}
const box=(x,z)=>[[x,z],[x+12,z],[x+12,z+8],[x,z+8]];
const fixture={cell:'0:0',streetscape:{trees:[],lamps:[],buildings:[
 {id:'house',kind:'house',outline:box(20,20),height:4.8},
 {id:'apartments',kind:'apartments',outline:box(40,20),height:18},
 {id:'retail',kind:'retail',outline:box(60,20),height:9},
 {id:'unknown',kind:'yes',outline:box(80,20),height:9},
 {id:'tagged',kind:'house',outline:box(100,20),height:9,appearance:{facade:'#123456',roof:'#abcdef'}}
]}};
test('Plovdiv original architectural finishes vary by truthful use tags and preserve tagged colors',async()=>{
 const {generateStreetFeatures,plovdivFacadeStyle}=await load();
 assert.notDeepEqual(plovdivFacadeStyle('house'),plovdivFacadeStyle('apartments'));
 assert.notDeepEqual(plovdivFacadeStyle('retail'),plovdivFacadeStyle('apartments'));
 assert.deepEqual(plovdivFacadeStyle('yes'),plovdivFacadeStyle(undefined));
 const tagged={...fixture,streetscape:{...fixture.streetscape,buildings:[fixture.streetscape.buildings[4]]}};
 const a=generateStreetFeatures(tagged,()=>0,{quality:'high',city:'sofia'}),b=generateStreetFeatures(tagged,()=>0,{quality:'high',city:'plovdiv'});
 exact(expanded(a.getObjectByName(wall).geometry,'color'),expanded(b.getObjectByName(wall).geometry,'color'),'tagged wall');
 exact(expanded(a.getObjectByName(roof).geometry,'color'),expanded(b.getObjectByName(roof).geometry,'color'),'tagged roof');
 dispose(a);dispose(b);
});
test('new Plovdiv plinths, side frames and short-house windows stay bounded; mobile and lower tiers unchanged',async()=>{
 const {generateStreetFeatures}=await load(),saved=JSON.stringify(fixture);
 for(const [quality,lowPower] of [['low',true],['medium',false],['high',true],['high',false],['ultra',false]]){
  const opts={quality,lowPower},detail=!lowPower&&['high','ultra'].includes(quality);
  const a=generateStreetFeatures(fixture,()=>0,{...opts,city:'sofia'}),b=generateStreetFeatures(fixture,()=>0,{...opts,city:'plovdiv'});
  const extra=compare(a,b,detail);
  if(detail){
   assert.ok(extra>0);assert.notEqual(digest(expanded(a.getObjectByName(wall).geometry,'color')),digest(expanded(b.getObjectByName(wall).geometry,'color')));
   assert.ok(expanded(b.getObjectByName(windows).geometry,'position').length>expanded(a.getObjectByName(windows).geometry,'position').length);
  }else assert.equal(extra,0);
  assert.equal(JSON.stringify(fixture),saved);
  dispose(a);dispose(b);
 }
});
test('tagged apartment and commercial facades receive original floor bands within the existing trim budget',async()=>{
 const {generateStreetFeatures}=await load();
 const render=kind=>generateStreetFeatures({cell:'0:0',streetscape:{trees:[],lamps:[],buildings:[{id:'one',kind,outline:box(20,20),height:18}]}},()=>0,{quality:'ultra',city:'plovdiv'});
 const a=render('apartments'),b=render('yes'),c=render('retail');
 const count=g=>expanded(g.getObjectByName(trim).geometry,'position').length;
 // Same original walls and windows; only tagged archetypes add floor bands.
 assert.ok(count(a)>count(b));assert.equal(count(a),count(c));
 assert.ok((count(a)-count(b))/9<=160);
 for(const g of [a,b,c])dispose(g);
});
test('actual Plovdiv OSM tiles across all four districts: identical structural triangles and other objects',async t=>{
 const {generateStreetFeatures,surfaceGrid}=await load(),maps=require('../src/maps'),world=require('../src/osm/plovdiv_world');
 const cells=new Set(maps.MAPS['plovdiv-osm'].districts.flatMap(d=>{
  const spawn=maps.spawnPosition('plovdiv-osm',0,d);return world.tileAround(spawn.x,spawn.z,1);
 }));
 let extra=0,buildings=0,bodyTriangles=0;
 for(const key of cells){
  const tile=world.tilePayload(key),saved=JSON.stringify(tile),surface=surfaceGrid(tile);assert.ok(surface);
  buildings+=tile.streetscape?.buildings?.length||0;
  const a=generateStreetFeatures(tile,surface.height,{quality:'ultra',city:'sofia'}),b=generateStreetFeatures(tile,surface.height,{quality:'ultra',city:'plovdiv'});
  extra+=compare(a,b,true);
  const g=a.getObjectByName(wall)?.geometry;
  if(g)bodyTriangles+=(g.index?.count??g.attributes.position.count)/3;
  assert.equal(JSON.stringify(tile),saved);
  dispose(a);dispose(b);surface.geo.dispose();
 }
 assert.ok(cells.size>=20&&buildings>0&&extra>0&&bodyTriangles>0);
 t.diagnostic(JSON.stringify({cells:cells.size,sourceBuildings:buildings,unchangedBodyTriangles:bodyTriangles,extraCosmeticTriangles:extra,capPerTile:840}));
});
