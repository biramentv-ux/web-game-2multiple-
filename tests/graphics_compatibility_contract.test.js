'use strict';
/**
 * Graphics compatibility gate.
 *
 * A graphics quality change is a client-side presentation choice. It must not
 * affect authoritative street coordinates, collision queries, vehicle motion
 * or accepted network inputs. Keep these tests in the default node --test CI.
 */
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const THREE=require('three');
const {CITY_GRAPH,resolveMap}=require('../src/maps');
const {makePlayer,stepPlayer,publicPlayer,safeInput}=require('../src/race');
const {downRayAt,polygonPrismOverlap}=require('../src/osm/collision3d');

const PUBLIC=path.join(__dirname,'..','public');
globalThis.__DYRAK_COMPAT_THREE=THREE;
async function browserModule(name,{osmRoadGeometry=false}={}){
 let source=await fs.readFile(path.join(PUBLIC,name),'utf8');
 source=source.replace("import * as THREE from '/vendor/three.module.js';",
  'const THREE=globalThis.__DYRAK_COMPAT_THREE;');
 if(osmRoadGeometry){
  source=source.replace(/^import .*;\s*$/gm,'');
  source+='\nexport {roadGeometry as __compatRoadGeometry};';
 }
 return import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
}

test('graphics profiles never change shared city road and intersection transforms',async()=>{
 const {buildCityWorld}=await browserModule('city_world.js');
 const {graphicsStagePolicy,cityFourTierLod}=await browserModule('graphics4_policy.js');
 const base=structuredClone(CITY_GRAPH);
 const expectedGraph=JSON.stringify(base);
 let roadMeshes=null;
 for(const quality of ['low','medium','high','ultra']){
  const scene=new THREE.Scene();
  const graph=structuredClone(base);
  assert.equal(buildCityWorld(scene,graph,quality),true);
  const city=scene.children[0];
  const matrices=city.children.slice(0,3).map(mesh=>({
   count:mesh.count,matrix:Array.from(mesh.instanceMatrix.array)
  }));
  if(roadMeshes===null)roadMeshes=matrices;
  else assert.deepEqual(matrices,roadMeshes,quality+' must keep all road transforms');
  assert.equal(JSON.stringify(graph),expectedGraph,quality+' mutated graph');
  const policy=graphicsStagePolicy({quality,mobile:quality==='low'});
  assert.equal(policy.neverCullPhysicsRoad,undefined);
  assert.equal(cityFourTierLod(900,{quality}).neverCullPhysicsRoad,true);
  scene.traverse(node=>{
   node.geometry?.dispose();
   if(node.material)for(const m of Array.isArray(node.material)?node.material:[node.material])m.dispose();
  });
 }
 assert.equal(JSON.stringify(CITY_GRAPH),expectedGraph,'canonical map mutated');
});

test('OSM street geometry and ground collision samples are quality-independent',async()=>{
 const {__compatRoadGeometry:roadGeometry}=await browserModule('osm_world.js',
  {osmRoadGeometry:true});
 const {graphicsStagePolicy,cityFourTierLod}=await browserModule('graphics4_policy.js');
 const tile=Object.freeze({
  cell:'0:0',realOsm:true,
  edges:Object.freeze([
   Object.freeze([0,0,100,0,8,0,0,'osm-road-1:forward']),
   Object.freeze([100,0,0,0,8,0,0,'osm-road-1:reverse']),
   Object.freeze([100,0,100,120,7,0,0,'osm-road-2:forward']),
   Object.freeze([2,4,8,4,9,1,1,'unverified-bridge'])
  ])
 });
 const baseline=JSON.stringify(tile);
 const terrainHeight=(x,z)=>6+x*.001+z*.002;
 const triangle={vertices:[[-2,0,-2],[2,0,-2],[0,0,2]],source:'survey'};
 let expectedVertices=null;
 for(const quality of ['low','medium','high','ultra']){
  graphicsStagePolicy({quality,p95:quality==='ultra'?29:13});
  cityFourTierLod(480,{quality,mobile:quality==='low'});
  const road=roadGeometry(tile,terrainHeight);
  const vertices=Array.from(road.getAttribute('position').array);
  if(expectedVertices===null)expectedVertices=vertices;
  else assert.deepEqual(vertices,expectedVertices,quality+' altered OSM road mesh');
  road.dispose();
  const contact=downRayAt(0,2,0,[triangle]);
  assert.deepEqual(contact,{distance:2,y:0,material:'unknown',source:'survey'});
  assert.equal(JSON.stringify(tile),baseline,'visual LOD mutated received OSM tile');
 }
 assert.equal(expectedVertices.length,36,'duplicate directions/unknown bridges excluded');
});

test('same server inputs produce exactly the same vehicle and collision result on every preset',async()=>{
 const map=resolveMap('neon-harbor');
 const {graphicsStagePolicy,vehicleFourTierLod}=await browserModule('graphics4_policy.js');
 const results=[];
 for(const quality of ['low','medium','high','ultra']){
  const player=makePlayer('compatible-player','Driver',0,map.id);
  for(let tick=0;tick<150;tick++){
   graphicsStagePolicy({quality,mobile:quality==='low',p95:quality==='ultra'?27:16});
   vehicleFourTierLod({quality,distance:tick,localPlayer:true,p95:18});
   player.input=safeInput({
    throttle:tick<90?1:.4,steer:Math.sin(tick/14)*.45,
    brake:tick>125?.24:0,nitro:tick>30&&tick<40
   });
   stepPlayer(player,1/60,map);
  }
  const car=publicPlayer(player);
  const prism={polygon:[[-300,-300],[300,-300],[300,300],[-300,300]],
   bottom:-5,top:15};
  const hit=polygonPrismOverlap({
   x:car.x,z:car.z,y:0,yaw:car.yaw,width:2,length:4.7,height:1.6
  },prism);
  results.push({car,hit});
 }
 for(const value of results.slice(1))assert.deepEqual(value,results[0]);
});

test('graphics quality cannot enter authoritative input or player snapshot',()=>{
 const malicious={
  throttle:.8,brake:0,steer:.3,nitro:true,
  quality:'ultra',renderQuality:'ultra',fps:500,
  x:900000,z:900000,yaw:0,speed:999,collisionRadius:0,
  serverTick:-1,physicsMode:'none',mapId:'another-world'
 };
 assert.deepEqual(safeInput(malicious),{
  throttle:.8,brake:0,reverse:false,steer:.3,nitro:true,
  handbrake:false,focus:false
 });
 const p=makePlayer('locked','Driver',1,'neon-harbor');
 assert.equal(Object.keys(publicPlayer(p)).some(key=>
  /^(quality|renderQuality|fps|collisionRadius|physicsMode)$/.test(key)),false);
});

test('changing graphics quality only rebuilds presentation, never sends network updates',async()=>{
 const game=await fs.readFile(path.join(PUBLIC,'game.js'),'utf8');
 const match=game.match(/\$\('graphics'\)\.addEventListener\('change',\s*\(\)\s*=>\s*\{([\s\S]*?)\n\}\);/);
 assert.ok(match,'graphics change handler must remain identifiable for contract QA');
 assert.match(match[1],/environment\(room\?\.mapId \|\| selectedMapId\)/);
 assert.doesNotMatch(match[1],/\b(?:send|socket\.send|stepPlayer|stepVehicle|resetPlayer)\s*\(/);
 assert.doesNotMatch(match[1],/\b(?:latestCars|remotePhysicsSnapshots|localInputReplay|room)\s*=/);
 assert.match(game,/send\(\{type:'input',seq,input\}\)/);
});
