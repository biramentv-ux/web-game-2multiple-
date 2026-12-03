'use strict';
// Accept only authentic, source-pinned Plovdiv OSM/DSM artifacts.
// Fails closed: missing sources never advertise a playable Plovdiv city.
const fs=require('node:fs'),path=require('node:path');
const zlib=require('node:zlib'),crypto=require('node:crypto');
const {cityProfile}=require('../src/osm/city_profiles');
const {project,auditGraph}=require('../src/osm/road_network');
const p=cityProfile('plovdiv');
const base=path.join(__dirname,'..','data','osm','plovdiv');
const graphFile=path.join(base,'road_network.json.gz');
const reportFile=path.join(base,'qa_report.json');
const manifestFile=path.join(base,'streetscape_manifest.json');
const packFile=path.join(base,'streetscape.pack');
const demFile=path.join(__dirname,'..','data','terrain','plovdiv_copdem_glo30.json.gz');
const all=[graphFile,reportFile,manifestFile,packFile,demFile];
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function run({requireData=false}={}){
 const missing=all.filter(f=>!fs.existsSync(f));
 if(missing.length){
   if(requireData)throw Error('Missing authentic Plovdiv geodata: '+missing.map(x=>path.relative(base,x)).join(', '));
   return {ready:false,reason:'No complete imported Plovdiv OSM + DSM snapshot'};
 }
 const bytes=fs.readFileSync(graphFile),audit=JSON.parse(fs.readFileSync(reportFile));
 if(sha(bytes)!==audit.graphSha256)throw Error('Plovdiv graph checksum mismatch');
 const graph=JSON.parse(zlib.gunzipSync(bytes));
 if(graph.schemaVersion!==1||graph.city!=='Plovdiv'||graph.source?.license!=='ODbL-1.0'||
    graph.origin?.lat!==p.origin.lat||graph.origin?.lon!==p.origin.lon||
    graph.bbox?.minLat!==p.bbox.minLat||graph.bbox?.minLon!==p.bbox.minLon||
    !/^[0-9a-f]{64}$/.test(graph.source?.sourceSha256||'')||
    graph.edges.length<1000||Object.keys(graph.nodes).length<1000)
   throw Error('Plovdiv source identity or road coverage failed');
 if(audit.invalidEdges!==0||audit.tileMismatches!==0||
   audit.allDistrictRoutesReachable!==true||audit.districtRoutes?.length!==12)
   throw Error('Plovdiv routing connectivity check failed');
 const manifest=JSON.parse(fs.readFileSync(manifestFile));
 if(manifest.city!=='Plovdiv'||manifest.license!=='ODbL-1.0'||
    manifest.roadGraphSha256!==audit.graphSha256||
    manifest.sourceSha256!==graph.source.sourceSha256||
    manifest.packBytes!==fs.statSync(packFile).size||
    !Array.isArray(manifest.tiles)||manifest.tiles.length<10)
   throw Error('Plovdiv building pack provenance failed');
 const heights=JSON.parse(zlib.gunzipSync(fs.readFileSync(demFile)));
 if(heights.schemaVersion!==1||heights.city!=='Plovdiv'||
    heights.kind!=='DSM'||heights.qa?.validCoverage<.98||
    heights.qa?.validForRoadDeck!==false||heights.qa?.validForBridgeClearance!==false||
    heights.heights.length!==heights.width*heights.height||
    heights.horizontalCrs!=='EPSG:4326')
   throw Error('Plovdiv DEM coverage or provenance failed');
 // Verify all four city anchors are actual nodes from THIS extracted map,
 // with plausible geodesic projection; never alias Sofia's origin.
 for(const [name,point] of Object.entries(audit.districtAnchors)){
   const node=graph.nodes[point.nodeId];
   if(!node||point.distanceMeters>1800)
     throw Error('Missing authentic Plovdiv road anchor '+name);
   const reprojected=project(node[2],node[3],p.origin);
   if(Math.hypot(reprojected[0]-node[0],reprojected[1]-node[1])>.015)
     throw Error('Plovdiv road projection mismatch '+name);
 }
 const shardDir=path.join(base,'shards');
 const shardManifestFile=path.join(shardDir,'manifest.json');
 const shardBytes=fs.readFileSync(shardManifestFile);
 if(sha(shardBytes)!==audit.shardManifestSha256)
   throw Error('Plovdiv shard manifest digest mismatch');
 const shards=JSON.parse(shardBytes);
 if(shards.graphSha256!==audit.graphSha256||shards.kind!=='verified_osm_shards')
   throw Error('Plovdiv graph shard identity mismatch');
 for(const section of ['meta','nodes','edges','tiles','restrictions','connectivity']){
   if(!Array.isArray(shards.sections?.[section]))throw Error('Missing shard section '+section);
   for(const entry of shards.sections[section]){
     if(!/^(meta|nodes|edges|tiles|restrictions|connectivity)-\d{3}\.json\.gz$/.test(entry.file)||
        !entry.file.startsWith(section+'-'))throw Error('Unapproved shard filename');
     const blob=fs.readFileSync(path.join(shardDir,entry.file));
     if(blob.length!==entry.bytes||sha(blob)!==entry.sha256)
       throw Error('Plovdiv shard checksum mismatch: '+entry.file);
   }
 }
 return {ready:true,city:graph.city,roads:graph.edges.length,
   nodes:Object.keys(graph.nodes).length,buildings:manifest.stats.buildings,
   trees:manifest.stats.trees,lamps:manifest.stats.lamps,
   terrainValidCoverage:heights.qa.validCoverage,
   snapshotSha256:graph.source.sourceSha256,streetscapeBytes:manifest.packBytes};
}
if(require.main===module){
 try{const state=run({requireData:process.argv.includes('--required')});
   console.log(JSON.stringify(state,null,2));if(!state.ready)process.exitCode=2;
 }catch(error){console.error(error.stack);process.exitCode=1;}
}
module.exports={run};
