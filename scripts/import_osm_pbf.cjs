'use strict';
// Reproducible OSM -> directed motor-vehicle graph. Never fabricates links.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const Parser=require('osm-pbf-parser');
const { buildGraph, auditGraph }=require('../src/osm/road_network');
const {cityProfile}=require('../src/osm/city_profiles');
const {writeShards}=require('./generate_osm_shards.cjs');
const input=process.argv[2],cityId=(process.argv[4]||'sofia').toLowerCase();
const profile=cityProfile(cityId);
const output=process.argv[3] || path.join(__dirname,'..','data','osm',cityId,'road_network.json.gz');
if(!input || !fs.existsSync(input)) {
  console.error('Usage: node scripts/import_osm_pbf.cjs input.osm.pbf [output.json.gz] [sofia|plovdiv]');
  process.exit(2);
}
const bbox=profile.bbox;
const nodes=new Map(), ways=[], relations=[], connectivityRelations=[];
const allowed=/^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road)(?:_link)?$/;
const within=(lat,lon)=>lat>=bbox.minLat&&lat<=bbox.maxLat&&lon>=bbox.minLon&&lon<=bbox.maxLon;
function nameId(v){return String(v);}
function refsOf(item){
 const value=item.refs||item.nodes||[];
 return value.map(v=>nameId(v.ref===undefined?v:v.ref));
}
function permitted(tags){
 const highway=tags?.highway;
 if(!allowed.test(highway||''))return false;
 if(tags.area==='yes' || tags.construction || tags.proposed)return false;
 for(const k of ['access','vehicle','motor_vehicle','motorcar']){
   if(['no','private','agricultural','forestry'].includes(tags[k]))return false;
 }
 return true;
}
const digest=crypto.createHash('sha256');
let count={total:0,nodes:0,ways:0,relations:0};
const stream=fs.createReadStream(input);
stream.on('data',chunk=>digest.update(chunk));
stream.on('error',err=>{console.error(err);process.exitCode=1;});
stream.pipe(new Parser()).on('data',batch=>{
 for(const item of batch){
   count.total++;
   if(item.type==='node'){
     count.nodes++;
     if(within(item.lat,item.lon))nodes.set(nameId(item.id),[item.lat,item.lon]);
   } else if(item.type==='way'){
     count.ways++;
     if(!permitted(item.tags))continue;
     const refs=refsOf(item);
     if(refs.some((ref,i)=>i>0&&nodes.has(ref)&&nodes.has(refs[i-1])))
       ways.push({id:nameId(item.id),refs,tags:item.tags||{}});
   } else if(item.type==='relation' && item.tags?.type==='connectivity'){
     count.relations++;
     const rel={id:nameId(item.id),spec:item.tags.connectivity||'',from:null,to:null,via:null};
     for(const m of item.members||[]){
       if(m.role==='from'&&m.type==='way')rel.from=nameId(m.id);
       if(m.role==='to'&&m.type==='way')rel.to=nameId(m.id);
       if(m.role==='via'&&m.type==='node')rel.via=nameId(m.id);
     }
     if(rel.from&&rel.to&&rel.via)connectivityRelations.push(rel);
   } else if(item.type==='relation' && /^restriction(?::(?:motorcar|motor_vehicle))?$/.test(item.tags?.type||'')){
     count.relations++;
     const rel={id:nameId(item.id),restriction:item.tags.restriction || '',
       motorcarRestriction:item.tags['restriction:motorcar']||item.tags['restriction:motor_vehicle']||'',
       conditional:item.tags['restriction:conditional']||item.tags['restriction:motorcar:conditional']||item.tags['restriction:motor_vehicle:conditional']||'',
       except:item.tags.except || '',from:null,to:null,via:null,viaWays:[]};
     for(const m of item.members||[]){
       if(m.role==='from'&&m.type==='way')rel.from=nameId(m.id);
       if(m.role==='to'&&m.type==='way')rel.to=nameId(m.id);
       if(m.role==='via'&&m.type==='node')rel.via=nameId(m.id);
       if(m.role==='via'&&m.type==='way')rel.viaWays.push(nameId(m.id));
     }
     if(rel.from&&rel.to)relations.push(rel);
   }
 }
}).on('end',()=>{
 try {
   const graph=buildGraph({nodes,ways,relations,connectivityRelations,bbox,
    city:profile.city,origin:profile.origin,source:{
     name:'OpenStreetMap/Geofabrik Bulgaria',
     url:cityId==='sofia'?'https://download.geofabrik.de/europe/bulgaria/bulgaria-261201.osm.pbf':
       'https://download.geofabrik.de/europe/bulgaria-latest.osm.pbf',
     date:cityId==='sofia'?'2026-12-01':'rolling snapshot; SHA-256 pinned on import',
     sourceSha256:digest.digest('hex'),
     license:'ODbL-1.0',
     attribution:'© OpenStreetMap contributors',
     licenseUrl:'https://www.openstreetmap.org/copyright'
   }});
   const audit=auditGraph(graph,{districts:profile.districts,
     preferLargestScc:cityId==='plovdiv'});
   if(graph.city!==profile.city||!graph.edges.length||
       !audit.allDistrictRoutesReachable||audit.districtRoutes.length!==12||
       audit.nodeCount<1000||audit.edgeCount<1000)
     throw Error('OSM city import failed street connectivity or regional coverage gates: '+
       JSON.stringify({city:profile.city,nodeCount:audit.nodeCount,edgeCount:audit.edgeCount,
         largestScc:audit.largestScc,anchors:audit.districtAnchors,
         brokenRoutes:audit.districtRoutes.filter(r=>!r.reachable)}));
   fs.mkdirSync(path.dirname(output),{recursive:true});
   const json=JSON.stringify(graph);
   fs.writeFileSync(output,zlib.gzipSync(json,{level:9}));
   const graphSha256=crypto.createHash('sha256').update(fs.readFileSync(output)).digest('hex');
   const qa={input:count,outputBytes:fs.statSync(output).size,graphSha256,...audit};
   writeShards(graph,output,qa);
   console.log(JSON.stringify({output,bytes:fs.statSync(output).size,input:count,audit},null,2));
   if(audit.invalidEdges || audit.tileMismatches)process.exitCode=1;
 }catch(err){console.error(err.stack);process.exitCode=1;}
}).on('error',err=>{console.error(err.stack);process.exitCode=1;});
