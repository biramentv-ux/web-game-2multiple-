#!/usr/bin/env node
/**
 * One-time/controlled ingestion of real public OSM street geometry for a
 * bounded city-sector snapshot. No user names, contributor IDs or changesets
 * are retained. The committed derived graph stays ODbL 1.0.
 */
import { writeFile, mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {graphFromOverpass,overpassQuery,BBOX}=require('../src/plovdiv.js');
const SOURCES=[
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.nchc.org.tw/api/interpreter'
];
const MAX_BODY_BYTES=24*1024*1024;
const key=(tag,name)=>{
  const m=tag.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'));
  return m?.[1]||'';
};
function readOsmXml(xml){
  if(typeof xml!=='string'||xml.length>MAX_BODY_BYTES)
    throw Error('Oversized/untrusted OSM XML');
  const nodes=new Map();
  for(const node of xml.matchAll(/<node\b([^>]*)>/g)){
    const id=key(node[1],'id'),lat=Number(key(node[1],'lat')),
      lon=Number(key(node[1],'lon'));
    if(id&&Number.isFinite(lat)&&Number.isFinite(lon))
      nodes.set(id,{lat,lon});
  }
  const elements=[];
  for(const way of xml.matchAll(/<way\b[^>]*>([\s\S]*?)<\/way>/g)){
    const body=way[1],tags={};
    for(const entry of body.matchAll(/<tag\b([^>]*)\/?\s*>/g)){
      const k=key(entry[1],'k'),v=key(entry[1],'v');
      if(['highway','name','access','vehicle','motor_vehicle','area'].includes(k))
        tags[k]=v;
    }
    if(!tags.highway)continue;
    const geometry=[];
    for(const nd of body.matchAll(/<nd\b([^>]*)\/?\s*>/g)){
      const pt=nodes.get(key(nd[1],'ref'));
      if(pt)geometry.push(pt);
    }
    if(geometry.length>=2)elements.push({type:'way',tags,geometry});
  }
  return {elements};
}
async function request(url,limit=MAX_BODY_BYTES,timeoutMs=25000){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    const response=await fetch(url,{
      signal:controller.signal,
      headers:{'user-agent':'DyrakRacingOSMImporter/0.10 (https://github.com/biramentv-ux/web-game-2multiple-)'},
      redirect:'follow'
    });
    if(!response.ok)throw Error('HTTP '+response.status);
    const raw=await response.arrayBuffer();
    if(raw.byteLength>limit)throw Error('Response exceeds accepted size');
    return new TextDecoder().decode(raw);
  }finally{clearTimeout(timer);}
}
let graph=null,lastError=null;
// Official OSM API is a better single-snapshot source for a small fixed bbox;
// query it FIRST before trying busy public Overpass mirror servers.
try{
  const url='https://api.openstreetmap.org/api/0.6/map?bbox='+
    [BBOX.west,BBOX.south,BBOX.east,BBOX.north].join(',');
  const xml=await request(url);
  graph=graphFromOverpass(readOsmXml(xml));
  console.log('Verified official OSM XML '+graph.edges.length+' roads and '+
    graph.route.length+'m connected route');
}catch(error){
  lastError=error;
  console.warn('Official OSM import unavailable: '+String(error?.message||error).slice(0,200));
}
const query=encodeURIComponent(overpassQuery());
for(const endpoint of SOURCES){
  if(graph)break;
  try{
    const body=await request(endpoint+'?data='+query,8*1024*1024);
    graph=graphFromOverpass(JSON.parse(body));
    console.log('Verified OSM Overpass from '+new URL(endpoint).hostname+
      ' roads='+graph.edges.length+' route='+graph.route.length+'m');
    break;
  }catch(error){
    lastError=error;
    console.warn(new URL(endpoint).hostname+' unavailable: '+String(error?.message||error).slice(0,200));
  }
}
if(!graph)throw Error('No verified Plovdiv OSM data could be retrieved: '+String(lastError));
if(graph.route.checkpoints.length!==4||graph.edges.length<20||graph.license!=='ODbL-1.0')
  throw Error('Invalid imported OpenStreetMap snapshot');
const filepath=join(dirname(new URL(import.meta.url).pathname),'..','data','plovdiv-osm.json');
await mkdir(dirname(filepath),{recursive:true});
await writeFile(filepath,JSON.stringify(graph)+'\n');
console.log('PLOVDIV_OSM_SNAPSHOT_READY paths='+graph.edges.length+
  ' nodes='+graph.nodes.length+' bytes='+JSON.stringify(graph).length);
