'use strict';
// Reproducible, source-pinned visual city features from the SAME Geofabrik OSM
// PBF as the road graph. No invented rail/tram paths, junctions or signal nodes.
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const Parser=require('osm-pbf-parser');
const {project,key,tileKeysForSegment}=require('../src/osm/road_network');
const {cityProfile}=require('../src/osm/city_profiles');
const cityId=(process.argv[3]||'sofia').toLowerCase();
const profile=cityProfile(cityId);
const file=process.argv[2],dir=path.join(__dirname,'..','data','osm',cityId);
if(!file||!fs.existsSync(file))throw Error('Usage: node scripts/import_osm_city_features.cjs pinned-bulgaria.osm.pbf [sofia|plovdiv]');
const graph=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,'road_network.json.gz'))));
if(graph.city!==profile.city||graph.source?.license!=='ODbL-1.0'||
   graph.origin.lat!==profile.origin.lat||graph.origin.lon!==profile.origin.lon)
 throw Error('Road source/profile mismatch');
const expected=graph.source.sourceSha256;
const roadSha=crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,'road_network.json.gz'))).digest('hex');
const waysUsed=new Set(graph.edges.map(e=>e.wayId));
const within=(lat,lon)=>lat>=profile.bbox.minLat&&lat<=profile.bbox.maxLat&&
 lon>=profile.bbox.minLon&&lon<=profile.bbox.maxLon;
const points=new Map(),cells=new Map();
const fields=['signals','tram','roundabouts','boulevards','pedestrian'];
const stats={signals:0,tram:0,roundabouts:0,boulevards:0,pedestrian:0,
 skippedVertical:0,sourceNodes:0,sourceWays:0};
function cell(id){
 if(!cells.has(id))cells.set(id,Object.fromEntries(fields.map(f=>[f,[]])));
 return cells.get(id);
}
function clip(a,b,id,size=512){
 const [ix,iz]=id.split(':').map(Number),x0=ix*size,x1=x0+size,z0=iz*size,z1=z0+size;
 const dx=b[0]-a[0],dz=b[1]-a[1];
 let lo=0,hi=1;
 for(const [p,q]of [[-dx,a[0]-x0],[dx,x1-a[0]],[-dz,a[1]-z0],[dz,z1-a[1]]]){
  if(Math.abs(p)<1e-12){if(q<0)return null;continue;}
  const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);
  if(lo>hi)return null;
 }
 return [a[0]+lo*dx,a[1]+lo*dz,a[0]+hi*dx,a[1]+hi*dz].map(x=>+x.toFixed(3));
}
function refsOf(item){return (item.refs||item.nodes||[]).map(n=>String(n?.ref===undefined?n:n.ref));}
function insertSegment(kind,a,b,wayId,tags){
 if(!a||!b||Math.hypot(a[0]-b[0],a[1]-b[1])<.05)return;
 // Road-deck elevations, track overpasses and tunnels are not surveyed.
 const vertical=tags.bridge==='yes'||tags.bridge==='viaduct'||
  tags.tunnel==='yes'||(Number(tags.layer)||0)!==0;
 if(vertical){stats.skippedVertical++;return;}
 const name=kind==='boulevards'?String(tags.name||'').trim().slice(0,100):undefined;
 for(const tile of tileKeysForSegment(a,b)){
  const coords=clip(a,b,tile);
  if(!coords||Math.hypot(coords[2]-coords[0],coords[3]-coords[1])<.05)continue;
  const entry={id:String(wayId),v:coords};
  if(name)entry.name=name;
  cell(tile)[kind].push(entry);
  stats[kind]++;
 }
}
const digest=crypto.createHash('sha256');
const input=fs.createReadStream(file);
input.on('data',buf=>digest.update(buf));
input.pipe(new Parser()).on('data',batch=>{
 for(const item of batch){
  if(item.type==='node'){
   if(!within(item.lat,item.lon))continue;
   stats.sourceNodes++;
   const pos=project(item.lat,item.lon,profile.origin);
   points.set(String(item.id),pos);
   if(item.tags?.highway==='traffic_signals'){
    cell(key(...pos)).signals.push({id:String(item.id),v:pos});
    stats.signals++;
   }
  }else if(item.type==='way'){
   const tags=item.tags||{};
   const tram=tags.railway==='tram'&&!['construction','proposed'].includes(tags.railway);
   const roundabout=tags.junction==='roundabout'&&waysUsed.has(String(item.id));
   const boulevard=waysUsed.has(String(item.id))&&
     /^(trunk|primary|secondary|tertiary)(?:_link)?$/.test(tags.highway||'')&&
     /(?:^|\s)(?:бул\.?|bul\.?|boulevard|bulevard|булевард)(?:\s|\.|$)/i.test(tags.name||'');
   const pedestrian=tags.highway==='pedestrian'&&tags.access!=='private'&&
     tags.foot!=='no'&&tags.area!=='yes';
   const kind=tram?'tram':roundabout?'roundabouts':boulevard?'boulevards':pedestrian?'pedestrian':null;
   if(!kind)continue;
   stats.sourceWays++;
   const refs=refsOf(item);
   for(let i=1;i<refs.length;i++)
    insertSegment(kind,points.get(refs[i-1]),points.get(refs[i]),item.id,tags);
  }
 }
}).on('end',()=>{
 try{
  const actual=digest.digest('hex');
  if(actual!==expected)throw Error('OSM geodata source checksum mismatch '+actual);
  const out=[],pieces=[];let offset=0;
  for(const id of [...cells.keys()].sort()){
   const value=cell(id);
   for(const f of fields)value[f].sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true})||
     a.v[0]-b.v[0]||a.v[1]-b.v[1]);
   const bytes=zlib.gzipSync(Buffer.from(JSON.stringify(value)),{level:7});
   pieces.push(bytes);
   out.push({id,offset,bytes:bytes.length,
    sha256:crypto.createHash('sha256').update(bytes).digest('hex'),
    ...Object.fromEntries(fields.map(f=>[f,value[f].length]))});
   offset+=bytes.length;
  }
  const manifest={schemaVersion:1,city:profile.city,license:'ODbL-1.0',
   attribution:'© OpenStreetMap contributors',licenseUrl:'https://www.openstreetmap.org/copyright',
   sourceSha256:expected,roadGraphSha256:roadSha,packBytes:offset,tileSize:512,
   source:graph.source.url,stats,tiles:out,
   notes:'Visual only: no surveyed track gauge, signal timing, bridge elevation or lane positions.'};
  fs.writeFileSync(path.join(dir,'city_features.pack'),Buffer.concat(pieces));
  fs.writeFileSync(path.join(dir,'city_features_manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log(JSON.stringify({city:profile.city,stats,tiles:out.length,bytes:offset,sourceSha256:actual},null,2));
 }catch(e){console.error(e.stack);process.exitCode=1;}
}).on('error',e=>{console.error(e.stack);process.exitCode=1;});
