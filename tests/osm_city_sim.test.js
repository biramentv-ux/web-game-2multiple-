'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {
  prepare,pointInPolygon,collidingBuildings,resolveBuildings,
  edgeHeight,roadHeightAt,trafficRed,trafficAspect,applySignalRules,
  createCityTraffic,stepCityTraffic
}=require('../src/osm_city_sim');
const {nearestRoadPoint,MAPS,realCity}=require('../src/maps');
const {makePlayer,stepPlayer,stepNPCs,createNPCs,publicPlayer}=require('../src/race');

function fixture(){
  const nodes=Array.from({length:32},(_,id)=>({id,x:id*30,z:0}));
  const edges=Array.from({length:31},(_,id)=>({
    id,a:id,b:id+1,length:30,width:12,highway:'residential',
    name:'Fixture Street',bridge:id===4,layer:1
  }));
  return {
    mapId:'sofia-mladost-osm',source:'© OpenStreetMap contributors',license:'ODbL-1.0',
    nodes,edges,signals:[{x:90,z:0}],
    buildings:[
      {points:[{x:0,z:10},{x:10,z:10},{x:10,z:20},{x:0,z:20}],
        height:12,heightSource:'height'}
    ],
    route:{nodeIds:[0,1,2,3,4,5,6,7],checkpoints:[
      {x:35,z:0},{x:85,z:0},{x:140,z:0},{x:205,z:0}
    ],points:nodes.map(n=>({x:n.x,z:n.z})),length:210}
  };
}
test('exact OSM building polygons block vehicles with spatial index and finite impulse',()=>{
  const graph=fixture();
  const compiled=prepare(graph);
  assert.equal(compiled.buildings.length,1);
  assert.equal(pointInPolygon(5,15,graph.buildings[0].points),true);
  assert.equal(collidingBuildings(graph,5,15).length,1);
  assert.equal(collidingBuildings(graph,25,25).length,0);
  const car={x:5,z:15,vx:0,vz:23,speed:23,yaw:0,damage:0,impact:0,roadY:0};
  assert.ok(resolveBuildings(car,graph)>0);
  assert.equal(pointInPolygon(car.x,car.z,graph.buildings[0].points),false);
  assert.ok(Number.isFinite(car.vx)&&Number.isFinite(car.vz));
  assert.ok(car.damage>0);
  assert.ok(resolveBuildings(car,graph)===0);
  assert.equal(collidingBuildings(graph,5,15,1.65,14).length,0,
    'car above low roof must not hit building');
});
test('OSM bridge height proxy is bounded and returns to road level on each span end',()=>{
  const graph=fixture(),edge=graph.edges[4];
  assert.equal(edgeHeight(graph,edge,0),0);
  assert.equal(edgeHeight(graph,edge,.5),4);
  assert.equal(edgeHeight(graph,edge,1),0);
  assert.equal(edgeHeight(graph,{bridge:false},.5),0);
  assert.ok(roadHeightAt(graph,{edgeId:4,x:135,z:0})>3.9);
  assert.equal(roadHeightAt(graph,{edgeId:3,x:105,z:0}),0);
});
test('virtual red/green traffic light rule is deterministic and server-owned',()=>{
  const graph=fixture();
  assert.equal(trafficRed(0,0),true);
  assert.equal(trafficRed(0,12000),false);
  assert.equal(trafficRed(1,0),false);
  assert.equal(trafficAspect(graph,90,0,0).red,true);
  const player={x:90,z:0,speed:12,heat:0,signalViolations:0};
  assert.equal(applySignalRules(player,graph,1000),true);
  assert.equal(player.signalViolations,1);
  assert.equal(applySignalRules(player,graph,1300),false);
  player.x=0;applySignalRules(player,graph,2000);
  player.x=90;
  assert.equal(applySignalRules(player,graph,5000),true);
  assert.equal(player.signalViolations,2);
  assert.equal(applySignalRules(player,graph,13000),false,
    'game signal changes to green on the server clock');
});
test('OSM AI traffic follows connected road graph and respects red light stop line',()=>{
  const graph=fixture();
  const npcs=createCityTraffic(graph,2);
  assert.equal(npcs.length,2);
  assert.equal(npcs[0].kind,'traffic');
  const npc=npcs[0];
  for(let i=0;i<320;i++)stepCityTraffic(npc,1/60,graph,1000);
  assert.ok(Number.isFinite(npc.x)&&Number.isFinite(npc.yaw));
  assert.ok(npc.x<90,'first red signal is at x=90, car should not cross');
  for(let i=0;i<400;i++)stepCityTraffic(npc,1/60,graph,13000);
  assert.ok(npc.x>90,'the car must proceed when the server signal turns green');
  assert.ok(Number.isFinite(npc.roadY));
});
test('10 players and AI stay bounded on a real road sector with bridge and polygon sources',()=>{
  const source=realCity('sofia-mladost-osm');
  const current=source.getGraph();
  const graph=fixture();
  // Test in a single worker process; restore the real snapshot afterwards.
  try{
    source.setGraph(graph);
    const map=MAPS['sofia-mladost-osm'];
    const cars=Array.from({length:10},(_,i)=>makePlayer('driver-'+i,'Driver',i,map.id));
    const npcs=createNPCs(map,'explore');
    assert.ok(npcs.length>0&&npcs.length<=8);
    for(let i=0;i<80;i++){
      const now=1000+i*16.6666667;
      for(const car of cars){
        car.input={throttle:.4,brake:0,steer:0,nitro:false,handbrake:false,focus:false};
        stepPlayer(car,1/60,map,{weather:'clear'},now);
      }
      stepNPCs(npcs,1/60,map,cars,now);
    }
    for(const car of cars){
      const snapshot=publicPlayer(car);
      assert.ok(Number.isFinite(snapshot.roadY));
      assert.ok(Number.isFinite(snapshot.damage));
      assert.ok(snapshot.signalViolations>=0);
      assert.ok(Number.isFinite(car.x)&&Number.isFinite(car.z));
      assert.ok(nearestRoadPoint(map,car.x,car.z).distance<35);
    }
    for(const npc of npcs)assert.ok(Number.isFinite(npc.x)&&Number.isFinite(npc.z));
  }finally{source.setGraph(current);}
});
