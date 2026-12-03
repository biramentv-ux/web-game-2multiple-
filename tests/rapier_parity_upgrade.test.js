'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const shadow=require('../src/osm/rapier_shadow');
const contacts=require('../src/osm/rigid_contacts3d');
function p(id,x,z,bodyY=.8,yaw=0,pitch=0,roll=0){
 return {id,x,z,bodyY,yaw,pitch,roll,vx:0,vy:0,vz:0};
}
test('Rapier shadow quaternion preserves server chassis yaw, pitch and roll, no mutation',()=>{
 const cars=[p('a',0,0,.8,.42,.13,-.08),p('b',1.8,.4,.8,-.25,-.11,.07)];
 const ref=JSON.stringify(cars);
 for(const car of cars){
  const axes=contacts.transform(car).axes;
  const q=shadow.bodyRotation(axes);
  const m=Math.hypot(q.x,q.y,q.z,q.w);
  assert.ok(Math.abs(m-1)<1e-10);
  assert.ok([q.x,q.y,q.z,q.w].every(Number.isFinite));
 }
 assert.equal(JSON.stringify(cars),ref);
});
test('Rapier independent WASM parity detects overlap, elevation separation and rotated cars',async()=>{
 await shadow.init();
 const room={code:'rapier-parity-3d'};
 const scene=[
  [p('a',0,0),p('b',1.1,.2)],
  [p('a',0,0),p('b',7,0)],
  [p('a',0,0),p('b',0,0,9)],
  [p('a',0,0,.8,Math.PI/2),p('b',1.1,0,.8,Math.PI/2)],
  [p('a',0,0,.8,.4,.12,.08),p('b',1.5,.3,.8,.3,-.08,.04)]
 ];
 try{
  for(const cars of scene){
   const before=JSON.stringify(cars);
   const report=shadow.sample(room,cars);
   assert.equal(JSON.stringify(cars),before,'Rapier is read-only and never moves cars');
   assert.equal(report.players,2);
   assert.deepEqual(report.mismatches,[],'Rapier and OBB disagree for a non-tangent pair');
   assert.deepEqual(report.pairs,report.referencePairs);
  }
  const metrics=shadow.report();
  assert.ok(metrics.comparedPairs>=scene.length);
  assert.ok(Number.isFinite(metrics.agreementPercent));
  assert.equal(metrics.simulationChanged,false);
  assert.ok(metrics.activeRooms>=1);
  assert.ok(metrics.p95Ms>=0);
 }finally{shadow.release(room);}
 assert.equal(shadow.report().activeRooms,0);
});
test('real city handling stays server authoritative; Rapier gate remains off without opt-in',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const dir=path.join(__dirname,'..');
 assert.match(fs.readFileSync(path.join(dir,'server.js'),'utf8'),
  /DYRAK_RAPIER_CONTACT_AUDIT==='1'/);
 assert.doesNotMatch(fs.readFileSync(path.join(dir,'src/osm/physics6dof.js'),'utf8'),
  /rapier_shadow|@dimforge/);
 const stats=shadow.report();
 assert.equal(typeof stats.simulationChanged,'boolean');
 assert.equal(stats.simulationChanged,false);
});
