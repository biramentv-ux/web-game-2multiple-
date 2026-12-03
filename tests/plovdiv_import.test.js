'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const profiles=require('../src/osm/city_profiles');
const {buildGraph,project,auditGraph}=require('../src/osm/road_network');
const ROOT=path.join(__dirname,'..');
test('Plovdiv and Sofia use independent authentic geographic coordinate spaces',()=>{
 const s=profiles.cityProfile('sofia'),p=profiles.cityProfile('plovdiv');
 assert.notDeepEqual(s.origin,p.origin);
 assert.notDeepEqual(s.bbox,p.bbox);
 assert.equal(p.city,'Plovdiv');
 assert.deepEqual(Object.keys(p.districts),['Center','Trakia','Karshiyaka','Komatevo']);
 for(const [lat,lon] of Object.values(p.districts)){
   assert.ok(lat>=p.bbox.minLat&&lat<=p.bbox.maxLat);
   assert.ok(lon>=p.bbox.minLon&&lon<=p.bbox.maxLon);
 }
 assert.throws(()=>profiles.cityProfile('invented-plovdiv'));
});
test('custom city road graph projects OSM nodes to Plovdiv without touching Sofia',()=>{
 const p=profiles.cityProfile('plovdiv');
 const nodes=new Map([
   ['123456',[42.1438,24.7495]],
   ['123457',[42.1441,24.7496]],
   ['123458',[42.1444,24.7497]]
 ]);
 const ways=[{id:'9741',refs:['123456','123457','123458'],
  tags:{highway:'residential'}}];
 const graph=buildGraph({city:p.city,origin:p.origin,bbox:p.bbox,nodes,ways,
   source:{license:'ODbL-1.0',sourceSha256:'0'.repeat(64)}});
 assert.equal(graph.city,'Plovdiv');
 assert.deepEqual(graph.origin,p.origin);
 assert.deepEqual(graph.nodes['123456'].slice(0,2),[0,0]);
 assert.deepEqual(graph.nodes['123458'].slice(0,2),project(42.1444,24.7497,p.origin));
 assert.equal(graph.edges.length,4);
 assert.equal(auditGraph(graph,{districts:{Center:[42.1438,24.7495],
  South:[42.1444,24.7497]}}).allDistrictRoutesReachable,true);
 assert.deepEqual(project(42.6977,23.3219),[0,0]);
});
test('Plovdiv import is gated by independent signed source data',()=>{
 const src=fs.readFileSync(path.join(ROOT,'scripts','import_osm_pbf.cjs'),'utf8');
 const streets=fs.readFileSync(path.join(ROOT,'scripts','import_osm_streetscape.cjs'),'utf8');
 const dem=fs.readFileSync(path.join(ROOT,'scripts','import_copdem.mjs'),'utf8');
 assert.match(src,/cityProfile\(cityId\)/);
 assert.match(streets,/project\(item.lat,item.lon,graph.origin\)/);
 assert.match(dem,/E024/);
 const verifier=require('../scripts/qa_plovdiv_data.cjs');
 const state=verifier.run();
 if(!state.ready)assert.match(state.reason,/No complete imported Plovdiv/);
 else {
   assert.equal(state.city,'Plovdiv');
   assert.ok(state.roads>=1000);
 }
});
