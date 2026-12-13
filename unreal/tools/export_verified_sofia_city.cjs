#!/usr/bin/env node
'use strict';
// Export ALL verified Sofia road tiles to NON-AUTHORITATIVE Unreal visual-only
// JSON, preserving original source OSM street/building/tree coordinates.
// Copernicus GLO-30 DSM is not surveyed road deck or bridge clearance.
// Run once, then use --check to reproduce and verify exactly.
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const {currentWorld,tilePayload}=require(path.join(root,'src/osm/sofia_world.js'));
const {cityProfile}=require(path.join(root,'src/osm/city_profiles.js'));
const base=path.join(root,'unreal/DyrakRacingUE/Content/OSM/Sofia');
const tileDir=path.join(base,'Tiles');
const check=process.argv.includes('--check');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const bytes=x=>Buffer.from(JSON.stringify(x)+'\n');
const read=x=>JSON.parse(fs.readFileSync(x));
const nameOf=id=>{
 const [x,z]=id.split(':').map(Number);
 assert.ok(Number.isSafeInteger(x)&&Number.isSafeInteger(z));
 return 'tile_'+(x<0?'n'+(-x):'p'+x)+'_'+(z<0?'n'+(-z):'p'+z)+'.json';
};
function run(){
 const graphQA=read(path.join(root,'data/osm/sofia/qa_report.json'));
 const streetQA=read(path.join(root,'data/osm/sofia/streetscape_manifest.json'));
 const terrainQA=read(path.join(root,'data/terrain/sofia_copdem_qa.json'));
 const profile=cityProfile('sofia'),world=currentWorld();
 assert.ok(world?.graph&&world.audit,'Original Sofia graph QA required');
 const g=world.graph;
 assert.equal(g.city,'Sofia');
 assert.equal(g.source?.license,'ODbL-1.0');
 assert.equal(g.source?.sourceSha256,streetQA.sourceSha256);
 assert.equal(world.audit.graphSha256,graphQA.graphSha256);
 assert.equal(graphQA.graphSha256,'d907c92a6dd962b5e85cb4c9cc892f416cbbe5e6d401ea178abcd4c6e1ba8f4f');
 assert.equal(graphQA.invalidEdges,0);
 assert.equal(graphQA.tileMismatches,0);
 assert.equal(graphQA.allDistrictRoutesReachable,true);
 assert.equal(streetQA.city,'Sofia');
 assert.equal(streetQA.license,'ODbL-1.0');
 assert.equal(terrainQA.city,'Sofia');
 assert.equal(terrainQA.qa.validForRoadDeck,false);
 assert.equal(terrainQA.qa.validForBridgeClearance,false);
 assert.equal(terrainQA.qa.validCoverage,1);
 assert.deepEqual(g.origin,profile.origin);
 assert.deepEqual(g.bbox,profile.bbox);
 const ids=Object.keys(g.tiles).sort((a,b)=>{
  const [ax,az]=a.split(':').map(Number),[bx,bz]=b.split(':').map(Number);
  return ax-bx||az-bz;
 });
 assert.equal(ids.length,graphQA.tileCount);
 assert.equal(ids.length,1119);
 const used=new Set,seenBuilding=new Set,tiles=[];
 let roadOccurrences=0,buildingOccurrences=0,trees=0,lamps=0,totalBytes=0,sourceHeightTags=0;
 const sourceHeightCounts={},sourceAppearance={};
 if(!check)fs.mkdirSync(tileDir,{recursive:true});
 for(const id of ids){
  const t=tilePayload(id,world);
  assert.ok(t&&t.city==='Sofia'&&t.realOsm&&t.cell===id);
  assert.ok(Array.isArray(t.edges)&&Array.isArray(t.streetscape?.buildings));
  assert.ok(Array.isArray(t.streetscape.trees)&&Array.isArray(t.streetscape.lamps));
  assert.ok(Array.isArray(t.streetscape.footways));
  assert.ok(Number.isInteger(t.terrain?.n)&&t.terrain.n>=2&&t.terrain.n<=64);
  assert.equal(t.terrain.values.length,t.terrain.n**2);
  assert.notEqual(t.terrain.notSurveyedRoadDeck,false);
  for(const edge of t.edges){
   assert.ok(Array.isArray(edge)&&edge.length>=8);
   assert.ok(edge.slice(0,7).every(Number.isFinite));
   assert.equal(typeof edge[7],'string');
  }
  for(const building of t.streetscape.buildings){
   assert.match(String(building.id),/^\d+$/);
   assert.ok(!seenBuilding.has(building.id),'source building duplicate '+building.id);
   seenBuilding.add(building.id);
   assert.ok(Array.isArray(building.outline)&&building.outline.length>=3);
   assert.ok(building.outline.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)));
   assert.ok(['osm-height-tag','levels-estimate','visual-estimate'].includes(building.heightSource));
   sourceHeightCounts[building.heightSource]=(sourceHeightCounts[building.heightSource]||0)+1;
   if(building.heightSource==='osm-height-tag')sourceHeightTags++;
   if(building.appearance)sourceAppearance['tagged']=(sourceAppearance.tagged||0)+1;
  }
  const packet={
   schema:'dyrak-unreal-osm-city-tile-v1',
   purpose:'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE',
   city:'Sofia',realOsm:true,type:t.type,cell:id,origin:g.origin,
   verticalStatus:t.verticalStatus,edges:t.edges,terrain:t.terrain,
   streetscape:t.streetscape,urbanFeatures:t.urbanFeatures,
   provenance:{
    roadSourceSha256:g.source.sourceSha256,
    auditedGraphSha256:graphQA.graphSha256,
    license:'ODbL-1.0',
    attribution:'© OpenStreetMap contributors',
    heightStatus:'Copernicus GLO-30 DSM approximations; NOT surveyed road deck',
    bridgeAndTunnelPolicy:'renderer must NOT infer a driveable bridge or tunnel deck'
   }
  };
  const b=bytes(packet),filename=nameOf(id);
  assert.ok(!used.has(filename));used.add(filename);
  assert.ok(b.length<3000000,'abnormally large source tile '+id);
  const target=path.join(tileDir,filename);
  if(check){
   assert.ok(fs.existsSync(target),'Missing source-pinned tile '+id);
   assert.equal(sha(fs.readFileSync(target)),sha(b),'Sofia source drift '+id);
  } else fs.writeFileSync(target,b,{flag:'wx'});
  roadOccurrences+=t.edges.length;
  buildingOccurrences+=t.streetscape.buildings.length;
  trees+=t.streetscape.trees.length;
  lamps+=t.streetscape.lamps.length;
  totalBytes+=b.length;
  tiles.push({id,file:'Tiles/'+filename,bytes:b.length,sha256:sha(b),
   edgeOccurrences:t.edges.length,buildingOccurrences:t.streetscape.buildings.length,
   trees:t.streetscape.trees.length,lamps:t.streetscape.lamps.length,terrainGrid:t.terrain.n});
 }
 const districtTiles={};
 for(const [district,anchor] of Object.entries(world.audit.districtAnchors)){
  const pos=g.nodes[anchor.nodeId];
  assert.ok(pos,'Missing Sofia district anchor '+district);
  const id=Math.floor(pos[0]/g.tileSize)+':'+Math.floor(pos[1]/g.tileSize);
  assert.ok(used.has(nameOf(id)),'Sofia district anchor outside coverage');
  districtTiles[district]=id;
 }
 const source=streetQA.stats;
 const manifest={
  schema:'dyrak-unreal-osm-city-manifest-v1',
  purpose:'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE',
  city:'Sofia',coverageKind:'verified rectangular urban BBOX, NOT full municipality',
  bbox:g.bbox,origin:g.origin,tileSizeMeters:g.tileSize,
  snapshotSha256:g.source.sourceSha256,graphSha256:graphQA.graphSha256,
  source:'OpenStreetMap/Geofabrik Bulgaria snapshot 2026-12-01',
  license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',
  copyright:'https://www.openstreetmap.org/copyright',
  terrainSource:'Copernicus DEM GLO-30 DSM',
  terrainSha256:terrainQA.source.sha256,
  terrainValidCoverage:terrainQA.qa.validCoverage,
  terrainRoadDeckSurveyed:false,terrainBridgeClearanceSurveyed:false,
  graphRoadEdges:graphQA.edgeCount,graphNodes:graphQA.nodeCount,
  uniqueOSMBuildingRecords:source.buildings,
  visualBuildingRecords:seenBuilding.size,
  osmTrees:source.trees,osmLamps:source.lamps,
  originalStreetscapeCells:streetQA.tiles.length,
  roadCells:ids.length,districtTiles,edgeOccurrences:roadOccurrences,
  buildingOccurrences,renderableTrees:trees,renderableLamps:lamps,
  auditedHeightSources:sourceHeightCounts,sourceAppearanceTags:sourceAppearance.tagged||0,
  sourceTaggedRoofCount:source.taggedRoofs,
  sourceHeightTagsAreSurveyMeasurements:false,
  payloadBytes:totalBytes,tiles
 };
 const manifestPath=path.join(base,'manifest.json'),b=bytes(manifest);
 if(check){
  assert.ok(fs.existsSync(manifestPath),'Missing Sofia manifest');
  assert.equal(sha(fs.readFileSync(manifestPath)),sha(b),'Sofia manifest drift');
 } else fs.writeFileSync(manifestPath,b,{flag:'wx'});
 console.log(JSON.stringify({mode:check?'check':'write',city:'Sofia',roadTiles:tiles.length,
  sourceBuildings:source.buildings,buildingsInRoadCells:seenBuilding.size,originalStreetCells:streetQA.tiles.length,
  renderableTrees:trees,renderableLamps:lamps,districtTiles,
  sourceHeightCounts,taggedAppearance:sourceAppearance.tagged||0,
  payloadBytes:totalBytes,graphSha256:graphQA.graphSha256,snapshotSha256:g.source.sourceSha256,
  surveyedRoadDeck:false},null,2));
}
if(require.main===module)run();
module.exports={run};
