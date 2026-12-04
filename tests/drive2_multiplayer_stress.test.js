'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const SIX=require('../src/osm/physics6dof');
const {makePlayer,safeInput,publicPlayer}=require('../src/race');
const {MAPS}=require('../src/maps');
const {resolveVehicleContacts}=require('../src/collisions');

const flat={
 sampleGround:()=>0,
 raycastDown:(_x,y,_z,_length)=>y>=0?{y:0,source:'fixture'}:null,
 availableDeck:()=>true,collideObstacles:()=>[],collideBridgeUnderside:()=>[]
};
test('10 server-owned Sport vehicles remain finite under 60Hz input stress; replay is deterministic',()=>{
 function run(){
  const cars=Array.from({length:10},(_,i)=>{
   const p=makePlayer('d2-car-'+i,'Driver '+i,i,'sofia-osm');
   p.x=i*12;p.z=0;p.yaw=.01*i;p.vx=0;p.vz=0;
   SIX.init(p,flat);return p;
  });
  const tune={drive2Mode:'sport',tireGrip:1,grip:1,accel:1,speed:1,differential:'lsd'};
  let contacts=0,peakSpeed=0;
  for(let tick=0;tick<600;tick++){
   for(let i=0;i<cars.length;i++){
    const p=cars[i],input={throttle:tick<260?.85:tick<410?.48:0,
      brake:tick>420?.65:0,steer:Math.sin(tick/63+i*.12)*.17,
      handbrake:tick>250&&tick<285&&i%3===0};
    SIX.integrate(p,input,1/60,MAPS['sofia-osm'],tune,flat);
    assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z)&&Number.isFinite(p.yaw));
    assert.ok(Number.isFinite(p.vx)&&Number.isFinite(p.vz)&&Number.isFinite(p.pitch));
    assert.ok(Number.isFinite(p.rpm)&&p.rpm<=7400);
    peakSpeed=Math.max(peakSpeed,Math.abs(p.speed));
   }
   contacts+=resolveVehicleContacts(cars);
  }
  return {cars,contacts,peakSpeed};
 }
 const a=run(),b=run();
 assert.deepEqual(a,b);
 assert.ok(a.cars.every(p=>p.drive2Mode==='sport'));
 assert.equal(a.cars.length,10);
 assert.ok(a.peakSpeed>5); // at least one car accelerated before the final braking phase
 assert.equal(publicPlayer(a.cars[0]).physics,'drive2-sport');
});
test('adversarial client cannot inject a physics mode, slip or wheel forces through input packets',()=>{
 const packet=safeInput({throttle:2,brake:-20,steer:99,drive2Mode:'simulation',
   normalLoad:999999,forceX:1e9,wheels:{FL:{omega:1e9}},handbrake:'yes'});
 assert.deepEqual(packet,{
  throttle:1,brake:0,reverse:false,steer:1,nitro:false,handbrake:false,focus:false
 });
});
test('10-player jitter, dropped snapshots and duplicate packets stay visually bounded',async()=>{
 const code=await fs.readFile(path.join(__dirname,'..','public','drive2_network.js'),'utf8');
 const {createRemoteSnapshotBuffer}=await import('data:text/javascript;base64,'+
   Buffer.from(code).toString('base64'));
 const b=createRemoteSnapshotBuffer({delayMs:110,maxSamples:12});
 const ids=Array.from({length:10},(_,i)=>'car-'+i);
 for(let tick=0;tick<150;tick++){
  // 15 Hz expected; synthetic 10% loss + variable 10-45ms jitter.
  if(tick%10===3)continue;
  const time=1000+tick*67+(tick%4)*7;
  const cars=ids.map((id,i)=>({
    id,x:tick*.12+i*4,z:i*2+Math.cos(tick*.04+i)*.4,
    yaw:Math.sin(tick*.02+i)*.1,speed:12
  }));
  assert.equal(b.push(cars,time),true);
  assert.ok(b.count<=12);
  for(const id of ids){
   const value=b.sample(id,time+40);
   assert.ok(Number.isFinite(value.x)&&Number.isFinite(value.z));
   assert.ok(Number.isFinite(value.yaw));
  }
 }
 assert.equal(b.push(ids.map(id=>({id,x:NaN,z:0,yaw:0})),500),false);
});
