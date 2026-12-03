'use strict';
// On-demand checksum-verified OSM building-footprint/individual-tree cells.
// Only exact OSM coordinates; no invented landmarks or city shortcuts.
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const DIR=path.join(__dirname,'..','..','data','osm','plovdiv');
const manifestPath=path.join(DIR,'streetscape_manifest.json');
const packPath=path.join(DIR,'streetscape.pack');
let state=null;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function loadManifest(roadSourceSha,roadGraphSha){
 if(!fs.existsSync(manifestPath)||!fs.existsSync(packPath))return null;
 const meta=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
 if(meta.schemaVersion!==1||meta.city!=='Plovdiv'||meta.license!=='ODbL-1.0'||
    meta.sourceSha256!==roadSourceSha||meta.roadGraphSha256!==roadGraphSha||
    fs.statSync(packPath).size!==meta.packBytes)
   throw Error('OSM streetscape source/cell pack provenance mismatch');
 const index=new Map(),end=meta.packBytes;
 for(const entry of meta.tiles){
  if(!/^-?\d+:-?\d+$/.test(entry.id)||index.has(entry.id)||
     !Number.isSafeInteger(entry.offset)||entry.offset<0||
     !Number.isSafeInteger(entry.bytes)||entry.bytes<8||
     entry.offset+entry.bytes>end||!/^[a-f0-9]{64}$/.test(entry.sha256))
   throw Error('Invalid OSM streetscape cell index');
  index.set(entry.id,entry);
 }
 return {meta,index};
}
function tile(id,{roadSourceSha,roadGraphSha}){
 if(state===null)state=loadManifest(roadSourceSha,roadGraphSha)||false;
 if(state===false)return null;
 if(state.meta.sourceSha256!==roadSourceSha||state.meta.roadGraphSha256!==roadGraphSha)
  throw Error('OSM streetscape graph switched without reload');
 const entry=state.index.get(id);
 if(!entry)return null;
 const fd=fs.openSync(packPath,'r');
 const bytes=Buffer.alloc(entry.bytes);
 try{
  if(fs.readSync(fd,bytes,0,entry.bytes,entry.offset)!==entry.bytes)
   throw Error('Truncated OSM streetscape cell');
 }finally{fs.closeSync(fd);}
 if(sha(bytes)!==entry.sha256)throw Error('OSM streetscape cell checksum mismatch');
 const data=JSON.parse(zlib.gunzipSync(bytes));
 if(!Array.isArray(data.buildings)||!Array.isArray(data.trees)||
    !Array.isArray(data.lamps)||data.lamps.length!==entry.lamps||
    !Array.isArray(data.footways)||data.footways.length!==entry.footways||
    data.buildings.length!==entry.buildings||data.trees.length!==entry.trees)
   throw Error('OSM streetscape cell counts mismatch');
 return data;
}
function resetForTests(){state=null;}
module.exports={loadManifest,tile,resetForTests};
