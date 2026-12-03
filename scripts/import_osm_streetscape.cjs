'use strict';
// Reproducible, source-bound OSM streetscape. Building outlines and tree points
// are OSM features, not generated substitutes. Heights without height=* are
// visual estimates and MUST NOT be interpreted as measured surveying.
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const Parser=require('osm-pbf-parser');
const {project,key}=require('../src/osm/road_network');
const {cityProfile}=require('../src/osm/city_profiles');
const {appearanceTags}=require('../src/osm/architecture_tags');
const input=process.argv[2],cityId=(process.argv[4]||'sofia').toLowerCase();
const profile=cityProfile(cityId);
const outDir=process.argv[3]||path.join(__dirname,'..','data','osm',cityId);
if(!input||!fs.existsSync(input))throw Error('Usage: node scripts/import_osm_streetscape.cjs Bulgaria.osm.pbf [outputDir] [sofia|plovdiv]');
const bbox=profile.bbox;
const within=(lat,lon)=>lat>=bbox.minLat&&lat<=bbox.maxLat&&lon>=bbox.minLon&&lon<=bbox.maxLon;
const graph=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(outDir,'road_network.json.gz'))));
if(graph.source?.license!=='ODbL-1.0'||graph.city!==profile.city||
  graph.origin?.lat!==profile.origin.lat||graph.origin?.lon!==profile.origin.lon)
  throw Error('OSM graph provenance or city projection mismatch');
const digest=crypto.createHash('sha256');
const points=new Map(),cells=new Map();
const stats={buildings:0,trees:0,lamps:0,footwaySegments:0,taggedRoofs:0,taggedAppearance:0,
 skippedOpen:0,skippedUnsupported:0,skippedMissing:0,skippedSmall:0};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const normId=v=>String(v?.ref===undefined?v:v.ref);
const cell=id=>{
 if(!cells.has(id))cells.set(id,{buildings:[],trees:[],lamps:[],footways:[]});
 return cells.get(id);
};
function validShape(polygon){
 let twiceArea=0;
 for(let i=0;i<polygon.length;i++){
  const a=polygon[i],b=polygon[(i+1)%polygon.length];
  twiceArea+=a[0]*b[1]-b[0]*a[1];
 }
 return Math.abs(twiceArea)/2;
}
function parseHeight(tags){
 const value=String(tags.height||'').trim();
 if(/^\d{1,3}(?:\.\d{1,2})?(?:\s*m)?$/i.test(value)){
  const h=parseFloat(value);
  if(h>=2&&h<=250)return [Math.round(h*10)/10,'osm-height-tag'];
 }
 const level=String(tags['building:levels']||'').trim();
 if(/^\d{1,2}(?:\.\d)?$/.test(level)){
  const v=parseFloat(level);
  if(v>=1&&v<=70)return [Math.round(v*3.1*10)/10,'levels-estimate'];
 }
 return [9.5,'visual-estimate'];
}
const source=fs.createReadStream(input);
source.on('data',b=>digest.update(b));
source.pipe(new Parser()).on('data',batch=>{
 for(const item of batch){
  if(item.type==='node'&&within(item.lat,item.lon)){
    const pos=project(item.lat,item.lon,graph.origin);
    points.set(normId(item.id),pos);
    if(item.tags?.natural==='tree'){
      const obj={id:normId(item.id),position:pos};
      cell(key(...pos)).trees.push(obj);stats.trees++;
    }
    if(item.tags?.highway==='street_lamp'){
      cell(key(...pos)).lamps.push({id:normId(item.id),position:pos});stats.lamps++;
    }
  }else if(item.type==='way'&&['footway','pedestrian','path'].includes(item.tags?.highway)){
    const tags=item.tags||{};
    if(tags.access==='private'||tags.foot==='no'||tags.footway==='crossing'||
      tags.bridge==='yes'||tags.tunnel==='yes'||tags.layer&&Number(tags.layer)!==0)continue;
    const refs=(item.refs||item.nodes||[]).map(normId);
    // Strict consecutive OSM nodes only; missing nodes NEVER create a shortcut.
    for(let i=1;i<refs.length;i++){
      const a=points.get(refs[i-1]),b=points.get(refs[i]);
      if(!a||!b)continue;
      const len=Math.hypot(a[0]-b[0],a[1]-b[1]);
      if(len<.6||len>400)continue;
      const cx=(a[0]+b[0])/2,cz=(a[1]+b[1])/2;
      cell(key(cx,cz)).footways.push({id:normId(item.id)+':'+i,
        from:a,to:b,kind:tags.highway});
      stats.footwaySegments++;
    }
  }else if(item.type==='way'&&(item.tags?.building||item.tags?.['building:part'])){
    const tags=item.tags||{},refs=(item.refs||item.nodes||[]).map(normId);
    if(refs.length<4||refs[0]!==refs[refs.length-1]){
      stats.skippedOpen++;continue;
    }
    if(refs.length>400){stats.skippedUnsupported++;continue;}
    const polygon=refs.slice(0,-1).map(id=>points.get(id));
    if(polygon.some(p=>!p)){stats.skippedMissing++;continue;}
    // Deduplicate only coincident positions; retain actual noncollinear corners.
    const distinct=[];
    for(const p of polygon){
     if(!distinct.length||Math.hypot(p[0]-distinct.at(-1)[0],p[1]-distinct.at(-1)[1])>.03)
       distinct.push(p);
    }
    if(distinct.length<3||validShape(distinct)<12){
      stats.skippedSmall++;continue;
    }
    const cx=distinct.reduce((n,p)=>n+p[0],0)/distinct.length;
    const cz=distinct.reduce((n,p)=>n+p[1],0)/distinct.length;
    const [height,heightSource]=parseHeight(tags);
    const building={id:normId(item.id),outline:distinct,height,heightSource,
      kind:tags.building||'part'};
    const roofShape=String(tags['roof:shape']||'').trim().toLowerCase();
    if(['gabled','skillion'].includes(roofShape)){
      const raw=String(tags['roof:height']||'').trim();
      const parsed=/^\d{1,2}(?:\.\d{1,2})?(?:\s*m)?$/i.test(raw)?Number.parseFloat(raw):null;
      building.roof={shape:roofShape,height:Number.isFinite(parsed)&&parsed>=.3&&parsed<=15?parsed:null};
      stats.taggedRoofs++;
    }
    const appearance=appearanceTags(tags);
    if(appearance){building.appearance=appearance;stats.taggedAppearance++;}
    cell(key(cx,cz)).buildings.push(building);stats.buildings++;
  }
 }
}).on('end',()=>{
 try{
  const sourceSha256=digest.digest('hex');
  if(sourceSha256!==graph.source.sourceSha256)
   throw Error('Streetscape PBF does not match the OSM road graph source SHA-256');
  const ids=[...cells.keys()].sort(),files=[];let offset=0;
  const packPath=path.join(outDir,'streetscape.pack'),manifestPath=path.join(outDir,'streetscape_manifest.json');
  fs.mkdirSync(outDir,{recursive:true});
  const fd=fs.openSync(packPath,'w');
  try{
   for(const id of ids){
    const value=cells.get(id);
    value.buildings.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
    value.trees.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
    value.lamps.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
    value.footways.sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true}));
    const bytes=zlib.gzipSync(Buffer.from(JSON.stringify(value)),{level:6});
    fs.writeSync(fd,bytes,0,bytes.length,offset);
    files.push({id,offset,bytes:bytes.length,sha256:sha(bytes),
      buildings:value.buildings.length,trees:value.trees.length,
      lamps:value.lamps.length,footways:value.footways.length});
    offset+=bytes.length;
   }
  }finally{fs.closeSync(fd);}
  const manifest={schemaVersion:1,city:profile.city,license:'ODbL-1.0',
    attribution:'© OpenStreetMap contributors',sourceSha256,
    roadGraphSha256:sha(fs.readFileSync(path.join(outDir,'road_network.json.gz'))),
    tileSize:512,packBytes:offset,source:graph.source.url,
    stats,tiles:files};
  fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
  console.log(JSON.stringify({manifestPath,packPath,stats,tileCount:files.length,packBytes:offset},null,2));
 }catch(e){console.error(e.stack);process.exitCode=1;}
}).on('error',e=>{console.error(e.stack);process.exitCode=1;});
