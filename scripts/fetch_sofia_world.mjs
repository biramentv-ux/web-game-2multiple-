#!/usr/bin/env node
/**
 * Reviewable, small-area ODbL 1.0 world data import for four Sofia sectors.
 * Never called from the game client. No player tracking or secret endpoints.
 * Official OSM extract -> geometry validation -> immutable Git snapshot.
 */
import {writeFile,mkdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {CONFIGS,SOURCES}=require('../src/sofia_districts');
const sofia=require('../src/sofia');
const {parseOsmXml,worldFromParsed}=require('../src/osm_features');
const root=join(dirname(new URL(import.meta.url).pathname),'..','data');
const SECTORS=[
  {id:'sofia-osm',center:sofia.CENTER,bounds:sofia.BBOX},
  ...Object.values(CONFIGS).map(c=>({id:c.id,center:c.center,bounds:c.bounds}))
];
const API='https://api.openstreetmap.org/api/0.6/map?bbox=';
const LIMIT_BYTES=30*1024*1024;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fetchXml(sector){
  const b=sector.bounds;
  const url=API+[b.west,b.south,b.east,b.north].join(',');
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),35000);
  try{
    const response=await fetch(url,{
      signal:controller.signal,headers:{
        'user-agent':'DyrakRacingOSMReview/0.12 (GitHub biramentv-ux/web-game-2multiple-)',
        'accept':'application/xml'
      }
    });
    if(!response.ok)throw Error('OSM HTTP '+response.status);
    const length=Number(response.headers.get('content-length'))||0;
    if(length>LIMIT_BYTES)throw Error('OSM sector response exceeds budget');
    const data=await response.arrayBuffer();
    if(data.byteLength>LIMIT_BYTES)throw Error('OSM bytes exceed budget');
    const xml=new TextDecoder().decode(data);
    if(!xml.includes('<osm'))throw Error('Unexpected non-OSM response');
    return xml;
  }finally{clearTimeout(timer);}
}
await mkdir(root,{recursive:true});
for(let i=0;i<SECTORS.length;i++){
  const sector=SECTORS[i];
  try{
    const xml=await fetchXml(sector);
    const parsed=parseOsmXml(xml);
    let graph;
    if(sector.id==='sofia-osm'){
      graph=sofia.graphFromOverpass(parsed);
      Object.assign(graph,worldFromParsed(parsed,sofia.CENTER));
    }else{
      const source=SOURCES[sector.id];
      graph=source.buildGraph(parsed);
      source.setGraph(graph);
    }
    if(graph.edges.length<25||graph.route?.checkpoints?.length!==4||
       graph.license!=='ODbL-1.0'||graph.buildings.length<10)
      throw Error('Real street/building geometry did not pass validation');
    const out=join(root,sector.id+'.json');
    await writeFile(out,JSON.stringify(graph)+'\n');
    console.log('OSM_SECTOR_READY '+sector.id+
      ' roads='+graph.edges.length+' nodes='+graph.nodes.length+
      ' route='+graph.route.length+'m buildings='+graph.buildings.length+
      ' lights='+graph.signals.length+' bridges='+graph.bridges.length+
      ' bytes='+JSON.stringify(graph).length);
  }catch(error){
    console.error('OSM_SECTOR_FAILED '+sector.id+' '+error.message);
    process.exitCode=1;break;
  }
  if(i<SECTORS.length-1)await pause(1500); // avoid hammering public OSM API
}
