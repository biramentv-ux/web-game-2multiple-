'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/osm/surface_world');
const SIX=require('../src/osm/physics6dof');
const {downRayAt,polygonPrismOverlap}=require('../src/osm/collision3d');
const {resolveVehicleContacts}=require('../src/collisions');
const {MAPS}=require('../src/maps');
const {makePlayer,stepPlayer,safeInput,publicPlayer}=require('../src/race');
const flat={
  sampleGround:()=>0,
  raycastDown:(_x,y,_z,_length)=>y>=0?{y:0,distance:y,source:'fixture'}:null,
  availableDeck:()=>true,
  collideObstacles:()=>[]
};
test('real terrain 4 independent wheel rays produce 6-DOF authoritative movement',()=>{
  const p=makePlayer('6dof','test',0,'sofia-osm');
  const a=S.sampleGround(p.x,p.z);
  assert.ok(Number.isFinite(a));
  const measured=S.raycastDown(p.x,a+2,p.z,5);
  assert.ok(measured&&measured.source==='Copernicus-DSM-preview');
  let rayCount=0;const points=new Set();
  const surface={...flat,raycastDown(x,y,z,d){
    rayCount++;points.add(x.toFixed(5)+','+z.toFixed(5));
    return flat.raycastDown(x,y,z,d);
  }};
  SIX.init(p,surface);
  for(let i=0;i<60;i++)SIX.integrate(p,{throttle:1,steer:.1},1/60,MAPS['sofia-osm'],{},surface);
  assert.equal(p.is6dof,true);
  assert.ok(rayCount>=240);
  assert.ok(points.size>=4);
  assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z)&&Number.isFinite(p.bodyY));
  assert.ok(Math.abs(p.yaw)>1e-3);
  assert.ok(Number.isFinite(p.pitchRate)&&Number.isFinite(p.rollRate)&&Number.isFinite(p.vy));
  assert.ok(p.wheels.FL.contact||p.wheels.FR.contact);
  assert.ok(Number.isFinite(publicPlayer(p).y));
  assert.equal(publicPlayer(p).physics,'server-6dof-preview');
});
test('3D gravity responds to airborne body, independent of fixed flat height',()=>{
  const p={id:'fall',x:0,z:0,yaw:0,vx:0,vz:0,speed:0};
  SIX.init(p,flat);p.bodyY=5;p.vy=0;
  const before=p.bodyY;
  for(let i=0;i<30;i++)SIX.integrate(p,{},1/60,MAPS['sofia-osm'],{},flat);
  assert.ok(p.bodyY<before,'fall under gravity');
  assert.ok(p.bodyY>=0.48,'body not permanently penetrated');
});
test('server-level cross-elevation contacts and polygonal obstacle are separated',()=>{
  const a={x:0,z:0,bodyY:.7,is6dof:true,vx:1,vz:0},
    b={x:0,z:0,bodyY:6.7,is6dof:true,vx:-1,vz:0};
  assert.equal(resolveVehicleContacts([a,b]),0);
  const prism={polygon:[[-4,-4],[4,-4],[4,4],[-4,4]],bottom:0,top:2};
  const surface={...flat,collideObstacles:p=>
    polygonPrismOverlap({x:p.x,z:p.z,y:p.bodyY,yaw:p.yaw,length:4.7,width:2.4,height:1.75},prism)?[prism]:[]};
  const p={id:'blocked',x:0,z:0,yaw:0,vx:0,vz:0,speed:0};
  SIX.integrate(p,{throttle:1},1/60,MAPS['sofia-osm'],{},surface);
  assert.ok(p.damage>=5);
  assert.ok(Math.abs(p.x)<.001&&Math.abs(p.z)<.001);
});
test('measured Copernicus preview is active in the actual game state update',()=>{
  const p=makePlayer('real','real',1,'sofia-osm');
  p.input=safeInput({throttle:.75,steer:0});
  for(let frame=0;frame<180;frame++)stepPlayer(p,1/60,MAPS['sofia-osm']);
  assert.ok(p.is6dof);
  assert.ok(Number.isFinite(p.groundY));
  assert.ok(Math.abs(p.bodyY-p.groundY)<3);
  assert.ok(Number.isFinite(p.pitch)&&Number.isFinite(p.roll));
});
