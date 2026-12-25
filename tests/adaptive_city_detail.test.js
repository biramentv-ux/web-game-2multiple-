'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=file=>fs.readFileSync(path.join(__dirname,'../public',file),'utf8');
const moduleText=text=>import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
const load=file=>moduleText(source(file));
globalThis.__LOD_TEST_THREE=require('three');
async function geometryHelpers(){
 const three='const THREE=globalThis.__LOD_TEST_THREE;\n';
 const strip=file=>source(file).replace(/^import .*;$/gm,'');
 globalThis.__LOD_TEST_FACADE=await moduleText(three+strip('sofia_facade_pbr.js'));
 globalThis.__LOD_TEST_ROOFS=await load('sofia_roof_shapes.js');
 globalThis.__LOD_TEST_COLORS=await load('sofia_building_colors.js');
 const streets=await moduleText(three+
  'const {facadeMaterial,roofMaterial}=globalThis.__LOD_TEST_FACADE;\n'+
  'const {roofPlan}=globalThis.__LOD_TEST_ROOFS;\n'+
  'const {buildingColors}=globalThis.__LOD_TEST_COLORS;\n'+strip('sofia_streetscape.js'));
 const world=await moduleText(three+strip('osm_world.js')+'\nexport {surfaceGrid,roadPaint};');
 return {...streets,...world};
}
const tiers=['low','medium','high','ultra'];
test('adaptive city detail preserves every normal-load LOD decision and all near detail',async()=>{
 const {cityFourTierLod,graphicsStagePolicy}=await load('graphics4_policy.js');
 for(const quality of tiers)for(const mobile of [false,true]){
  const p=graphicsStagePolicy({quality,mobile,p95:16});
  for(const distance of [0,1,30,59,60,65,66,119,120,143,259,260,469,470,800,Infinity]){
   const lod=cityFourTierLod(distance,{quality,mobile,p95:16});
   const b=p.cityLodDistances;
   const stage=distance<b[0]?0:distance<b[1]?1:distance<b[2]?2:3;
   assert.equal(lod.level,stage);
   assert.equal(lod.windows,stage<=1&&p.effective!=='low');
   assert.equal(lod.trim,stage===0&&['high','ultra'].includes(p.effective));
   assert.equal(lod.roadPaint,stage<=2);
   assert.equal(lod.neverCullPhysicsRoad,true);
   const stressed=cityFourTierLod(distance,{quality,mobile,p95:45});
   assert.equal(stressed.level,stage);
   assert.equal(stressed.neverCullPhysicsRoad,true);
   for(const flag of ['windows','trim','urban','roadPaint']){
    assert.ok(!stressed[flag]||lod[flag],flag+' cannot increase while stressed');
    if(distance===0&&flag!=='urban')assert.equal(stressed[flag],lod[flag]);
   }
  }
  assert.deepEqual(cityFourTierLod(0,{quality,mobile}),cityFourTierLod(0,{quality,mobile,p95:NaN}));
 }
});
test('real Plovdiv Center cell bounds shed farther cosmetics under measured frame pressure, never source tiles',async t=>{
 const maps=require('../src/maps'),world=require('../src/osm/plovdiv_world');
 if(!maps.MAPS['plovdiv-osm']){t.skip('Verified Plovdiv data unavailable');return;}
 const {cityFourTierLod,graphicsStagePolicy}=await load('graphics4_policy.js');
 const {cityDetailPolicy}=await load('sofia_urban_policy.js');
 const spawn=maps.spawnPosition('plovdiv-osm',0,'Center');
 const cells=world.tileAround(spawn.x,spawn.z,1);
 const {surfaceGrid,roadPaint,generateStreetFeatures}=await geometryHelpers();
 let before={windows:0,trim:0,paint:0},after={windows:0,trim:0,paint:0};
 let meshBefore={windowTriangles:0,trimTriangles:0,paintSegments:0},meshAfter={windowTriangles:0,trimTriangles:0,paintSegments:0};
 for(const cell of cells){
  const tile=world.tilePayload(cell),[ix,iz]=cell.split(':').map(Number);
  const bytes=JSON.stringify(tile),d=Math.hypot(
   Math.max(ix*512-spawn.x,0,spawn.x-(ix+1)*512),
   Math.max(iz*512-spawn.z,0,spawn.z-(iz+1)*512));
  // Compare exact previous LOD behavior at the same stressed input (32 ms),
  // including its pre-existing legacy radius gate, not healthy vs stressed.
  const legacy=cityDetailPolicy('ultra',d,32);
  const p=graphicsStagePolicy({quality:'ultra',p95:32});
  const b=p.cityLodDistances,stage=d<b[0]?0:d<b[1]?1:d<b[2]?2:3;
  const newLod=cityFourTierLod(d,{quality:'ultra',p95:32});
  const surface=surfaceGrid(tile);assert.ok(surface);
  const street=generateStreetFeatures(tile,surface.height,{quality:'ultra'});
  const window=street.children.find(n=>n.name==='OSM wall approximate window panes');
  const trim=street.children.find(n=>n.name==='Approximate architectural lintels and window sills');
  const paint=roadPaint(tile,surface.height);
  const pairs=[
   ['windows','windowTriangles',window,3,legacy.windows&&stage<=1&&p.effective!=='low',legacy.windows&&newLod.windows],
   ['trim','trimTriangles',trim,3,legacy.trim&&stage===0&&['high','ultra'].includes(p.effective),legacy.trim&&newLod.trim],
   ['paint','paintSegments',paint,2,stage<=2,newLod.roadPaint]
  ];
  for(const [kind,metric,mesh,div,oldOn,newOn] of pairs){
   if(!mesh)continue;
   const count=(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/div;
   assert.ok(Number.isInteger(count)&&count>0);
   before[kind]+=Number(oldOn);after[kind]+=Number(newOn);
   meshBefore[metric]+=oldOn?count:0;meshAfter[metric]+=newOn?count:0;
  }
  surface.geo.dispose();
  if(paint){paint.geometry.dispose();paint.material.dispose();}
  street.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
  assert.equal(newLod.neverCullPhysicsRoad,true);
  assert.equal(JSON.stringify(tile),bytes);
 }
 assert.equal(cells.length,9);
 assert.ok(after.windows<before.windows||after.trim<before.trim||after.paint<before.paint);
 for(const key of Object.keys(before))assert.ok(after[key]<=before[key]);
 assert.ok(meshAfter.trimTriangles<meshBefore.trimTriangles);
 assert.ok(meshAfter.paintSegments<meshBefore.paintSegments);
 t.diagnostic(JSON.stringify({cells:cells.length,spawn,before,after,meshBefore,meshAfter,
  scope:'actual constructed cosmetic geometry eligible for drawing, not GPU draw calls or FPS'}));
});
