'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const osm=require('../src/plovdiv');
const { MAPS,safeMapId,nearestRoadPoint,spawnPosition,checkpointPosition }=require('../src/maps');
const { makePlayer,stepPlayer,publicPlayer,createNPCs }=require('../src/race');

function osmFixture(){
  // Synthetic OSM-format test graph, NOT asserted to be live Plovdiv data.
  const latitude=osm.CENTER.lat,longitude=osm.CENTER.lon;
  const elements=[];let id=9000;
  function point(x,z){return {lat:latitude+z*.00072,lon:longitude+x*.00096};}
  for(let row=0;row<7;row++){
    const latIndex=row-3;
    elements.push({type:'way',id:id++,tags:{highway:'residential',name:'Test street Z '+row},
      geometry:Array.from({length:7},(_,i)=>point(i-3,latIndex))});
  }
  for(let col=0;col<7;col++){
    const lonIndex=col-3;
    elements.push({type:'way',id:id++,tags:{highway:'secondary',name:'Test street X '+col},
      geometry:Array.from({length:7},(_,i)=>point(lonIndex,i-3))});
  }
  elements.push({type:'way',id:id++,tags:{highway:'footway'},
    geometry:[point(0,0),point(1,0)]});
  elements.push({type:'way',id:id++,tags:{highway:'service',access:'private'},
    geometry:[point(1,0),point(2,0)]});
  return {version:.6,elements};
}
test('real Plovdiv map remains disabled until verified OSM street data loads',()=>{
  osm.setGraph(null);
  assert.equal(safeMapId('plovdiv-osm'), 'neon-harbor');
  assert.equal(osm.getGraph(),null);
  const c=osm.coordinate(osm.CENTER.lat,osm.CENTER.lon);
  assert.ok(Math.abs(c.x)<.001 && Math.abs(c.z)<.001);
  assert.equal(osm.allowedWay({tags:{highway:'footway'},geometry:[{},{}]}),false);
  assert.equal(osm.allowedWay({tags:{highway:'residential',access:'private'},geometry:[{},{}]}),false);
  assert.equal(osm.allowedWay({tags:{highway:'secondary'},geometry:[{},{}]}),true);
  assert.match(osm.overpassQuery(),/residential/);
  assert.match(osm.overpassQuery(),/42\.139/);
});
test('OSM way parser preserves road layout and legal source; produces 4 ordered connected route checkpoints',()=>{
  const graph=osm.graphFromOverpass(osmFixture(),120000);
  assert.equal(graph.mapId,'plovdiv-osm');
  assert.equal(graph.source,'© OpenStreetMap contributors');
  assert.equal(graph.license,'ODbL-1.0');
  assert.ok(graph.edges.length>=75);
  assert.ok(graph.nodes.length>=49);
  assert.equal(graph.route.checkpoints.length,4);
  assert.ok(graph.route.length>=260);
  assert.ok(graph.route.points.length>=4);
  assert.ok(graph.edges.every(e=>['residential','secondary'].includes(e.highway)));
  assert.ok(graph.edges.every(e=>e.length>0&&e.length<140));
  osm.setGraph(graph);
  assert.equal(safeMapId('plovdiv-osm'),'plovdiv-osm');
  const p=osm.closestRoad(0,0);
  assert.ok(p.distance<.05);
  assert.equal(p.kind,'osm');
  assert.ok(p.width>0);
  assert.equal(nearestRoadPoint(MAPS['plovdiv-osm'],0,0).kind,'osm');
  assert.equal(checkpointPosition('plovdiv-osm',3).x,graph.route.checkpoints[3].x);
});
test('OSM import uses one bounded, fixed outbound Overpass POST and caches the result',async()=>{
  osm.setGraph(null);
  const requests=[];
  const mock=async(url,options)=>{
    requests.push({url,method:options.method,body:options.body});
    return {ok:true,status:200,text:async()=>JSON.stringify(osmFixture())};
  };
  const graph=await osm.loadGraph(mock,1234567);
  assert.equal(requests.length,1);
  assert.match(requests[0].url,/^https:\/\/overpass-api\.de/);
  assert.equal(requests[0].method,'POST');
  assert.match(requests[0].body,/data=/);
  assert.equal(graph.mapId,'plovdiv-osm');
  const again=await osm.loadGraph(mock,1234588);
  assert.equal(again,graph);
  assert.equal(requests.length,1,'must not hammer external OSM API');
});
test('10 players spawn on genuine imported geometry with finite dynamic physics and no invented NPC traffic',()=>{
  const map=MAPS['plovdiv-osm'];
  const cars=Array.from({length:10},(_,i)=>makePlayer('driver-'+i,'Driver',i,map.id));
  const traffic=createNPCs(map,'sprint');
  assert.ok(traffic.length>=2&&traffic.length<=8);
  assert.ok(traffic.every(n=>n.kind==='traffic'&&Number.isFinite(n.x)));
  for(const car of cars){
    const road=nearestRoadPoint(map,car.x,car.z);
    assert.ok(road.distance<road.width/2);
    assert.ok(Number.isFinite(car.yaw));
    car.input={throttle:.75,steer:.12,brake:0,nitro:false,handbrake:false,focus:false};
    for(let i=0;i<200;i++)stepPlayer(car,1/60,map,{weather:'clear'});
    assert.ok(Number.isFinite(car.x)&&Number.isFinite(car.z));
    assert.ok(Math.abs(car.x)<650&&Math.abs(car.z)<540);
    const pub=publicPlayer(car);
    assert.ok(Number.isFinite(pub.lateralG));
    assert.ok(Number.isFinite(pub.tireSlipFront));
    assert.ok(Number.isFinite(pub.tireSlipRear));
  }
  const pos=spawnPosition('plovdiv-osm',0);
  assert.ok(Number.isFinite(pos.x)&&Number.isFinite(pos.yaw));
});
