'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../public/osm_world.js'),'utf8').replace(/^import .*;$/gm,'');
globalThis.__DRAPE_THREE=require('three');
const load=()=>import('data:text/javascript;base64,'+Buffer.from('const THREE=globalThis.__DRAPE_THREE;\n'+src+'\nexport {roadGeometry as testRoadGeometry};').toString('base64'));
function surface(tile,x,z){
 const {n,values:v}=tile.terrain,[cx,cz]=tile.cell.split(':').map(Number),step=512/(n-1);
 const u=Math.max(0,Math.min(n-1,(x-cx*512)/step)),q=Math.max(0,Math.min(n-1,(z-cz*512)/step));
 const i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(q)),s=u-i,t=q-j;
 const a=v[j*n+i],b=v[j*n+i+1],c=v[(j+1)*n+i+1],d=v[(j+1)*n+i];
 return s>=t?a+(b-a)*s+(c-b)*t:a+(d-a)*t+(c-d)*s;
}
function area(poly){return Math.abs(poly.reduce((sum,p,i)=>{
 const q=poly[(i+1)%poly.length];return sum+p[0]*q[1]-p[1]*q[0];
},0))/2;}
function verify(tile,corners,faces,lift){
 assert.ok(faces.length>=3&&faces.length%3===0);
 let sum=0;
 for(let i=0;i<faces.length;i+=3){
  const tri=faces.slice(i,i+3),center=[0,1,2].map(k=>tri.reduce((s,p)=>s+p[k],0)/3);
  sum+=area(tri.map(p=>[p[0],p[2]]));
  for(const [x,y,z] of [...tri,center]){
   assert.ok(Number.isFinite(y)&&Math.abs(y-surface(tile,x,z)-lift)<1e-7,'exact height over rendered terrain');
  }
 }
 assert.ok(Math.abs(sum-area(corners))<1e-6*Math.max(1,area(corners)),'identical horizontal footprint area');
}
test('road drape follows exact terrain triangle planes and retains horizontal footprint across cell fringes',async()=>{
 const {drapeRoadFootprint}=await load(),tile={cell:'0:0',terrain:{n:3,values:[0,12,4,21,-4,18,3,33,1]}};
 for(const corners of [
  [[10,80],[480,400],[474,408],[4,88]],
  [[-8,20],[480,320],[480,335],[-8,35]],
  [[-4,-6],[8,-6],[8,8],[-4,8]],
  [[506,507],[530,507],[530,530],[506,530]],
  [[520,520],[528,520],[528,528],[520,528]]
 ]){
  const f=drapeRoadFootprint(tile,corners,.063);
  verify(tile,corners,f,.063);
 }
 assert.equal(drapeRoadFootprint({cell:'0:0'},[[0,0],[1,0],[1,1],[0,1]],.063),null);
});
test('real Plovdiv Center streamed OSM strips are projected over identical footprint without ground penetration',async t=>{
 const maps=require('../src/maps'),world=require('../src/osm/plovdiv_world');
 if(!maps.MAPS['plovdiv-osm']){t.skip('Verified Plovdiv data unavailable');return;}
 const {drapeRoadFootprint}=await load();
 const spawn=maps.spawnPosition('plovdiv-osm',0,'Center');
 let segments=0,faces=0,oldBuried=0,oldSamples=0;
 for(const cell of world.tileAround(spawn.x,spawn.z,1)){
  const tile=world.tilePayload(cell);
  for(const [x,z,bx,bz,width,layer,flag] of tile.edges){
   if(flag||layer!==0)continue;
   const dx=bx-x,dz=bz-z,len=Math.hypot(dx,dz);if(len<.02)continue;
   const offset=Math.min(width/2,8),px=dz/len*offset,pz=-dx/len*offset;
   const corners=[[x+px,z+pz],[bx+px,bz+pz],[bx-px,bz-pz],[x-px,z-pz]];
   const f=drapeRoadFootprint(tile,corners,.063);
   verify(tile,corners,f,.063);
   segments++;faces+=f.length/3;
   // Old visual strip interpolated endpoints; representative center samples
   // establish actual non-flat terrain, independent of the new clipper.
   for(const s of [.25,.5,.75]){
    const y=surface(tile,x,z)*(1-s)+surface(tile,bx,bz)*s+.063;
    if(surface(tile,x+dx*s,z+dz*s)-y>.1)oldBuried++;
    oldSamples++;
   }
  }
 }
 assert.ok(segments>1000);
 assert.ok(oldBuried>0);
 assert.ok(faces<segments*18,'bounded tessellation over actual center tiles');
 t.diagnostic(JSON.stringify({segments,faces,oldBuried,oldSamples}));
});

test('integrated drape retains road UVs, deduplication and fail-closed bridges; default Sofia geometry unchanged',async()=>{
 const {testRoadGeometry:road}=await load();
 const tile={cell:'0:0',terrain:{n:3,values:[0,12,4,21,-4,18,3,33,1]},edges:[
  [10,80,480,400,8,0,0,'p:forward'],
  [480,400,10,80,8,0,0,'p:reverse'],
  [10,80,480,400,8,1,1,'bad-bridge'],
  [10,80,480,400,8,0,2,'bad-tunnel']]};
 const h=(x,z)=>surface(tile,x,z),d=road(tile,h,{drape:true}),old=road(tile,h);
 const pos=d.attributes.position,uv=d.attributes.uv;
 assert.ok(pos.count>6);assert.equal(old.attributes.position.count,6);
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  assert.ok(Math.abs(y-surface(tile,x,z)-.063)<.0001);
  assert.ok(Math.abs(uv.getX(i)-x/12)<.00001);
  assert.ok(Math.abs(uv.getY(i)-z/12)<.00001);
 }
 d.dispose();old.dispose();
 assert.match(src,/const drape=activeCity==='plovdiv'/);
});
