'use strict';
// On-demand checksum-verified visual city objects. Only OSM nodes/ways from the
// road graph's exact Geofabrik source SHA. No surveyed tram gauge/bridge height
// or authoritative traffic light timing is implied.
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const cache=new Map();
const fields=['signals','tram','roundabouts','boulevards','pedestrian'];
function manifest(city,roadSourceSha,roadGraphSha){
 const id=city==='Sofia'?'sofia':city==='Plovdiv'?'plovdiv':null;
 if(!id)throw Error('Unsupported OSM feature city');
 if(!cache.has(id)){
  const dir=path.join(__dirname,'..','..','data','osm',id);
  const manifestPath=path.join(dir,'city_features_manifest.json');
  const packPath=path.join(dir,'city_features.pack');
  if(!fs.existsSync(manifestPath)||!fs.existsSync(packPath))return null;
  const meta=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
  if(meta.schemaVersion!==1||meta.city!==city||meta.license!=='ODbL-1.0'||
   !/^[a-f0-9]{64}$/.test(meta.sourceSha256||'')||
   !/^[a-f0-9]{64}$/.test(meta.roadGraphSha256||'')||
   !Number.isSafeInteger(meta.packBytes)||meta.packBytes<100||
   meta.packBytes!==fs.statSync(packPath).size||meta.tileSize!==512)
   throw Error('OSM feature pack provenance invalid');
  const index=new Map(),seen=new Set();
  for(const entry of meta.tiles){
   if(!/^-?\d+:-?\d+$/.test(entry.id)||seen.has(entry.id)||
    !Number.isSafeInteger(entry.offset)||entry.offset<0||
    !Number.isSafeInteger(entry.bytes)||entry.bytes<8||
    entry.offset+entry.bytes>meta.packBytes||
    !/^[a-f0-9]{64}$/.test(entry.sha256||'')||
    fields.some(field=>!Number.isSafeInteger(entry[field])||entry[field]<0))
    throw Error('Invalid source pinned OSM feature cell index');
   seen.add(entry.id);index.set(entry.id,entry);
  }
  cache.set(id,{meta,index,packPath,loaded:new Map()});
 }
 const state=cache.get(id);
 if(state.meta.sourceSha256!==roadSourceSha||state.meta.roadGraphSha256!==roadGraphSha)
  throw Error('OSM city feature source does not match driving graph');
 return state;
}
function tile(city,id,{roadSourceSha,roadGraphSha}){
 const state=manifest(city,roadSourceSha,roadGraphSha);
 if(!state)return null;
 if(state.loaded.has(id))return state.loaded.get(id);
 const entry=state.index.get(id);if(!entry)return null;
 const file=fs.openSync(state.packPath,'r'),bytes=Buffer.alloc(entry.bytes);
 try{
  if(fs.readSync(file,bytes,0,entry.bytes,entry.offset)!==entry.bytes)
   throw Error('Truncated OSM city feature pack');
 }finally{fs.closeSync(file);}
 if(sha(bytes)!==entry.sha256)throw Error('OSM city feature cell SHA mismatch');
 const result=JSON.parse(zlib.gunzipSync(bytes));
 for(const field of fields){
  const features=result[field];
  if(!Array.isArray(features)||features.length!==entry[field])
   throw Error('OSM city feature cell count mismatch: '+field);
  for(const feature of features){
   if(!/^[0-9]+$/.test(feature.id||'')||!Array.isArray(feature.v)||
    feature.v.length!==(field==='signals'?2:4)||
    feature.v.some(n=>!Number.isFinite(n)||Math.abs(n)>35000))
    throw Error('Malformed OSM city feature geometry');
  }
 }
 state.loaded.set(id,result);
 if(state.loaded.size>72)state.loaded.delete(state.loaded.keys().next().value);
 return result;
}
function stats(city,{roadSourceSha,roadGraphSha}){
 return manifest(city,roadSourceSha,roadGraphSha)?.meta.stats??null;
}
module.exports={manifest,tile,stats};
