'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parse,allowedLinks}=require('../src/osm/connectivity');
const {buildGraph,indexes}=require('../src/osm/road_network');
const {laneGraphAt}=require('../src/osm/lane_graph');
const ORIGIN={lat:42.6977,lon:23.3219};
const DEG=Math.PI/180,R=6378137;
function latlon(x,z){return [ORIGIN.lat+z/(DEG*R),
  ORIGIN.lon+x/(DEG*R*Math.cos(ORIGIN.lat*DEG))];}
function graph(relations){
  return buildGraph({
    nodes:new Map([['A',latlon(0,0)],['B',latlon(10,0)],
      ['C',latlon(20,0)],['D',latlon(10,10)]]),
    ways:[{id:'100',refs:['A','B'],tags:{highway:'primary',oneway:'yes',
      lanes:'3','turn:lanes':'left|through|right'}},
    {id:'200',refs:['B','C'],tags:{highway:'secondary',oneway:'yes',lanes:'2'}},
    {id:'300',refs:['B','D'],tags:{highway:'secondary',oneway:'yes',lanes:'1'}}],
    connectivityRelations:relations,bbox:{},source:{license:'ODbL-1.0'}});
}
test('OSM connectivity parser respects 1-based lanes, optional parentheses and fails closed',()=>{
  assert.deepEqual(parse('1:(1),(2),3|2:4'),[
    {fromLane:0,toLane:0,optional:true},{fromLane:0,toLane:1,optional:true},
    {fromLane:0,toLane:2,optional:false},{fromLane:1,toLane:3,optional:false}]);
  for(const s of ['1,2:3','1:0','2:3,,4','-1:2','foo:1','','1:13'])
    assert.equal(parse(s),null,s);
});
test('explicit OSM connectivity overrides guesses, still marks physical geometry unknown',()=>{
  const g=graph([{id:'771',via:'B',from:'100',to:'200',spec:'1:2|2:(1)|3:1'}]);
  const idx=indexes(g);
  assert.equal(g.connectivity.length,1);
  const a=g.edges.find(e=>e.wayId==='100'),b=g.edges.find(e=>e.wayId==='200');
  const links=allowedLinks(g,idx,a.id,b.id,'B');
  assert.equal(links.length,3);
  assert.deepEqual(links.map(l=>[l.fromLane,l.toLane,l.optional]),[[0,1,false],[1,0,true],[2,0,false]]);
  const generated=laneGraphAt({graph:g,idx},'B').filter(l=>l.to===b.id);
  assert.equal(generated.length,3);
  assert.ok(generated.every(l=>l.sourceRelation==='771'));
  assert.ok(generated.every(l=>l.explicitLaneTopology&& !l.explicitGeometry));
  const other=g.edges.find(e=>e.wayId==='300');
  assert.equal(allowedLinks(g,idx,a.id,other.id,'B'),null);
});
test('malformed explicit relation is quarantined instead of guessed as surveyed',()=>{
  const g=graph([{id:'bad',via:'B',from:'100',to:'200',spec:'1,2:3'}]);
  assert.equal(g.connectivity.length,0);
  assert.deepEqual(g.unsupportedConnectivity,['bad']);
});
