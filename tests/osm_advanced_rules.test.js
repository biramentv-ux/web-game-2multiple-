'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {buildGraph,indexes,findRoute}=require('../src/osm/road_network');
const {conditionState,transition}=require('../src/osm/restriction_engine');
const {laneGraphAt,laneChangeAllowed,turnKind}=require('../src/osm/lane_graph');
const origin={lat:42.6977,lon:23.3219},DEG=Math.PI/180,R=6378137;
function loc(x,z){return [origin.lat+z/(DEG*R),
  origin.lon+x/(DEG*R*Math.cos(origin.lat*DEG))];}
function graphFor(rules=[]){
  const coords={A:[-20,0],B:[-10,0],C:[0,0],D:[10,0],
    Y:[-10,20],X:[0,20],Z:[20,0],S:[0,-20],N:[0,30],W:[-20,0]};
  const nodes=new Map(Object.entries(coords).map(([id,[x,z]])=>[id,loc(x,z)]));
  const ways=[
    {id:'1',refs:['A','B'],tags:{highway:'primary',oneway:'yes'}},
    {id:'2',refs:['B','C'],tags:{highway:'primary',oneway:'yes'}},
    {id:'3',refs:['C','D'],tags:{highway:'primary',oneway:'yes'}},
    {id:'4',refs:['B','Y'],tags:{highway:'residential'}},
    {id:'5',refs:['C','X'],tags:{highway:'residential'}},
    {id:'6',refs:['D','Z'],tags:{highway:'primary'}},
    {id:'7',refs:['S','C'],tags:{highway:'primary',oneway:'yes',lanes:'3',
      'lanes:forward':'3','turn:lanes:forward':'left|through|right',
      'change:lanes:forward':'no|yes|not_left'}},
    {id:'8',refs:['C','N'],tags:{highway:'secondary',oneway:'yes'}},
    {id:'9',refs:['C','W'],tags:{highway:'secondary',oneway:'yes'}}];
  return buildGraph({nodes,ways,relations:rules,bbox:{},source:{license:'ODbL-1.0'}});
}
test('via-way NO restriction prevents only the full prohibited sequence',()=>{
  const g=graphFor([{id:'NO',from:'1',viaWays:['2'],to:'3',restriction:'no_right_turn'}]);
  const idx=indexes(g),ids=Object.fromEntries(g.edges.map(e=>[e.wayId+':'+e.a+':'+e.b,e.id]));
  const a=ids['1:A:B'],b=ids['2:B:C'],c=ids['3:C:D'],exit=ids['5:C:X'];
  assert.equal(transition(g,idx,a,b).allowed,true);
  const started=transition(g,idx,a,b).active;
  assert.equal(started.length,1);
  assert.equal(transition(g,idx,b,c,started).allowed,false);
  assert.equal(transition(g,idx,b,exit,started).allowed,true);
  const legalDetour=findRoute(g,idx,'A','D');
  assert.ok(legalDetour);
  assert.ok(legalDetour.some(id=>g.edges[id].wayId==='5'));
  assert.ok(findRoute(g,idx,'A','X'));
});
test('via-way ONLY restriction enforces entrance and exit without synthetic turns',()=>{
  const g=graphFor([{id:'ONLY',from:'1',viaWays:['2'],to:'3',restriction:'only_straight_on'}]);
  const idx=indexes(g),ids=Object.fromEntries(g.edges.map(e=>[e.wayId+':'+e.a+':'+e.b,e.id]));
  const a=ids['1:A:B'],b=ids['2:B:C'],to=ids['3:C:D'],exit=ids['4:B:Y'],branch=ids['5:C:X'];
  assert.equal(transition(g,idx,a,exit).allowed,false);
  const active=transition(g,idx,a,b).active;
  assert.equal(transition(g,idx,b,branch,active).allowed,false);
  assert.equal(transition(g,idx,b,to,active).allowed,true);
  assert.ok(findRoute(g,idx,'A','Z'));
  assert.equal(findRoute(g,idx,'A','Y'),null);
});
test('explicit turn:lanes and directional change:lanes connect only matching movements',()=>{
  const g=graphFor(),idx=indexes(g),world={graph:g,idx};
  const arrival=g.edges.find(e=>e.wayId==='7'&&e.b==='C');
  assert.equal(arrival.laneInfo.count,3);
  assert.equal(arrival.laneInfo.turnSource,'explicit');
  const toEast=g.edges.find(e=>e.wayId==='3'&&e.a==='C');
  const toNorth=g.edges.find(e=>e.wayId==='8'&&e.a==='C');
  const toWest=g.edges.find(e=>e.wayId==='9'&&e.a==='C');
  assert.equal(turnKind(g,arrival.id,toEast.id),'right');
  assert.equal(turnKind(g,arrival.id,toWest.id),'left');
  assert.equal(turnKind(g,arrival.id,toNorth.id),'through');
  const moves=laneGraphAt(world,'C').filter(r=>r.from===arrival.id);
  assert.ok(moves.some(r=>r.fromLane===2&&r.to===toEast.id));
  assert.equal(moves.some(r=>r.fromLane===0&&r.to===toEast.id),false);
  assert.ok(moves.some(r=>r.fromLane===0&&r.to===toWest.id));
  assert.ok(moves.some(r=>r.fromLane===1&&r.to===toNorth.id));
  assert.equal(laneChangeAllowed(arrival,0,1),false);
  assert.equal(laneChangeAllowed(arrival,1,2),true);
  assert.equal(moves.every(r=>r.explicitGeometry===false),true);
});
test('conditional restrictions use Europe/Sofia; ambiguous conditions fail closed',()=>{
  assert.equal(conditionState('Mo-Fr 07:00-10:00',new Date('2026-12-03T06:00:00Z')),'active');
  assert.equal(conditionState('Mo-Fr 07:00-10:00',new Date('2026-12-03T17:00:00Z')),'inactive');
  assert.equal(conditionState('unknown magical law',new Date('2026-12-03T06:00:00Z')),'unknown');
  const g=graphFor([{id:'C',from:'1',via:'B',to:'2',unconditional:false,
    restriction:'',conditional:'no_right_turn @ (Mo-Fr 07:00-10:00)'}]);
  const idx=indexes(g),arr=g.edges.find(e=>e.wayId==='1'&&e.b==='B'),
    out=g.edges.find(e=>e.wayId==='2'&&e.a==='B');
  assert.equal(transition(g,idx,arr.id,out.id,[],new Date('2026-12-03T06:00:00Z')).allowed,false);
  assert.equal(transition(g,idx,arr.id,out.id,[],new Date('2026-12-03T17:00:00Z')).allowed,true);
});
