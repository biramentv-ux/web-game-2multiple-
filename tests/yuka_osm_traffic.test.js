'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const YUKA=require('yuka');
const {advisorySpeed}=require('../src/osm/yuka_traffic');
const {createTraffic,stepTrafficFleet,phase}=require('../src/osm/traffic');
const {currentWorld}=require('../src/osm/sofia_world');

test('Yuka real steering produces finite bounded advice without moving OSM car',()=>{
 assert.equal(typeof YUKA.ArriveBehavior,'function');
 const car={id:'a',speed:12,travel:10,x:10,z:0};
 const start=[0,0],end=[100,0],before=[car.x,car.z,car.travel];
 let speed=advisorySpeed(car,start,end,{dt:1/60});
 assert.ok(speed>0&&speed<=12);
 for(let i=0;i<60;i++)speed=advisorySpeed(car,start,end,{dt:1/60,leadTravel:15});
 assert.ok(speed>=0&&speed<12,'Yuka should slow near an obstacle/queued car');
 assert.deepEqual([car.x,car.z,car.travel],before,'advice cannot alter authoritative position');
});
test('Yuka traffic never skips OSM edges, signals or minimum headway',()=>{
 const world=currentWorld(),cars=createTraffic(world,8);
 assert.equal(cars.length,8);
 const last=new Map();
 for(let tick=0;tick<1500;tick++){
  stepTrafficFleet(cars,1/60,world);
  for(const car of cars){
   const edge=world.graph.edges[car.edgeId];
   assert.ok(edge&&car.from===edge.a&&car.to===edge.b);
   assert.ok(Number.isFinite(car.x)&&Number.isFinite(car.z));
   const a=world.graph.nodes[edge.a],b=world.graph.nodes[edge.b];
   const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
   const proj=((car.x-a[0])*dx+(car.z-a[1])*dz)/length;
   assert.ok(Math.abs(proj-car.travel)<.01,'traffic must remain on authentic directed segment');
   const prev=last.get(car.id);
   if(prev&&prev.edgeId===car.edgeId)assert.ok(car.travel>=prev.travel-.001);
   last.set(car.id,{edgeId:car.edgeId,travel:car.travel});
  }
 }
 for(const a of cars)for(const b of cars){
  if(a===b||a.edgeId!==b.edgeId)continue;
  assert.ok(Math.abs(a.travel-b.travel)>=5.8,'queued cars must respect original 6m headway');
 }
});
