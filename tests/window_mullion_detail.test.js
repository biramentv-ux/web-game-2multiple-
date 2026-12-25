'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const THREE=require('three');
globalThis.__MULLION_THREE=THREE;
const source=fs.readFileSync(require.resolve('../public/sofia_streetscape.js'),'utf8').replace(/^import .*;$/gm,'');
const prefix='const THREE=globalThis.__MULLION_THREE; const facadeMaterial=()=>new THREE.MeshStandardMaterial(),roofMaterial=facadeMaterial; const roofPlan=(_,base,height)=>({shape:"flat",wallTops:[]}); const buildingColors=(_,facade,roof)=>({facade,roof});\n';
const load=s=>import('data:text/javascript;base64,'+Buffer.from(prefix+s).toString('base64'));
const baseline=source.replace('if(packBuildings&&mullions.length<300*18&&upper-bottom>.3)','if(false)');
const expanded=g=>Array.from(g.index?.array??Array.from({length:g.attributes.position.count},(_,i)=>i),i=>[g.attributes.position.getX(i),g.attributes.position.getY(i),g.attributes.position.getZ(i)]);
function fixture(n){return {cell:'0:0',streetscape:{trees:[],lamps:[],buildings:Array.from({length:n},(_,i)=>{const x=(i%8)*34,z=Math.floor(i/8)*34;return {id:String(i),outline:[[x,z],[x+24,z],[x+24,z+24],[x,z+24]],height:18};})}};}
const dispose=g=>g.traverse(n=>{n.geometry?.dispose();n.material?.dispose();});
test('facade mullions use existing batched trim, preserve other geometry and cap extra detail',async()=>{
 const [current,old]=await Promise.all([load(source),load(baseline)]);
 for(const n of [1,40])for(const [quality,lowPower] of [['low',true],['medium',false],['high',true],['high',false],['ultra',false]]){
  const tile=fixture(n),snapshot=JSON.stringify(tile),options={quality,lowPower};
  const a=old.generateStreetFeatures(tile,()=>0,options),b=current.generateStreetFeatures(tile,()=>0,options);
  assert.equal(JSON.stringify(tile),snapshot);assert.deepEqual(a.children.map(x=>x.name),b.children.map(x=>x.name));
  for(let i=0;i<a.children.length;i++){
   const prev=expanded(a.children[i].geometry),next=expanded(b.children[i].geometry);
   const detail=!lowPower&&['high','ultra'].includes(quality)&&a.children[i].name.includes('lintels');
   assert.deepEqual(next.slice(0,prev.length),prev);
   if(detail){assert.ok(next.length>prev.length);assert.ok(next.length-prev.length<=300*6);assert.equal((next.length-prev.length)%6,0);if(n===40)assert.equal(next.length-prev.length,300*6);}
   else assert.equal(next.length,prev.length);
  }
  dispose(a);dispose(b);
 }
});
