'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {detectPair,resolvePair,resolveFleet}=require('../src/osm/rigid_contacts3d');
const {resolveVehicleContacts}=require('../src/collisions');
function car(id,x=0,z=0,y=.69,opts={}){
  return {id,x,z,bodyY:y,y:y-.69,is6dof:true,yaw:0,pitch:0,roll:0,
    pitchRate:0,rollRate:0,yawRate:0,vx:0,vy:0,vz:0,massKg:1400,...opts};
}
test('rotated, pitched and rolled OBBs have real 3D SAT contacts',()=>{
  const a=car('a',0,0,.69,{yaw:.45,pitch:.1,roll:-.08});
  const b=car('b',1.2,0,.69,{yaw:-.32,pitch:-.05,roll:.13});
  const hit=detectPair(a,b);
  assert.ok(hit&&hit.depth>0);
  assert.ok(hit.normal.every(Number.isFinite));
  assert.equal(detectPair(a,car('far',20,0,.69)),null);
});
test('overpass traffic passes through same XY only when vertical volumes do not overlap',()=>{
  const under=car('under',10,10,.69),over=car('over',10,10,6.69);
  assert.equal(detectPair(under,over),null);
  const x0=under.x;
  assert.equal(resolveVehicleContacts([under,over]),0);
  assert.equal(under.x,x0);
});
test('moving dynamic 6DoF cars receive equal opposite impulses and angular momentum',()=>{
  const a=car('a',0,0,.69,{vx:5,z:0.6,yaw:.2});
  const b=car('b',1.6,0,.69,{vx:-4,z:-.3,yaw:-.1});
  const before=a.vx+b.vx;
  const hit=resolvePair(a,b);
  assert.ok(hit&&hit.impulse>0);
  assert.ok(Math.abs((a.vx+b.vx)-before)<1e-8);
  assert.ok([a.rollRate,b.rollRate,a.yawRate,b.yawRate].every(Number.isFinite));
  assert.ok(a.damage>0&&b.damage>0);
});
test('kinematic AI traffic resists player collision and still transfers normal impulse',()=>{
  const npc=car('npc',2,0,.69,{kinematic:true,vx:0,is6dof:false});
  const player=car('player',0,0,.69,{vx:8});
  const npcBefore={x:npc.x,vx:npc.vx,bodyY:npc.bodyY};
  const hit=resolvePair(player,npc);
  assert.ok(hit);
  assert.deepEqual({x:npc.x,vx:npc.vx,bodyY:npc.bodyY},npcBefore);
  assert.ok(player.vx<8);
});
test('10 cars resolve deterministically regardless of input order',()=>{
  const original=Array.from({length:10},(_,i)=>car('C'+i,(i%5)*1.8,Math.floor(i/5)*1.9,.69,
    {vx:i%2?3:-3,yaw:i*.06}));
  const left=structuredClone(original),right=structuredClone(original).reverse();
  for(let i=0;i<5;i++){
    resolveFleet(left,{iterations:3});
    resolveFleet(right,{iterations:3});
  }
  const compact=list=>list.sort((a,b)=>a.id.localeCompare(b.id))
    .map(v=>[v.id,v.x,v.z,v.bodyY,v.vx,v.vy,v.vz,v.pitchRate,v.yawRate,v.rollRate]);
  assert.deepEqual(compact(left),compact(right));
  assert.ok(left.every(v=>[v.x,v.z,v.bodyY,v.vx,v.vz].every(Number.isFinite)));
});
