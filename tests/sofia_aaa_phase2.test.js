'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const THREE=require('three'),root=path.join(__dirname,'..');
function source(name){return fs.readFileSync(path.join(root,'public',name),'utf8');}
async function fromText(text){return import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));}
const roof=()=>fromText(source('sofia_roof_shapes.js'));
const lights=()=>fromText(source('sofia_lighting.js'));
test('real OSM roof:shape source is not inferred; malformed OSM roof:height is ignored',async()=>{
 const {taggedRoof}=await roof();
 assert.equal(taggedRoof({}),null);
 assert.equal(taggedRoof({'roof:shape':'hipped'}),null);
 assert.deepEqual(taggedRoof({'roof:shape':'gabled','roof:height':'3.5 m'}),{shape:'gabled',height:3.5});
 assert.deepEqual(taggedRoof({'roof:shape':'skillion','roof:height':'1000'}),{shape:'skillion',height:null});
});
test('all authenticated OSM roof tags are counted and unsafe shapes stay flat',async()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'data','osm','sofia','streetscape_manifest.json'),'utf8'));
 const street=require('../src/osm/streetscape');
 const {roofPlan}=await roof();
 let tagged=0,renderable=0;
 for(const entry of manifest.tiles){
  const cell=street.tile(entry.id,{roadSourceSha:manifest.sourceSha256,
   roadGraphSha:manifest.roadGraphSha256});
  for(const building of cell.buildings){
   if(!building.roof)continue;
   tagged++;
   assert.ok(['gabled','skillion'].includes(building.roof.shape));
   if(roofPlan(building.outline,0,building.height,building.roof).shape!=='flat')renderable++;
  }
 }
 assert.equal(tagged,manifest.stats.taggedRoofs);
 assert.equal(tagged,347);
 assert.equal(renderable,163);
});
test('gabled roof triangles preserve authentic rectangular footprint and have measured or explicitly estimated rise',async()=>{
 const {roofPlan}=await roof(),outline=[[1,1],[19,1],[19,9],[1,9]];
 const plan=roofPlan(outline,0,12,{shape:'gabled',height:2.5});
 assert.equal(plan.shape,'gabled');
 assert.deepEqual(plan.wallTops,[9.5,9.5,9.5,9.5]);
 assert.equal(plan.faces.length,4);assert.equal(plan.gables.length,2);
 for(const face of plan.faces.concat(plan.gables))
  for(const p of face){
   assert.ok(p[0]>=1&&p[0]<=19);
   assert.ok(p[2]>=1&&p[2]<=9);
   assert.ok(p[1]>=9.5&&p[1]<=12);
  }
 const withoutTag=roofPlan(outline,0,12,null);
 assert.equal(withoutTag.shape,'flat');
 assert.equal(withoutTag.faces.length,0);
});
test('tagged skillion supports pitched walls; nonrectangular or self-inconsistent footprints fall back',async()=>{
 const {roofPlan}=await roof();
 const outline=[[0,0],[12,0],[12,8],[0,8]];
 const skillion=roofPlan(outline,3,12,{shape:'skillion',height:2});
 assert.equal(skillion.shape,'skillion');
 assert.deepEqual(skillion.wallTops,[13,13,15,15]);
 assert.equal(skillion.faces.length,2);
 const irregular=roofPlan([[0,0],[10,0],[10,12],[0,8]],3,12,{shape:'gabled',height:2});
 assert.equal(irregular.shape,'flat');
});
test('sky and wet-road light changes respond to room weather and time of day without false GI claims',async()=>{
 const {lightingState}=await lights();
 const day=lightingState(12,'clear','high'),night=lightingState(0,'clear','high');
 const rain=lightingState(12,'rain','high'),snow=lightingState(12,'snow','high');
 assert.equal(day.reflectionMode,'day');
 assert.equal(night.reflectionMode,'night');
 assert.ok(night.streetlampEmissive>day.streetlampEmissive);
 assert.ok(night.facadeWindowEmissive>day.facadeWindowEmissive);
 assert.ok(rain.asphaltRoughness<day.asphaltRoughness);
 assert.ok(rain.asphaltClearcoat>day.asphaltClearcoat);
 assert.ok(snow.wet>0&&snow.wet<rain.wet);
 assert.ok(lightingState(12,'rain','low').asphaltRoughness>rain.asphaltRoughness);
 assert.ok(lightingState(18.9,'clear','ultra').night>0);
});
test('tagged roof 3D geometry, facade trim and lamp lighting are separate visual layers',async()=>{
 let street=source('sofia_streetscape.js');
 street=street.replace("import * as THREE from '/vendor/three.module.js';",
  'const THREE=globalThis.__SOFIA_TEST_THREE;');
 street=street.replace("import {facadeMaterial,roofMaterial} from '/sofia_facade_pbr.js';",
  'const facadeMaterial=()=>new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide});const roofMaterial=facadeMaterial;');
 street=street.replace("import {roofPlan} from '/sofia_roof_shapes.js';",
  'const roofPlan=globalThis.__SOFIA_TEST_ROOF_PLAN;');
 street=street.replace("import {buildingColors} from '/sofia_building_colors.js';",
  'const buildingColors=(b,f,r)=>({facade:f,roof:r});');
 globalThis.__SOFIA_TEST_THREE=THREE;
 globalThis.__SOFIA_TEST_ROOF_PLAN=(await roof()).roofPlan;
 const {generateStreetFeatures}=await fromText(street);
 const baseData={cell:'0:0',streetscape:{
   buildings:[{id:'7814',height:14,outline:[[2,1],[20,1],[20,11],[2,11]],
     roof:{shape:'gabled',height:2.2}}],trees:[],lamps:[{id:'37',position:[3,17]}]}};
 const high=generateStreetFeatures(baseData,()=>4,{quality:'high'});
 const low=generateStreetFeatures(baseData,()=>4,{quality:'low',lowPower:true});
 const roofs=high.children.find(n=>n.name.startsWith('OSM footprint derived roof'));
 const trim=high.children.find(n=>n.name.includes('architectural lintels'));
 const lamps=high.children.find(n=>n.userData.osmStreetLamp);
 const glass=high.children.find(n=>n.userData.osmWindowGlass);
 const facade=high.children.find(n=>n.name==='OSM building footprints');
 assert.ok(roofs&&trim&&lamps&&glass&&facade);
 assert.equal(facade.geometry.attributes.position.count,facade.geometry.attributes.uv.count);
 assert.equal(roofs.geometry.attributes.position.count,roofs.geometry.attributes.uv.count);
 assert.ok((roofs.geometry.index?.count??roofs.geometry.attributes.position.count)>=12,'4 gabled triangles required');
 assert.equal(low.children.some(n=>n.name.includes('architectural lintels')),false);
 high.traverse(x=>{x.geometry?.dispose();x.material?.dispose();});
 low.traverse(x=>{x.geometry?.dispose();x.material?.dispose();});
});
test('original engine and controls stay untouched; no external game assets or street inventions',()=>{
 const shape=source('sofia_roof_shapes.js');
 const materials=source('sofia_materials.js');
 const light=source('sofia_lighting.js');
 assert.doesNotMatch(shape,/fetch\(|https?:\/\//);
 assert.doesNotMatch(light,/fetch\(|https?:\/\//);
 assert.match(materials,/new THREE\.MeshPhysicalMaterial/);
 assert.match(materials,/variant==='night'/);
 const keys=source('keyboard_controls.js');
 assert.match(keys,/throttle:'KeyW',reverse:'KeyS',left:'KeyA',right:'KeyD',brake:'Space'/);
});
