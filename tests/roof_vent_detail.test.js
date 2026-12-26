'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const THREE=require('three');
globalThis.__VENT_THREE=THREE;
const source=fs.readFileSync(require.resolve('../public/sofia_streetscape.js'),'utf8').replace(/^import .*;$/gm,'');
const prefix='const THREE=globalThis.__VENT_THREE; const facadeMaterial=()=>new THREE.MeshStandardMaterial(),roofMaterial=facadeMaterial; const roofPlan=(_,base,height,roof)=>({shape:roof?.shape??"flat",wallTops:[],faces:[],gables:[]}); const buildingColors=(_,facade,roof)=>({facade,roof});\n';
const load=s=>import('data:text/javascript;base64,'+Buffer.from(prefix+s).toString('base64'));
const baseline=source.replace('if(packBuildings&&ventVertices.length<64*24*9&&height>=7)','if(false)');
const name='Original approximate flat roof ventilation housings';
const outline=[[0,0],[22,0],[22,7],[7,7],[7,22],[0,22]];
const fixture=(n)=>({cell:'0:0',streetscape:{trees:[],lamps:[],buildings:Array.from({length:n},(_,i)=>({id:String(i),outline:outline.map(([x,z])=>[x+i*30,z]),height:18,roof:{shape:'flat'}}))}});
const expanded=g=>Array.from(g.index?.array??Array.from({length:g.attributes.position.count},(_,i)=>i),i=>[g.attributes.position.getX(i),g.attributes.position.getY(i),g.attributes.position.getZ(i)]);
test('flat roof ventilation mesh is bounded and confined to concave footprint, existing meshes byte-equivalent',async()=>{
 const [current,old]=await Promise.all([load(source),load(baseline)]);
 for(const n of [1,80])for(const [quality,lowPower] of [['low',true],['medium',false],['high',true],['high',false],['ultra',false]]){
  const tile=fixture(n),snapshot=JSON.stringify(tile),options={quality,lowPower};
  const a=old.generateStreetFeatures(tile,()=>0,options),b=current.generateStreetFeatures(tile,()=>0,options);
  assert.equal(JSON.stringify(tile),snapshot);
  const vents=b.getObjectByName(name),detail=!lowPower&&['high','ultra'].includes(quality);
  assert.equal(!!vents,detail);assert.equal(b.children.length,a.children.length+(detail?1:0));
  for(const mesh of a.children){
   const now=b.getObjectByName(mesh.name);
   assert.deepEqual(expanded(now.geometry),expanded(mesh.geometry));
  }
  if(vents){
   assert.ok(vents.geometry.index);
   assert.equal(vents.geometry.index.count,Math.min(n,64)*24*3);
   assert.equal(vents.material.map,null);
   for(const [x,y,z] of expanded(vents.geometry)){
    const local=x%30;
    assert.ok(local>=0&&local<=22&&z>=0&&z<=22&&(local<=7||z<=7));
    assert.ok(y>=17.84&&y<=18.71);
   }
  }
  for(const root of [a,b])root.traverse(m=>{m.geometry?.dispose();m.material?.dispose();});
 }
});
test('narrow, short and nonflat roofs cannot get ventilation geometry',async()=>{
 const {generateStreetFeatures}=await load(source);
 const tile=fixture(3);
 tile.streetscape.buildings[0].outline=[[0,0],[2,0],[2,20],[0,20]];
 tile.streetscape.buildings[1].height=5;
 tile.streetscape.buildings[2].roof.shape='gabled';
 assert.equal(generateStreetFeatures(tile,()=>0,{quality:'ultra'}).getObjectByName(name),undefined);
});
