'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const THREE=require('three');
globalThis.__DYRAK_MAPPED_THREE=THREE;
// Resolve both source modules through data URLs, keeping browser imports real.
const modUrl=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const mappedDataUrl=modUrl(fs.readFileSync(path.join(__dirname,'../public/plovdiv_mapped_objects_data.js'),'utf8'));
const mappedModuleUrl=modUrl(fs.readFileSync(path.join(__dirname,'../public/plovdiv_mapped_objects.js'),'utf8')
 .replace("import * as THREE from '/vendor/three.module.js';","const THREE=globalThis.__DYRAK_MAPPED_THREE;")
 .replace("from '/plovdiv_mapped_objects_data.js'","from '"+mappedDataUrl+"'"));

const source=fs.readFileSync(path.join(__dirname,'../public/city_osm_features.js'),'utf8');
globalThis.__DYRAK_SIGNAL_TEST_THREE=THREE;
const modulePromise=import('data:text/javascript;base64,'+Buffer.from(source.replace(
 "import * as THREE from '/vendor/three.module.js';",'const THREE=globalThis.__DYRAK_SIGNAL_TEST_THREE;').replace("from '/plovdiv_mapped_objects.js'","from '"+mappedModuleUrl+"'")).toString('base64'));
const marker=(i)=>({v:[i*2,i*3]});
const tile={city:'Sofia',urbanFeatures:{signals:Array.from({length:110},(_,i)=>marker(i))}};
const height=(x,z)=>2+x/10-z/20;
const fixtureName='OSM traffic signal nodes / approximate visual fixtures, NOT real light timing';
const visorName='Illustrative signal lens visor / no surveyed heading or real phase';
const matrix=new THREE.Matrix4(),point=new THREE.Vector3();
function translation(mesh,i){
 mesh.getMatrixAt(i,matrix);
 return point.setFromMatrixPosition(matrix).toArray();
}
function near(a,b){
 assert.equal(a.length,b.length);
 for(let i=0;i<a.length;i++)assert.ok(Math.abs(a[i]-b[i])<1e-5,`${a[i]} vs ${b[i]}`);
}
test('desktop High and Ultra add one bounded instanced visor with existing head material',async()=>{
 const {generateCityOsmFeatures}=await modulePromise;
 for(const [quality,count] of [['high',55],['ultra',90]]){
  const root=generateCityOsmFeatures(tile,height,{quality});
  const fixture=root.getObjectByName(fixtureName),visor=fixture.getObjectByName(visorName);
  assert.equal(fixture.children.length,4);
  assert.equal(visor.count,count);
  assert.equal(fixture.children[0].count,count);
  assert.equal(visor.material,fixture.children[1].material);
  assert.equal(visor.material.map,null);
  assert.equal(root.userData.cityFeatureSummary.signals,count);
  assert.ok(visor.geometry.attributes.position.count/3<=68);
  assert.ok(visor.geometry.attributes.position.count/3*count<=6120);
  visor.geometry.computeBoundingBox();
  near(visor.geometry.boundingBox.min.toArray(),[-.16,0,0]);
  near(visor.geometry.boundingBox.max.toArray(),[.16,.16,.20]);
  for(let i=0;i<count;i++){
   const [x,z]=tile.urbanFeatures.signals[i].v;
   near(translation(visor,i),[x,height(x,z)+3.1,z+.16]);
   near(translation(fixture.children[1],i),[x,height(x,z)+3.1,z]);
   near(translation(fixture.children[2],i),[x,height(x,z)+3.1,z+.18]);
  }
 }
});
test('Low, Medium and coarse-pointer/mobile preserve existing fixture geometry and marker caps',async()=>{
 const {generateCityOsmFeatures}=await modulePromise;
 for(const [quality,mobile,count] of [['low',false,22],['medium',false,55],
  ['low',true,22],['medium',true,22],['high',true,22],['ultra',true,22]]){
  const fixture=generateCityOsmFeatures(tile,height,{quality,mobile}).getObjectByName(fixtureName);
  assert.equal(fixture.children.length,3);
  assert.equal(fixture.getObjectByName(visorName),undefined);
  assert.deepEqual(fixture.children.map(m=>m.count),[count,count,count]);
  assert.deepEqual(fixture.children.map(m=>m.geometry.type),
   ['CylinderGeometry','BoxGeometry','SphereGeometry']);
 }
});
test('visors use only accepted source nodes and finite sampled heights; no fabricated fixtures',async()=>{
 const {generateCityOsmFeatures}=await modulePromise;
 const input={city:'Plovdiv',urbanFeatures:{signals:[{v:[2,3]},{v:[NaN,4]},{v:[8,9]},
  {v:[1,2,3]},null]}};
 const root=generateCityOsmFeatures(input,(x,z)=>x===8?NaN:height(x,z),{quality:'ultra'});
 const fixture=root.getObjectByName(fixtureName);
 assert.equal(root.userData.cityFeatureSummary.signals,1);
 near(translation(fixture.getObjectByName(visorName),0),[2,height(2,3)+3.1,3+.16]);
 const empty=generateCityOsmFeatures({urbanFeatures:{signals:[]}},height,{quality:'ultra'});
 assert.equal(empty.getObjectByName(fixtureName),undefined);
});
