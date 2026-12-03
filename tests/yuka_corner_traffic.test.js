'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {advisorySpeed,brakingLimit}=require('../src/osm/yuka_traffic');
const TRAFFIC=require('../src/osm/traffic');
const SOFIA=require('../src/osm/sofia_world');
const PLOVDIV=require('../src/osm/plovdiv_world');
const PLOVDIV_SURFACE=require('../src/osm/plovdiv_surface');
test('Yuka braking envelope respects stop distances and strict finite caps',()=>{
 assert.equal(brakingLimit(0),0);
 assert.equal(brakingLimit(-30),0);
 assert.ok(brakingLimit(15)>brakingLimit(5));
 assert.equal(brakingLimit(Infinity),Infinity);
 assert.ok(brakingLimit(2,5)>brakingLimit(2,0));
});
test('Yuka anticipates corners on genuine OSM edges without changing authoritative pose',()=>{
 const a={id:'a',speed:14,travel:94,x:94,z:0};
 const b={id:'b',speed:14,travel:94,x:94,z:0};
 const before=JSON.stringify([a,b]);
 const straight=advisorySpeed(a,[0,0],[100,0],{dt:1/60,turnAngle:0});
 const corner=advisorySpeed(b,[0,0],[100,0],{dt:1/60,turnAngle:Math.PI*.75});
 assert.ok(corner<straight,'tight turn must advise a lower entry speed');
 assert.ok(straight>0&&corner>0);
 assert.equal(JSON.stringify([a,b]),before,'Yuka cannot move traffic');
 const queued={id:'c',speed:14,travel:94,x:94,z:0};
 const slow=advisorySpeed(queued,[0,0],[100,0],{dt:1/60,leadTravel:99});
 assert.ok(slow<corner,'near queue must cause controlled stopping');
});
test('ten AI vehicles follow independently sourced city surfaces and exact directed OSM edges',()=>{
 const worlds=[{world:SOFIA.currentWorld(),surface:require('../src/osm/surface_world')},
  {world:PLOVDIV.currentWorld(),surface:PLOVDIV_SURFACE}];
 for(const {world,surface} of worlds){
  const first=TRAFFIC.createTraffic(world,10,surface);
  assert.ok(first.length>0&&first.length<=10);
  const a=JSON.parse(JSON.stringify(first)),b=JSON.parse(JSON.stringify(first));
  for(let i=0;i<480;i++){
   TRAFFIC.stepTrafficFleet(a,1/60,world,surface);
   TRAFFIC.stepTrafficFleet(b,1/60,world,surface);
  }
  assert.deepEqual(a,b,'Yuka and OSM traffic must remain deterministic');
  for(const car of a){
   const edge=world.graph.edges[car.edgeId];
   assert.ok(edge&&car.from===edge.a&&car.to===edge.b);
   assert.ok(Number.isFinite(car.x)&&Number.isFinite(car.z)&&Number.isFinite(car.y));
   assert.ok(Math.abs(car.y-(surface.sampleGround(car.x,car.z)||0))<1e-6);
  }
 }
});
test('Yuka remains advisor only; road topology is never rewritten by AI',()=>{
 const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../src/osm/traffic.js'),'utf8');
 assert.match(src,/turnAngle:next!==null&&!stop/);
 assert.match(src,/chooseEdge\(g,idx,c.edgeId/);
 assert.match(src,/min\(advance,Math.max\(0,lead.travel-c.travel-6\)\)/);
 assert.match(src,/YUKA_ADVISOR.advisorySpeed/);
});
