'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {
  parseOsmXml,parseHeight,worldFromParsed,project,polygonArea
}=require('../src/osm_features');
const {CONFIGS,SOURCES}=require('../src/sofia_districts');
const {MAPS,safeMapId,nearestRoadPoint,checkpointPosition,spawnPosition}=require('../src/maps');
const {makePlayer,stepPlayer,createNPCs}=require('../src/race');

test('OSM XML parser reads true building polygons and named traffic light nodes safely',()=>{
  const xml=`<?xml version="1.0"?><osm version="0.6">
    <node id="1" lat="42.69401" lon="23.32201" />
    <node id="2" lat="42.69401" lon="23.32215" />
    <node id="3" lat="42.69411" lon="23.32215" />
    <node id="4" lat="42.69411" lon="23.32201" />
    <node id="5" lat="42.69418" lon="23.32202"><tag k="highway" v="traffic_signals"/></node>
    <way id="9"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="1"/>
      <tag k="building" v="yes"/><tag k="building:levels" v="5"/>
      <tag k="name" v="Sofia House &amp; Shop"/></way>
    <way id="10"><nd ref="1"/><nd ref="2"/>
      <tag k="highway" v="primary"/><tag k="bridge" v="yes"/><tag k="layer" v="1"/></way>
    </osm>`;
  const parsed=parseOsmXml(xml);
  assert.equal(parsed.elements.length,2);
  assert.equal(parsed.signals.length,1);
  assert.equal(parsed.elements[0].tags.name,'Sofia House & Shop');
  assert.equal(parsed.elements[1].tags.bridge,'yes');
  const world=worldFromParsed(parsed,{lat:42.694,lon:23.322});
  assert.equal(world.buildings.length,1);
  assert.equal(world.buildings[0].height,15.5);
  assert.equal(world.buildings[0].heightSource,'levels');
  assert.equal(world.signals.length,1);
  assert.equal(world.bridges.length,1);
  assert.ok(Math.abs(polygonArea(world.buildings[0].points))>15);
});
test('OSM building heights are tag-based or explicitly marked as estimated',()=>{
  assert.deepEqual(parseHeight('12.5','2'),{height:12.5,source:'height'});
  assert.deepEqual(parseHeight('','4'),{height:12.4,source:'levels'});
  assert.deepEqual(parseHeight('unreliable',''),{height:10,source:'estimated'});
  assert.deepEqual(parseHeight('999',''),{height:10,source:'estimated'});
  assert.throws(()=>parseOsmXml('A'.repeat(30*1024*1024+1)),/limit/);
});
function fixture(config){
  const center=config.center,elements=[];
  function point(x,z){
    return {lat:center.lat+z/111132,lon:center.lon+x/
      (111320*Math.cos(center.lat*Math.PI/180))};
  }
  for(let row=0;row<8;row++){
    const z=(row-3.5)*75;
    elements.push({type:'way',
      tags:{highway:'residential',name:'OSM Test Street'},
      geometry:Array.from({length:8},(_,i)=>point((i-3.5)*75,z))});
  }
  for(let col=0;col<8;col++){
    const x=(col-3.5)*75;
    elements.push({type:'way',
      tags:{highway:'secondary',name:'OSM Test Boulevard'},
      geometry:Array.from({length:8},(_,i)=>point(x,(i-3.5)*75))});
  }
  elements.push({type:'way',tags:{building:'yes',height:'16'},geometry:[
    point(25,25),point(39,25),point(39,40),point(25,40),point(25,25)
  ]});
  return {elements,signals:[point(0,0)]};
}
test('three verified district sectors independently construct connected racing routes',()=>{
  assert.deepEqual(Object.keys(CONFIGS),[
    'sofia-lozenets-osm','sofia-mladost-osm','sofia-lyulin-osm']);
  for(const [id,conf] of Object.entries(CONFIGS)){
    const source=SOURCES[id];
    source.setGraph(null);
    assert.equal(safeMapId(id),'neon-harbor');
    const graph=source.buildGraph(fixture(conf),1234567);
    assert.equal(graph.mapId,id);
    assert.equal(graph.source,'© OpenStreetMap contributors');
    assert.equal(graph.license,'ODbL-1.0');
    assert.ok(graph.edges.length>=90);
    assert.ok(graph.route.length>=260);
    assert.equal(graph.route.checkpoints.length,4);
    assert.ok(graph.buildings.length>=1);
    source.setGraph(graph);
    assert.equal(safeMapId(id),id);
    assert.equal(nearestRoadPoint(id,0,0).kind,'osm');
    assert.equal(checkpointPosition(id,3).x,graph.route.checkpoints[3].x);
    const cars=createNPCs(MAPS[id],'sprint');
    assert.ok(cars.length>=2&&cars.length<=8,'OSM AI traffic must be bounded');
    for(const npc of cars)assert.ok(Number.isFinite(npc.x)&&Number.isFinite(npc.yaw));
    for(let i=0;i<10;i++){
      const p=makePlayer('d'+i,'Driver',i,id);
      const road=nearestRoadPoint(id,p.x,p.z);
      assert.ok(road.distance<road.width*.5,id);
      p.input={throttle:.6,brake:0,steer:.1,nitro:false,handbrake:false,focus:false};
      for(let j=0;j<90;j++)stepPlayer(p,1/60,MAPS[id],{weather:'clear'});
      assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.z));
    }
    source.setGraph(null);
    assert.equal(safeMapId(id),'neon-harbor');
  }
});
test('real district data snapshots are ODbL with actual source geometry if imported',()=>{
  for(const id of Object.keys(CONFIGS)){
    const file=path.join(__dirname,'..','data',id+'.json');
    if(!fs.existsSync(file))continue;
    const g=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(g.mapId,id);
    assert.equal(g.license,'ODbL-1.0');
    assert.ok(g.nodes.length>=80);
    assert.ok(g.edges.length>=100);
    assert.ok(g.buildings.length>=10);
    assert.equal(g.route.checkpoints.length,4);
    assert.ok(g.buildings.some(b=>['height','levels','estimated'].includes(b.heightSource)));
  }
});
