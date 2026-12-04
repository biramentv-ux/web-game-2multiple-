'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {sweptTimeOfImpact,resolveSweptPair,resolveSweptFleet}=require('../src/drive2/ccd');
const {detectPair}=require('../src/osm/rigid_contacts3d');
const {ccdEnabled}=require('../src/drive2/config');
const {resolveVehicleContacts}=require('../src/collisions');

function car(id,from,to,bodyY=.69,opts={}){
 return {id,x:to,z:0,bodyY,y:bodyY-.69,yaw:0,pitch:0,roll:0,
  is6dof:true,drive2Mode:'sport',massKg:1400,
  vx:id==='a'?12:-12,vy:0,vz:0,damage:0,pitchRate:0,rollRate:0,yawRate:0,
  sweptFrom:{x:from,z:0,bodyY,y:bodyY-.69,yaw:0,pitch:0,roll:0},...opts};
}
test('CCD stage: fast cars cross between frames and collide without false endpoint hit',()=>{
 const a=car('a',-2,2),b=car('b',2,-2);
 assert.equal(detectPair(a,b),null);
 const hit=sweptTimeOfImpact(a,b);
 assert.ok(hit&&hit.t>0&&hit.t<1,JSON.stringify(hit));
 const first=resolveSweptPair(a,b);
 assert.ok(first&&Number.isFinite(first.impulse));
 assert.ok(Math.abs(a.x)<2.1&&Math.abs(b.x)<2.1);
 assert.ok(a.damage>0||b.damage>0);
});
test('CCD stage: vertical overpass, separated lanes and teleports are not phantom collisions',()=>{
 const a=car('a',-2,2),b=car('b',2,-2,7);
 assert.equal(sweptTimeOfImpact(a,b),null);
 assert.equal(resolveSweptFleet([a,b]),0);
 const lane=car('b',2,-2,.69,{z:12,sweptFrom:{x:2,z:12,bodyY:.69,yaw:0}});
 assert.equal(sweptTimeOfImpact(a,lane),null);
 const tele=car('a',-6,6),staticCar=car('b',0,0,.69,{x:0,sweptFrom:{x:0,z:0,bodyY:.69,yaw:0}});
 assert.equal(sweptTimeOfImpact(tele,staticCar),null);
});
test('CCD stage: deterministic regardless of fleet order and safe server opt-in gate',()=>{
 assert.equal(ccdEnabled('0'),false);
 assert.equal(ccdEnabled(undefined),false);
 assert.equal(ccdEnabled('1'),true);
 function run(){
  const cars=[car('a',-2,2),car('b',2,-2)];
  // Pure function returns the same exact server-side contact at the same tick.
  const swept=resolveSweptFleet(cars);
  return {swept,states:cars.map(c=>[c.id,c.x,c.z,c.vx,c.damage])};
 }
 assert.deepEqual(run(),run());
 const cars=[car('b',2,-2),car('a',-2,2)];
 assert.equal(resolveSweptFleet(cars),1);
});

test('server-level collision API uses swept OBB only under the trusted CCD flag',()=>{
 const previous=process.env.DYRAK_DRIVE2_CCD;
 try{
  process.env.DYRAK_DRIVE2_CCD='0';
  assert.equal(resolveVehicleContacts([car('a',-2,2),car('b',2,-2)]),0);
  process.env.DYRAK_DRIVE2_CCD='1';
  const cars=[car('a',-2,2),car('b',2,-2)];
  const hits=resolveVehicleContacts(cars);
  assert.ok(hits>=1);
  assert.ok(cars.every(c=>Number.isFinite(c.x)&&Number.isFinite(c.vx)));
 }finally{
  if(previous===undefined)delete process.env.DYRAK_DRIVE2_CCD;
  else process.env.DYRAK_DRIVE2_CCD=previous;
 }
});
