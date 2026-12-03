'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {currentWorld}=require('../src/osm/sofia_world');
const {allowedTurn}=require('../src/osm/road_network');
const {phase,createTraffic,stepTrafficFleet,laneGraphAt}=require('../src/osm/traffic');
test('game-only signal phases never give opposing green in same tick',()=>{
  for(const id of ['111','8942567789','17056']){
    for(let tick=0;tick<6000;tick++){
      const light=phase(id,tick);
      assert.equal(light.EW==='green'&&light.NS==='green',false);
    }
  }
});
test('directed AI lanes and deterministic traffic honor existing OSM relations',()=>{
  const world=currentWorld(),cars=createTraffic(world,8);
  assert.equal(cars.length,8);
  const a=JSON.parse(JSON.stringify(cars)),b=JSON.parse(JSON.stringify(cars));
  for(let i=0;i<1800;i++){
    stepTrafficFleet(a,1/60,world);stepTrafficFleet(b,1/60,world);
  }
  assert.deepEqual(a,b);
  for(const car of a){
    const edge=world.graph.edges[car.edgeId];
    assert.equal(car.from,edge.a);assert.equal(car.to,edge.b);
    assert.ok(Number.isFinite(car.x)&&Number.isFinite(car.z));
    assert.ok(car.turns>=0);
    const lanes=laneGraphAt(world,edge.b);
    assert.ok(lanes.every(item=>allowedTurn(world.graph,world.idx,item.from,item.to)));
  }
});
