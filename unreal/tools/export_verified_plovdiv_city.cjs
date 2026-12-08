#!/usr/bin/env node
'use strict';
// Export ALL available QA-approved Plovdiv OSM road cells to visual-only Unreal
// tile files. NEVER changes the authoritative graph, OSM coordinates or physics.
// Note: existing coverage is a rectangular urban BBOX, NOT administrative city limits.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const {currentWorld,tilePayload}=require(path.join(root,'src/osm/plovdiv_world.js'));
const {run:qaPlovdiv}=require(path.join(root,'scripts/qa_plovdiv_data.cjs'));
const {cityProfile}=require(path.join(root,'src/osm/city_profiles.js'));
const outDir=path.join(root,'unreal/DyrakRacingUE/Content/OSM/Plovdiv');
const tileDir=path.join(outDir,'Tiles');
const manifestPath=path.join(outDir,'manifest.json');
const mode=process.argv.includes('--check')?'check':'write';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const asBuffer=o=>Buffer.from(JSON.stringify(o)+'\n','utf8');
const ensureArray=(x,label)=>assert.ok(Array.isArray(x),label);
const nameFor=id=>{
  const [x,z]=id.split(':').map(Number);
  assert.ok(Number.isSafeInteger(x)&&Number.isSafeInteger(z));
  return 'tile_'+(x<0?'n'+(-x):'p'+x)+'_'+(z<0?'n'+(-z):'p'+z)+'.json';
};
function verifySource(){
  const qa=qaPlovdiv({requireData:true});
  assert.equal(qa.ready,true);
  const p=cityProfile('plovdiv'),world=currentWorld();
  assert.ok(world?.graph&&world.audit);
  assert.equal(world.graph.city,'Plovdiv');
  assert.equal(world.graph.source.license,'ODbL-1.0');
  assert.equal(world.graph.source.sourceSha256,qa.snapshotSha256);
  assert.equal(world.audit.graphSha256,qaPlovdivGraphSha());
  assert.equal(world.audit.invalidEdges,0);
  assert.equal(world.audit.tileMismatches,0);
  assert.equal(world.audit.allDistrictRoutesReachable,true);
  assert.deepEqual(world.graph.origin,p.origin);
  assert.deepEqual(world.graph.bbox,p.bbox);
  return {world,qa,p};
}
function qaPlovdivGraphSha(){
  return JSON.parse(fs.readFileSync(path.join(root,'data/osm/plovdiv/qa_report.json'),'utf8')).graphSha256;
}
function makePacket(id,world){
  const original=tilePayload(id,world);
  assert.ok(original&&original.realOsm&&original.city==='Plovdiv');
  assert.equal(original.cell,id);
  ensureArray(original.edges,'road segments must exist');
  ensureArray(original.streetscape.buildings,'building outlines');
  ensureArray(original.streetscape.trees,'trees');
  ensureArray(original.streetscape.lamps,'lamps');
  ensureArray(original.streetscape.footways,'footways');
  assert.ok(original.terrain?.n>=2&&original.terrain.n<=64);
  assert.equal(original.terrain.values.length,original.terrain.n**2);
  assert.ok(original.terrain.notSurveyedRoadDeck!==false,
    'DSM road-deck flag must remain NOT surveyed');
  for(const e of original.edges){
    assert.ok(Array.isArray(e)&&e.length>=8);
    assert.ok(e.slice(0,7).every(Number.isFinite));
    assert.equal(typeof e[7],'string');
  }
  return {
    schema:'dyrak-unreal-osm-city-tile-v1',
    purpose:'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE',
    city:original.city,realOsm:true,type:original.type,
    cell:id,origin:original.origin,verticalStatus:original.verticalStatus,
    edges:original.edges,terrain:original.terrain,
    streetscape:original.streetscape,
    urbanFeatures:original.urbanFeatures,
    provenance:{
      roadSourceSha256:world.graph.source.sourceSha256,
      auditedGraphSha256:world.audit.graphSha256,
      license:'ODbL-1.0',
      attribution:'© OpenStreetMap contributors',
      heightStatus:'Copernicus GLO-30 DSM approximations; NOT surveyed road deck',
      bridgeAndTunnelPolicy:'renderer may show tagged footprint, NO UNSURVEYED DRIVABLE DECK'
    }
  };
}
function run(){
  const {world,qa,p}=verifySource();
  const ids=Object.keys(world.graph.tiles).sort((a,b)=>{
    const [ax,az]=a.split(':').map(Number),[bx,bz]=b.split(':').map(Number);
    return ax-bx||az-bz;
  });
  assert.equal(ids.length,world.audit.tileCount);
  assert.ok(ids.length>=400,'Unexpectedly small Plovdiv urban coverage');
  const written=new Set(),tiles=[];
  let sumBytes=0,edgeOccurrences=0,buildingOccurrences=0;
  if(mode==='write')fs.mkdirSync(tileDir,{recursive:true});
  for(const id of ids){
    const packet=makePacket(id,world);
    const file=nameFor(id);
    assert.ok(!written.has(file),'Tile filename collision');
    written.add(file);
    const content=asBuffer(packet);
    assert.ok(content.length<3_000_000,'tile unexpectedly large');
    sumBytes+=content.length;
    edgeOccurrences+=packet.edges.length;
    buildingOccurrences+=packet.streetscape.buildings.length;
    const target=path.join(tileDir,file);
    if(mode==='check'){
      assert.ok(fs.existsSync(target),'Missing tile: '+file);
      assert.equal(sha(fs.readFileSync(target)),sha(content),'Drift in '+file);
    }else fs.writeFileSync(target,content);
    tiles.push({id,file:'Tiles/'+file,bytes:content.length,sha256:sha(content),
      edgeOccurrences:packet.edges.length,buildingOccurrences:packet.streetscape.buildings.length,
      trees:packet.streetscape.trees.length,lamps:packet.streetscape.lamps.length,
      terrainGrid:packet.terrain.n});
  }
  const buildingMeta=JSON.parse(fs.readFileSync(path.join(root,
    'data/osm/plovdiv/streetscape_manifest.json'),'utf8'));
  const dsmMeta=JSON.parse(fs.readFileSync(path.join(root,
    'data/terrain/plovdiv_copdem_qa.json'),'utf8'));
  assert.equal(dsmMeta.qa.validForRoadDeck,false);
  assert.equal(dsmMeta.qa.validForBridgeClearance,false);
  const districtTiles={};
  for(const [district,anchor] of Object.entries(world.audit.districtAnchors)){
    const pos=world.graph.nodes[anchor.nodeId];
    assert.ok(pos,'Missing district anchor '+district);
    const id=Math.floor(pos[0]/world.graph.tileSize)+':'+Math.floor(pos[1]/world.graph.tileSize);
    assert.ok(ids.includes(id),'District anchor outside verified tile grid');
    districtTiles[district]=id;
  }
  const manifest={
    schema:'dyrak-unreal-osm-city-manifest-v1',
    purpose:'OFFLINE_VISUAL_ONLY_NOT_AUTHORITATIVE',
    city:'Plovdiv',coverageKind:'verified rectangular urban BBOX, NOT full municipality',
    bbox:p.bbox,origin:p.origin,tileSizeMeters:world.graph.tileSize,
    snapshotSha256:qa.snapshotSha256,
    graphSha256:world.audit.graphSha256,
    source:'OpenStreetMap/Geofabrik Bulgaria snapshot 2026-12-01',
    license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',
    copyright:'https://www.openstreetmap.org/copyright',
    terrainSource:'Copernicus DEM GLO-30 DSM',terrainSha256:dsmMeta.source.sha256,
    terrainValidCoverage:dsmMeta.qa.validCoverage,
    terrainRoadDeckSurveyed:false,
    terrainBridgeClearanceSurveyed:false,
    graphRoadEdges:qa.roads,graphNodes:qa.nodes,
    uniqueOSMBuildingRecords:buildingMeta.stats.buildings,
    osmTrees:buildingMeta.stats.trees,osmLamps:buildingMeta.stats.lamps,
    osmFootwaySegments:buildingMeta.stats.footwaySegments,
    roadCells:ids.length,districtTiles,edgeOccurrences,buildingOccurrences,
    payloadBytes:sumBytes,tiles
  };
  const manifestBytes=asBuffer(manifest);
  if(mode==='check'){
    assert.ok(fs.existsSync(manifestPath),'Missing Plovdiv manifest');
    assert.equal(sha(fs.readFileSync(manifestPath)),sha(manifestBytes),'Manifest drift');
  }else{
    fs.mkdirSync(outDir,{recursive:true});
    fs.writeFileSync(manifestPath,manifestBytes);
  }
  console.log(JSON.stringify({mode,city:'Plovdiv',cells:ids.length,
    graphRoadEdges:qa.roads,buildings:qa.buildings,DSMcoverage:qa.terrainValidCoverage,
    payloadBytes:sumBytes,manifestBytes:manifestBytes.length,
    districts:districtTiles,graphSha256:world.audit.graphSha256,
    sourceSha256:qa.snapshotSha256,claim:'BBOX city coverage; no Unreal runtime streaming or photo textures yet'},null,2));
}
if(require.main===module)run();
module.exports={run};
