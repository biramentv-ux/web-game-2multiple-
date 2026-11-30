'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const { VEHICLES,PARTS,safeLoadout,handlingFor,partPrice,careerReward }=require('../src/garage');
const { MODES,safeMode,checkpointGoal,advanceRace,resultOrder }=require('../src/race_modes');
const { updatePursuit,ensurePursuit }=require('../src/pursuit');
const { MAPS,TUNINGS,pointOnTrack,CHECKPOINT_ANGLES }=require('../src/maps');
const { makePlayer,publicPlayer,createNPCs,stepNPCs,safeInput }=require('../src/race');

test('garage catalogue and upgrades reject non-whitelisted IDs, invalid tiers, and price exploits',()=>{
  assert.equal(Object.keys(VEHICLES).length,3);
  assert.equal(PARTS.length,3);
  assert.deepEqual(safeLoadout('not-real',{engine:999,tires:2,brakes:-3}),{
    vehicle:'street-fox',upgrades:{engine:0,tires:2,brakes:0}
  });
  assert.equal(partPrice(1),350);
  assert.equal(partPrice(3),1100);
  assert.equal(partPrice(99),null);
  const basic=handlingFor(TUNINGS.balanced,'street-fox',{engine:0,tires:0,brakes:0});
  const built=handlingFor(TUNINGS.balanced,'iron-v8',{engine:3,tires:3,brakes:3});
  assert.ok(built.accel>basic.accel);
  assert.ok(built.speed>basic.speed);
  assert.ok(built.brakeForce>basic.brakeForce);
  assert.ok(careerReward('circuit',true)>careerReward('circuit',false));
  assert.equal(careerReward('explore',false),0);
});
test('car loadout persists across race resets and public telemetry is bounded',()=>{
  const p=makePlayer('one','One',0,'metro-core','violet','drift','iron-v8',
    {engine:3,tires:2,brakes:1});
  assert.equal(p.vehicle,'iron-v8');
  assert.deepEqual(p.upgrades,{engine:3,tires:2,brakes:1});
  p.input=safeInput({throttle:1});
  const snapshot=publicPlayer(p);
  assert.equal(snapshot.vehicle,'iron-v8');
  assert.equal(snapshot.upgrades.engine,3);
  assert.ok(Number.isFinite(snapshot.heat));
});
test('all six race modes have explicit, server-owned finishing rules',()=>{
  assert.deepEqual(Object.keys(MODES).sort(),
    ['circuit','drag','explore','pursuit','sprint','time-attack'].sort());
  assert.equal(safeMode('nope'),'circuit');
  assert.equal(checkpointGoal(MAPS['neon-harbor'],'circuit'),8);
  assert.equal(checkpointGoal(MAPS['neon-harbor'],'sprint'),4);
  assert.equal(checkpointGoal(MAPS['neon-harbor'],'time-attack'),4);
  assert.equal(checkpointGoal(MAPS['neon-harbor'],'drag'),0);
  const map=MAPS['neon-harbor'];
  for(const mode of ['sprint','time-attack','circuit']){
    const p=makePlayer(mode,mode,0,map.id);
    const goal=checkpointGoal(map,mode);
    for(let step=0;step<goal;step++){
      const target=pointOnTrack(map,CHECKPOINT_ANGLES[step%4]);
      p.x=target.x;p.z=target.z;
      const won=advanceRace(p,map,mode,1/60,150000+step,145000);
      assert.equal(won,step===goal-1);
    }
    assert.ok(p.finishedAt!==null);
    assert.ok(p.raceTimeMs>=5000);
  }
});
test('500-meter drag requires actual positive distance, not forged client position',()=>{
  const p=makePlayer('drag','Drag',0);
  const map=MAPS['neon-harbor'];
  p.speed=52;
  for(let i=0;i<9;i++)assert.equal(advanceRace(p,map,'drag',1,100000+i,99000),false);
  assert.ok(p.distanceM>0 && p.distanceM<500);
  assert.equal(advanceRace(p,map,'drag',1,100020,99000),true);
  assert.ok(p.distanceM>=500);
  assert.equal(advanceRace(p,map,'drag',1,100030,99000),false);
  const free=makePlayer('free','Free',0);
  free.checkpoint=50;
  assert.equal(advanceRace(free,map,'explore',100,100000,99000),false);
  assert.equal(free.finishedAt,null);
});
test('time-attack results rank by verified finish time, then non-finishers',()=>{
  const a=makePlayer('a','A',0),b=makePlayer('b','B',1),c=makePlayer('c','C',2);
  a.finishedAt=10000;a.raceTimeMs=23000;
  b.finishedAt=10000;b.raceTimeMs=19000;
  c.checkpoint=5;
  assert.deepEqual(resultOrder([a,c,b],'time-attack').map(p=>p.id),['b','a','c']);
});
test('police escalation creates a finite roadblock and clears it after expiry',()=>{
  const p=makePlayer('heat','Heat',0,'metro-core');
  const npcs=[{id:'p1',kind:'police',x:p.x+20,z:p.z+20,speed:0}];
  p.speed=25;p.heat=1.24;
  updatePursuit(npcs,1/60,MAPS['metro-core'],[p]);
  assert.equal(p.pursuitState,'chase');
  assert.ok(npcs.some(n=>n.kind==='roadblock'));
  assert.ok(p.heat>1.24);
  const block=npcs.find(n=>n.kind==='roadblock');
  assert.ok(Number.isFinite(block.x)&&Number.isFinite(block.z));
  // expiry is predictable, with no additional block during cooldown
  p.speed=0;
  for(let i=0;i<950;i++)updatePursuit(npcs,1/60,MAPS['metro-core'],[p]);
  assert.equal(npcs.filter(n=>n.kind==='roadblock').length,0);
});
test('escaping search state succeeds only after sufficient time outside police vision',()=>{
  const p=makePlayer('escape','Escape',0);
  const police=[{id:'p1',kind:'police',x:p.x+16,z:p.z+16,speed:0}];
  p.speed=30;
  for(let i=0;i<150;i++)updatePursuit(police,1/60,MAPS['neon-harbor'],[p]);
  assert.ok(p.heat>0);
  police[0].x+=300;police[0].z+=300;
  p.speed=20;
  for(let i=0;i<570;i++)updatePursuit(police,1/60,MAPS['neon-harbor'],[p]);
  assert.equal(p.escaped,true);
  assert.equal(p.pursuitState,'escaped');
  assert.equal(p.heat,0);
});
test('stationary player is arrested by police but a distant car remains unarrested',()=>{
  const p=makePlayer('suspect','Suspect',0);
  const police=[{id:'p1',kind:'police',x:p.x+2,z:p.z+2,speed:0}];
  p.speed=0;
  for(let i=0;i<300;i++)updatePursuit(police,1/60,MAPS['neon-harbor'],[p]);
  assert.equal(p.busted,true);
  assert.equal(p.pursuitState,'busted');
  const free=makePlayer('free','Free',0);
  police[0].x=free.x+500;police[0].z=free.z+500;
  for(let i=0;i<300;i++)updatePursuit(police,1/60,MAPS['neon-harbor'],[free]);
  assert.equal(free.busted,false);
});
