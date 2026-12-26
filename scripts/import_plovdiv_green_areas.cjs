'use strict';
// Visual-only import of simple, closed OSM park and grass ways.
// All relation-member ways are excluded rather than filling any unverified hole.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const Parser=require('osm-pbf-parser'),THREE=require('three');
const {project}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles');
const profile=cityProfile('plovdiv');
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area=ring=>ring.reduce((sum,p,i)=>sum+cross([0,0],p,ring[(i+1)%ring.length]),0)/2;
function intersects(a,b,c,d){
 const eps=1e-8,abC=cross(a,b,c),abD=cross(a,b,d),cdA=cross(c,d,a),cdB=cross(c,d,b);
 const on=(p,q,r)=>Math.abs(cross(p,q,r))<=eps&&r.every((v,i)=>v>=Math.min(p[i],q[i])-eps&&v<=Math.max(p[i],q[i])+eps);
 return (abC*abD < 0 && cdA*cdB < 0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
}
function simpleTriangles(ring){
 if(!Array.isArray(ring)||ring.length<3||ring.length>400||ring.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))return null;
 if(new Set(ring.map(p=>p.join(','))).size!==ring.length||Math.abs(area(ring))<4)return null;
 for(let i=0;i<ring.length;i++){
  const a=ring[(i+ring.length-1)%ring.length],b=ring[i],c=ring[(i+1)%ring.length];
  if(Math.abs(cross(a,b,c))<1e-8&&(a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1])>0)return null;
 }
 for(let i=0;i<ring.length;i++)for(let j=i+1;j<ring.length;j++){
  if(j===i+1||(i===0&&j===ring.length-1))continue;
  if(intersects(ring[i],ring[(i+1)%ring.length],ring[j],ring[(j+1)%ring.length]))return null;
 }
 const faces=THREE.ShapeUtils.triangulateShape(ring.map(p=>new THREE.Vector2(...p)),[]);
 const total=faces.reduce((s,[a,b,c])=>s+Math.abs(cross(ring[a],ring[b],ring[c]))/2,0);
 if(!faces.length||Math.abs(total-Math.abs(area(ring)))>Math.max(1e-5,total*1e-9))return null;
 return faces.map(([a,b,c])=>cross(ring[a],ring[b],ring[c])<0?[a,b,c]:[a,c,b]);
}
function classify(t){
 if(!t||t.area==='no'||t.building||t.access==='private'||t.access==='no'||t.tunnel==='yes'||t.bridge==='yes'||t.indoor==='yes'||t.location==='underground'||(t.layer!==undefined&&Number(t.layer)!==0))return null;
 return t.leisure==='park'?'park':t.landuse==='grass'?'grass':null;
}
function buildArea(way,points,relationWays){
 if(relationWays.has(String(way.id)))return {error:'relationMember'};
 const refs=(way.refs||[]).map(String);
 if(refs.length<4||refs[0]!==refs.at(-1))return {error:'open'};
 if(refs.length>401)return {error:'unsupported'};
 const nodes=refs.slice(0,-1).map(id=>points.get(id));
 if(nodes.some(p=>!p))return {error:'missing'};
 const ring=nodes.map(p=>project(...p,profile.origin)),faces=simpleTriangles(ring);
 if(!faces)return {error:'invalid'};
 return {value:{id:String(way.id),kind:classify(way.tags),nodes,ring,faces}};
}
function cellKeys(ring){
 const x=ring.map(p=>p[0]),z=ring.map(p=>p[1]),out=[];
 for(let i=Math.floor(Math.min(...x)/512);i<=Math.floor(Math.max(...x)/512);i++)
  for(let j=Math.floor(Math.min(...z)/512);j<=Math.floor(Math.max(...z)/512);j++)out.push(i+':'+j);
 return out;
}
async function run(source){
 if(!source||!fs.existsSync(source))throw Error('Usage: node scripts/import_plovdiv_green_areas.cjs pinned-bulgaria.osm.pbf');
 const road=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'../data/osm/plovdiv/road_network.json.gz'))));
 if(road.city!==profile.city||road.source.license!=='ODbL-1.0'||road.origin.lat!==profile.origin.lat||road.origin.lon!==profile.origin.lon)throw Error('Invalid map provenance');
 const points=new Map(),ways=[],relationWays=new Set(),sha=crypto.createHash('sha256');
 const {minLat,maxLat,minLon,maxLon}=profile.bbox;
 const input=fs.createReadStream(source);input.on('data',b=>sha.update(b));
 await new Promise((resolve,reject)=>{input.on('error',reject);input.pipe(new Parser()).on('error',reject).on('data',batch=>{for(const item of batch){
  if(item.type==='node'&&item.lat>=minLat&&item.lat<=maxLat&&item.lon>=minLon&&item.lon<=maxLon)
   points.set(String(item.id),[item.lat,item.lon]);
  else if(item.type==='way'&&classify(item.tags))ways.push(item);
  else if(item.type==='relation'&&['multipolygon','boundary'].includes(item.tags?.type))
   for(const m of item.members||[])if(m.type==='way')relationWays.add(String(m.id));
 }}).on('end',resolve);});
 const digest=sha.digest('hex');if(digest!==road.source.sourceSha256)throw Error('PBF SHA does not match the existing road map');
 const stats={park:0,grass:0,relationMember:0,open:0,unsupported:0,missing:0,invalid:0};
 const areas={},tiles={};
 for(const w of ways.sort((a,b)=>a.id-b.id)){
  if(!(w.refs||[]).some(id=>points.has(String(id))))continue;
  const {value,error}=buildArea(w,points,relationWays);
  if(error){stats[error]++;continue;}
  if(areas[value.id])throw Error('Repeated OSM way');
  const keys=cellKeys(value.ring);if(keys.length>64){stats.unsupported++;continue;}
  areas[value.id]=value;stats[value.kind]++;
  for(const key of keys)(tiles[key]??=[]).push(value.id);
 }
 const value={schema:1,city:profile.city,source:road.source.url,sourceSha256:digest,license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',tileSize:512,stats,areas,tiles};
 const target=path.join(__dirname,'../public/plovdiv_green_areas_data.js');
 fs.writeFileSync(target,'// Generated by scripts/import_plovdiv_green_areas.cjs; © OpenStreetMap contributors, ODbL 1.0.\nexport const PLOVDIV_GREEN_AREAS='+JSON.stringify(value)+';\n');
 console.log(JSON.stringify({stats,tiles:Object.keys(tiles).length,areas:Object.keys(areas).length,bytes:fs.statSync(target).size,sourceSha256:digest}));
}
module.exports={simpleTriangles,buildArea,cellKeys,area,classify};
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
