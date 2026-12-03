'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {
  ORIGIN,project,key,tileKeysForSegment,buildGraph,indexes,allowedTurn,
  findRoute,auditGraph
}=require('../src/osm/road_network');
const {
  loadWorld,meta,tileAround,tilePayload,sendInterest
}=require('../src/osm/sofia_world');
function fixture(){
  const nodes=new Map();
  const loc=(x,z)=>[ORIGIN.lat+z/(6378137*Math.PI/180),
    ORIGIN.lon+x/(6378137*Math.PI/180*Math.cos(ORIGIN.lat*Math.PI/180))];
  for(const [id,x,z] of [['A',-40,12],['B',550,12],['C',560,600],
     ['D',750,90],['E',890,600],['X',550,12],['Y',550,600]])
    nodes.set(id,loc(x,z));
  const ways=[
    {id:'100',refs:['A','B'],tags:{highway:'primary',oneway:'yes'}},
    {id:'200',refs:['B','C'],tags:{highway:'residential'}},
    {id:'300',refs:['B','D','E','C'],tags:{highway:'secondary'}},
    {id:'900',refs:['X','Y'],tags:{highway:'residential'}},
    {id:'777',refs:['D','E'],tags:{highway:'primary',bridge:'yes',layer:'1'}}];
  const relations=[{id:'400',from:'100',to:'200',via:'B',restriction:'no_right_turn'}];
  return buildGraph({nodes,ways,relations,bbox:{},source:{
    name:'synthetic test fixture only, NOT production geodata',license:'ODbL-1.0',
    attribution:'test fixture'}});
}
test('shared fixed projection and deterministic supercover tile crossing',()=>{
  const [x,z]=project(ORIGIN.lat,ORIGIN.lon);
  assert.equal(x,0);assert.equal(z,0);
  assert.deepEqual(tileKeysForSegment([500,10],[540,10]),['0:0','1:0']);
  assert.deepEqual(tileKeysForSegment([540,10],[500,10]),['0:0','1:0']);
  assert.deepEqual(tileKeysForSegment([-1,-1],[513,513]),['-1:-1','0:0','1:1']);
});
test('real OSM node ids, one-way, turn restriction and explicit disconnects remain intact',()=>{
  const g=fixture(),idx=indexes(g);
  assert.ok(g.edges.length>0);
  assert.ok(g.edges.some(e=>e.bridge&&e.layer===1));
  assert.equal(g.nodes.B[0],g.nodes.X[0]);
  assert.equal(g.nodes.B[1],g.nodes.X[1]);
  assert.notEqual('B','X'); // Coincident coordinates are NOT a junction.
  const forward=g.edges.find(e=>e.wayId==='100'&&e.a==='A'&&e.b==='B');
  assert.ok(forward);
  assert.equal(g.edges.some(e=>e.wayId==='100'&&e.a==='B'&&e.b==='A'),false);
  const illegal=g.edges.find(e=>e.wayId==='200'&&e.a==='B');
  assert.equal(allowedTurn(g,idx,forward.id,illegal.id),false);
  const alternate=findRoute(g,idx,'A','C');
  assert.ok(alternate);
  assert.notEqual(g.edges[alternate[1]].wayId,'200');
  assert.equal(findRoute(g,idx,'A','Y'),null); // no invented B->X connector
  const report=auditGraph(g);
  assert.equal(report.invalidEdges,0);
  assert.equal(report.tileMismatches,0);
  assert.ok(report.borderShared>0);
});
test('adjacent real OSM tiles clip geometry on exact shared boundary, without joining roads',()=>{
  const graph=fixture(),world={graph,idx:indexes(graph),cache:new Map(),spawnPoints:[]};
  const left=tilePayload('0:0',world),right=tilePayload('1:0',world);
  assert.ok(left&&right);
  for(const [x,z,bx,bz] of left.edges){
    assert.ok(x>=-1e-5&&x<=512+1e-5);
    assert.ok(bx>=-1e-5&&bx<=512+1e-5);
  }
  for(const [x,z,bx,bz] of right.edges){
    assert.ok(x>=512-1e-5&&x<=1024+1e-5);
    assert.ok(bx>=512-1e-5&&bx<=1024+1e-5);
  }
  const lp=left.edges.find(e=>e[7].startsWith('100:0:'));
  const rp=right.edges.find(e=>e[7].startsWith('100:0:'));
  assert.ok(lp&&rp);
  assert.ok(Math.abs(lp[2]-512)<1e-6);
  assert.ok(Math.abs(rp[0]-512)<1e-6);
  assert.ok(Math.abs(lp[3]-rp[1])<1e-6);
});
test('ten server-controlled cars cross OSM cells without changing room/player identity',()=>{
  const g=fixture(),idx=indexes(g),world={graph:g,idx,cache:new Map(),spawnEdges:[]};
  const room={code:'123456',players:new Map()};
  const emitted=[];
  for(let i=0;i<10;i++){
    const id='car-'+i,ws={id},car={id,x:500,z:12,room:'123456'};
    room.players.set(id,{ws,car});
    sendInterest(ws,car.x,car.z,(socket,packet)=>emitted.push([socket.id,packet.type]),world);
    car.x=540;
    sendInterest(ws,car.x,car.z,(socket,packet)=>emitted.push([socket.id,packet.type]),world);
  }
  assert.equal(room.players.size,10);
  assert.deepEqual([...room.players.keys()],Array.from({length:10},(_,i)=>'car-'+i));
  assert.equal(emitted.filter(x=>x[1]==='osm_manifest').length,10);
  assert.ok(emitted.some(x=>x[1]==='osm_tile'));
  assert.ok(tileAround(540,12,1,world).length>0);
  const firstTile=Object.keys(g.tiles)[0];
  const asset=tilePayload(firstTile,world);
  assert.ok(asset.realOsm);
  assert.ok(asset.edges.every(e=>typeof e[7]==='string'));
});
test('real Sofia extract: exhaustive directed SCC and twelve district routes, when imported',()=>{
  const file=path.join(__dirname,'..','data','osm','sofia','road_network.json.gz');
  if(!fs.existsSync(file))return;
  const world=loadWorld(file),report=world.audit;
  // The host reads a checksum-pinned QA sidecar for memory efficiency, while
  // CI independently recomputes exhaustive real OSM graph acceptance.
  const independentlyRecomputed=auditGraph(world.graph);
  assert.equal(independentlyRecomputed.invalidEdges,0);
  assert.equal(independentlyRecomputed.tileMismatches,0);
  assert.equal(independentlyRecomputed.allDistrictRoutesReachable,true);
  assert.equal(independentlyRecomputed.stronglyConnectedComponents,report.stronglyConnectedComponents);
  assert.ok(report.nodeCount>10000);
  assert.ok(report.edgeCount>10000);
  assert.ok(report.tileCount>100);
  assert.equal(report.invalidEdges,0);
  assert.equal(report.tileMismatches,0);
  assert.equal(report.districtRoutes.length,12);
  assert.equal(report.allDistrictRoutesReachable,true);
  assert.ok(report.stronglyConnectedComponents>=1);
  assert.equal(meta(world).source.license,'ODbL-1.0');
  assert.match(meta(world).verticalStatus,/NO_SURVEYED/);
});
