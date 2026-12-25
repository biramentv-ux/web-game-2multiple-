'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const THREE=require('three');
const root=path.join(__dirname,'..');
function read(name){return fs.readFileSync(path.join(root,'public',name),'utf8');}
async function asModule(name,{withThree=false,withFacade=false}={}){
 let source=read(name);
 if(withThree)source=source.replace(
  "import * as THREE from '/vendor/three.module.js';",
  'const THREE=globalThis.__DYRAK_THREE;');
 if(withFacade)source=source.replace(
  "import {facadeMaterial,roofMaterial} from '/sofia_facade_pbr.js';",
  'const facadeMaterial=()=>new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});'+
  'const roofMaterial=facadeMaterial;');
 source=source.replace(
  "import {buildingColors} from '/sofia_building_colors.js';",
  'const buildingColors=(b,f,r)=>({facade:f,roof:r});');
 source=source.replace(
  "import {roofPlan} from '/sofia_roof_shapes.js';",
  'const roofPlan=(outline,base,height)=>({shape:"flat",wallTops:outline.map(()=>base+height),faces:[],gables:[]});');
 globalThis.__DYRAK_THREE=THREE;
 return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}
test('real Sofia OSM streetscape preserves polygon UV counts and separate roofs for PBR material',async()=>{
 const {generateStreetFeatures}=await asModule('sofia_streetscape.js',{withThree:true,withFacade:true});
 const tile={cell:'0:0',streetscape:{
  buildings:[
   {id:'123456789',outline:[[0,0],[11,0],[11,9],[0,9]],height:14},
   {id:'123456790',outline:[[22,6],[29,6],[29,17],[22,17]],height:11}
  ],trees:[],lamps:[]
 }};
 const group=generateStreetFeatures(tile,()=>4,{quality:'high'});
 const walls=group.children.find(c=>c.name==='OSM building footprints');
 const roof=group.children.find(c=>c.name.startsWith('OSM footprint derived roof'));
 assert.ok(walls&&roof);
 assert.equal(walls.geometry.attributes.uv.count,walls.geometry.attributes.position.count);
 assert.equal(roof.geometry.attributes.uv.count,roof.geometry.attributes.position.count);
 assert.ok((walls.geometry.index?.count??walls.geometry.attributes.position.count)>=24);
 assert.ok((roof.geometry.index?.count??roof.geometry.attributes.position.count)>=6);
 group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
});
test('pedestrians sample exact OSM walkway endpoints, no invented crossing links',async()=>{
 const {selectFootwayWalkers,walkerPosition}=await asModule('sofia_pedestrians.js',{withThree:true});
 const original=[];
 for(let i=0;i<100;i++){
  original.push({id:'9076543:'+i,kind:'footway',
   from:[i*30,0],to:[i*30+26,1]});
 }
 const walkers=selectFootwayWalkers(original,'high');
 assert.ok(walkers.length>2);
 assert.ok(walkers.length<=16);
 assert.equal(selectFootwayWalkers(original,'low').length,0);
 assert.ok(selectFootwayWalkers(original,'ultra').length>walkers.length);
 const one=walkers[0];
 for(const sec of [0,.5,1.3,25,90]){
  const pos=walkerPosition(one,sec);
  assert.ok(pos.x>=Math.min(one.a[0],one.b[0])-1e-8);
  assert.ok(pos.x<=Math.max(one.a[0],one.b[0])+1e-8);
  assert.ok(pos.z>=Math.min(one.a[1],one.b[1])-1e-8);
  assert.ok(pos.z<=Math.max(one.a[1],one.b[1])+1e-8);
 }
 const rejected=selectFootwayWalkers([
  {id:'wrong',kind:'footway',from:[0,0],to:[40,0]},
  {id:'27:1',kind:'motorway',from:[0,0],to:[40,0]},
  {id:'27:2',kind:'footway',from:[0,0],to:[1000000,0]}],'ultra');
 assert.equal(rejected.length,0);
});
test('local frame pacing P95 is exact 60 FPS gate, no phantom certification',async()=>{
 const {createFramePacing,FRAME_60HZ_MS,percentile}=await asModule('graphics_pacing.js');
 assert.ok(FRAME_60HZ_MS>16&&FRAME_60HZ_MS<17);
 const p=createFramePacing({maxSamples:60,targetFps:60});
 for(let i=0;i<60;i++)p.record(16);
 let report=p.snapshot();
 assert.equal(report.p95,16);
 assert.equal(report.meetsTarget,true);
 assert.equal(report.avgFps,63);
 for(let i=0;i<60;i++)p.record(34);
 report=p.snapshot();
 assert.equal(report.meetsTarget,false);
 assert.equal(report.p95,34);
 assert.equal(percentile([3,5,7,9],.75),7);
});
test('facade maps use repeat UV, authored non-color roughness and normal data, no remote textures',()=>{
 const source=read('sofia_facade_pbr.js');
 const osm=read('osm_world.js');
 const game=read('game.js');
 assert.match(source,/THREE\.NoColorSpace/);
 assert.match(source,/normalMap:toMap/);
 assert.match(source,/roughnessMap:toMap/);
 assert.match(source,/THREE\.DataTexture/);
 assert.match(source,/sharedSofiaTexture=true/);
 assert.match(osm,/updateOsmStreetLife/);
 assert.match(game,/pacing\.record\(actualMs\)/);
 assert.doesNotMatch(source,/fetch\(|https?:\/\//);
});
