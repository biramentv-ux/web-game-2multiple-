'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs/promises');
const {brushTireForces,frictionEllipse}=require('../src/drive2/tire_forces');
const {stepDrivetrain,engineTorque}=require('../src/drive2/drivetrain');
const {progressiveWheelNormal,antiRollCornerLoads}=require('../src/drive2/suspension_model');
const {roadContact}=require('../src/drive2/road_grip');
const {physicsMode}=require('../src/drive2/config');
const {buildGraph}=require('../src/osm/road_network');
const SIX=require('../src/osm/physics6dof');
const {makePlayer}=require('../src/race');
const {MAPS}=require('../src/maps');
const {WHEELS}=require('../src/suspension');

const flat={
 sampleGround:()=>0,
 raycastDown:(_x,y,_z,_length)=>y>=0?{y:0,distance:y,source:'test'}:null,
 availableDeck:()=>true,collideObstacles:()=>[],collideBridgeUnderside:()=>[]
};
test('stage 1: bounded Fiala-inspired brush forces, friction ellipse and airborne',()=>{
 const unloaded=brushTireForces({normal:0,vForward:50,omega:140,vLateral:12,steer:.3});
 assert.equal(unloaded.fx,0);assert.equal(unloaded.fy,0);
 const straight=brushTireForces({normal:4000,vForward:20,omega:20/.48,vLateral:0});
 assert.ok(Math.abs(straight.fx)<1&&Math.abs(straight.fy)<1);
 const steering=brushTireForces({normal:4000,vForward:25,omega:25/.48,steer:.18});
 assert.ok(steering.fy>0,'left steering generates side force');
 const slip=brushTireForces({normal:4000,vForward:25,omega:150,vLateral:11,requestedFx:1e6});
 assert.ok(slip.utilization<=1.000001);
 assert.ok(Math.hypot(slip.fx,slip.fy)<=slip.capacity+1e-5);
 for(const input of [NaN,Infinity,-Infinity]){
  const r=brushTireForces({normal:input,omega:input,vForward:input,vLateral:input});
  assert.ok(Object.values(r).every(Number.isFinite));
 }
 const ell=frictionEllipse(4000,4000,{normal:3000,muLong:1,muLat:.7});
 assert.ok(ell.usage<=1);
 assert.ok(Math.hypot(ell.fx/3000,ell.fy/2100)<=1.000001);
});
test('stage 2: rear-only drivetrain, bounded RPM, safe reverse, ABS and TCS',()=>{
 assert.ok(engineTorque(4500)>engineTorque(7000));
 const p={speed:0,wheels:Object.fromEntries(WHEELS.map(w=>[w.id,{spin:0}]))};
 const loads=Object.fromEntries(WHEELS.map(w=>[w.id,3500]));
 for(let i=0;i<60;i++){
  const result=stepDrivetrain(p,{dt:1/60,throttle:1,forward:i*.12,loads,mode:'sport'});
  assert.equal(result.forces.FL.requestedFx,0);
  assert.equal(result.forces.FR.requestedFx,0);
  assert.ok(result.rpm>=900&&result.rpm<=7400);
  assert.ok(result.gear>=1&&result.gear<=6);
  assert.ok(result.tractionControl>=0&&result.tractionControl<=.92);
  for(const id of ['FL','FR','RL','RR'])assert.ok(Number.isFinite(p.wheels[id].omega));
 }
 for(let i=0;i<20;i++)stepDrivetrain(p,{dt:1/60,reverse:true,forward:0,loads,throttle:1});
 assert.equal(p.drive2.gear,-1);
 const rev=stepDrivetrain(p,{dt:1/60,reverse:true,forward:0,loads,throttle:1});
 assert.ok(rev.forces.RL.requestedFx<0);
});
test('stage 3: progressive suspension and anti-roll conserve axle loads',()=>{
 assert.equal(progressiveWheelNormal({compression:0}),0);
 const small=progressiveWheelNormal({compression:.10});
 const big=progressiveWheelNormal({compression:.28});
 assert.ok(big>small);
 assert.ok(Number.isFinite(progressiveWheelNormal({compression:.2,compressionVelocity:Infinity})));
 const wheels={FL:{contact:true,normal:3900,compression:.24},
  FR:{contact:true,normal:2900,compression:.08},
  RL:{contact:true,normal:4100,compression:.22},
  RR:{contact:true,normal:3000,compression:.09}};
 const result=antiRollCornerLoads(wheels);
 assert.equal(result.FL+result.FR,6800);
 assert.equal(result.RL+result.RR,7100);
 assert.ok(result.FL<3900);
 assert.ok(result.FR>2900);
});
test('stage 4: provenance-safe OSM surface and smoothness tags, unknown stays unknown',()=>{
 const unknown=roadContact({});
 assert.equal(unknown.known,false);
 assert.equal(unknown.surface,'unknown');
 assert.equal(unknown.mu,1);
 assert.ok(roadContact({surface:'cobblestone',smoothness:'bad'}).mu<
   roadContact({surface:'asphalt',smoothness:'excellent'}).mu);
 assert.equal(roadContact({surface:'asphalt',offroad:true}).mu,.6);
 assert.equal(roadContact({surface:'javascript:evil'}).known,false);
 const nodes=new Map([['1',[42.7,23.3]],['2',[42.7002,23.3003]]]);
 const graph=buildGraph({city:'Sofia',nodes,
  ways:[{id:'25',refs:['1','2'],tags:{highway:'residential',surface:'sett',smoothness:'bad'}}],
  bbox:{minLat:42.6,maxLat:42.8,minLon:23.2,maxLon:23.4},
  source:{license:'ODbL-1.0'}});
 assert.ok(graph.edges.length===2);
 assert.equal(graph.edges[0].surface,'sett');
 assert.equal(graph.edges[0].smoothness,'bad');
 const noTags=buildGraph({city:'Sofia',nodes,
  ways:[{id:'26',refs:['1','2'],tags:{highway:'residential'}}],
  bbox:graph.bbox,source:graph.source});
 assert.equal(Object.hasOwn(noTags.edges[0],'surface'),false);
});
test('stage 1-4: server-only profile opt-in and deterministic 6DoF on flat fixture',()=>{
 assert.equal(physicsMode('not-a-mode'),'legacy');
 assert.equal(physicsMode('SpOrT'),'sport');
 function run(mode){
  const p=makePlayer('d2','Dyrak',0,'sofia-osm');
  p.x=0;p.z=0;p.yaw=0;p.vx=0;p.vz=0;
  SIX.init(p,flat);
  const tune={drive2Mode:mode,tireGrip:1,grip:1,accel:1,speed:1,differential:'lsd'};
  for(let i=0;i<120;i++){
   const input={throttle:i<80?1:.1,steer:i<100?.16:-.12,brake:i>=100?.4:0};
   SIX.integrate(p,input,1/60,MAPS['sofia-osm'],tune,flat);
   for(const key of ['x','z','yaw','yawRate','speed','bodyY','vx','vz']){
    assert.ok(Number.isFinite(p[key]),mode+': non-finite '+key+' at '+i);
   }
   assert.ok(Math.abs(p.yawRate)<=1.7);
   assert.ok(Math.abs(p.pitch)<=.36);
   assert.ok(Math.abs(p.roll)<=.36);
  }
  return p;
 }
 for(const mode of ['sport','simulation','arcade']){
  const p=run(mode),same=run(mode);
  assert.deepEqual(p,same,'same inputs must be deterministic');
  assert.ok(p.drive2&&p.drive2Mode===mode);
  assert.ok(Object.values(p.wheels).every(w=>Number.isFinite(w.forceX)&&
    Number.isFinite(w.forceY)&&Math.abs(w.forceX)<=35000*2.4));
 }
 assert.equal(run('legacy').drive2,undefined);
});
test('stage 5: jitter-aware remote visual interpolation with limited snap corrections',async()=>{
 const code=await fs.readFile(path.join(__dirname,'..','public','drive2_network.js'),'utf8');
 const module=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const {createRemoteSnapshotBuffer,reconcileVisualPosition}=module;
 const buffer=createRemoteSnapshotBuffer({delayMs:100,maxSamples:4});
 assert.equal(buffer.push([{id:'other',x:0,z:0,yaw:3.13,speed:12}],1000),true);
 assert.equal(buffer.push([{id:'other',x:20,z:0,yaw:-3.13,speed:16}],1100),true);
 assert.equal(buffer.push([],900),false);
 const a=buffer.sample('other',1150);
 assert.ok(a.x>5&&a.x<15);
 assert.ok(Math.abs(a.yaw)>3.10);
 assert.equal(buffer.sample('nope',1200),null);
 assert.ok(reconcileVisualPosition({x:0,z:0},{x:10,z:0},{dt:1/60}).x<10);
 assert.equal(reconcileVisualPosition({x:0,z:0},{x:50,z:0}).snapped,true);
 buffer.clear();assert.equal(buffer.count,0);
});
