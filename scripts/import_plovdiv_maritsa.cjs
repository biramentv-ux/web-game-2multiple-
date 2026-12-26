'use strict';
// Exact source-pinned Maritsa riverbank multipolygons discovered in Plovdiv's
// OSM profile. Assemble only complete node-ID rings; reject ambiguity and holes
// that cannot be assigned uniquely. No interpolation or centerline extrusion.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const Parser=require('osm-pbf-parser'),THREE=require('three');
const {project}=require('../src/osm/road_network'),{cityProfile}=require('../src/osm/city_profiles');
const profile=cityProfile('plovdiv');
const TARGETS=['12546662','12546663','12569913'];
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area=r=>r.reduce((n,a,i)=>n+a[0]*r[(i+1)%r.length][1]-a[1]*r[(i+1)%r.length][0],0)/2;
function intersects(a,b,c,d){
 if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.max(c[0],d[0])<Math.min(a[0],b[0])||
  Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.max(c[1],d[1])<Math.min(a[1],b[1]))return false;
 const eps=1e-8,abC=cross(a,b,c),abD=cross(a,b,d),cdA=cross(c,d,a),cdB=cross(c,d,b);
 const on=(p,q,r)=>Math.abs(cross(p,q,r))<=eps&&r.every((v,i)=>v>=Math.min(p[i],q[i])-eps&&v<=Math.max(p[i],q[i])+eps);
 return (abC*abD<0&&cdA*cdB<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);
}
function simple(r){
 if(r.length<3||r.length>3500||r.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))||
  new Set(r.map(p=>p.join(','))).size!==r.length||Math.abs(area(r))<.01)return false;
 for(let i=0;i<r.length;i++){
  const a=r[(i+r.length-1)%r.length],b=r[i],c=r[(i+1)%r.length];
  if(Math.abs(cross(a,b,c))<1e-8&&(a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1])>0)return false;
  for(let j=i+1;j<r.length;j++){
   if(j===i+1||(i===0&&j===r.length-1))continue;
   if(intersects(b,c,r[j],r[(j+1)%r.length]))return false;
  }
 }
 return true;
}
function ringsIntersect(a,b){
 for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)
  if(intersects(a[i],a[(i+1)%a.length],b[j],b[(j+1)%b.length]))return true;
 return false;
}
function inside(p,r){
 let hit=false;
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const a=r[i],b=r[j];
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;
 }
 return hit;
}
function assemble(members,ways){
 const pending=members.map(m=>({id:String(m.id),refs:ways.get(String(m.id))}));
 if(pending.some(p=>!Array.isArray(p.refs)||p.refs.length<2))return null;
 const closed=[],open=[];
 for(const p of pending){
  const refs=p.refs.map(String);
  if(refs[0]===refs.at(-1))closed.push(refs.slice(0,-1));
  else open.push({id:p.id,refs});
 }
 const degree=new Map();
 for(const p of open)for(const id of [p.refs[0],p.refs.at(-1)])degree.set(id,(degree.get(id)||0)+1);
 if([...degree.values()].some(n=>n!==2))return null;
 while(open.length){
  const chain=open.shift().refs.slice();
  while(chain[0]!==chain.at(-1)){
   const tail=chain.at(-1),matches=open.filter(p=>p.refs[0]===tail||p.refs.at(-1)===tail);
   if(matches.length!==1)return null;
   const part=matches[0];open.splice(open.indexOf(part),1);
   const v=part.refs[0]===tail?part.refs:part.refs.slice().reverse();
   chain.push(...v.slice(1));if(chain.length>3501)return null;
  }
  closed.push(chain.slice(0,-1));
 }
 if(closed.some(r=>r.length<3||new Set(r).size!==r.length))return null;
 return closed;
}
function triangulate(outer,holes){
 if(!simple(outer)||holes.some(h=>!simple(h)||!inside(h[0],outer)||ringsIntersect(h,outer)))return null;
 for(let i=0;i<holes.length;i++)for(let j=i+1;j<holes.length;j++)
  if(ringsIntersect(holes[i],holes[j])||inside(holes[i][0],holes[j])||inside(holes[j][0],holes[i]))return null;
 const ring=[...outer,...holes.flat()],faces=THREE.ShapeUtils.triangulateShape(outer.map(p=>new THREE.Vector2(...p)),holes.map(h=>h.map(p=>new THREE.Vector2(...p))));
 const expected=Math.abs(area(outer))-holes.reduce((n,h)=>n+Math.abs(area(h)),0);
 const total=faces.reduce((n,[a,b,c])=>n+Math.abs(cross(ring[a],ring[b],ring[c]))/2,0);
 if(!faces.length||expected<=0||Math.abs(total-expected)>Math.max(.0001,expected*1e-9))return null;
 for(const f of faces){
  const tri=f.map(i=>ring[i]),p=[tri.reduce((n,v)=>n+v[0],0)/3,tri.reduce((n,v)=>n+v[1],0)/3];
  if(!inside(p,outer)||holes.some(h=>inside(p,h)))return null;
 }
 return faces.map(([a,b,c])=>cross(ring[a],ring[b],ring[c])<0?[a,b,c]:[a,c,b]);
}
function buildRelation(rel,ways,points){
 const members=rel.members||[];
 if(!members.length||members.some(m=>m.type!=='way'||!['outer','inner'].includes(m.role))||new Set(members.map(m=>String(m.id))).size!==members.length)return null;
 const outer=assemble(members.filter(m=>m.role==='outer'),ways),inner=assemble(members.filter(m=>m.role==='inner'),ways);
 if(!outer||!inner||!outer.length)return null;
 function projected(refs){
  const nodes=refs.map(id=>points.get(id));if(nodes.some(p=>!p))return null;
  const ring=nodes.map(p=>project(...p,profile.origin));return simple(ring)?{refs,nodes,ring}:null;
 }
 const outs=outer.map(projected),ins=inner.map(projected);if([...outs,...ins].some(p=>!p))return null;
 for(let i=0;i<outs.length;i++)for(let j=i+1;j<outs.length;j++)
  if(ringsIntersect(outs[i].ring,outs[j].ring)||inside(outs[i].ring[0],outs[j].ring)||inside(outs[j].ring[0],outs[i].ring))return null;
 const assignments=outs.map(()=>[]);
 for(const h of ins){
  const candidates=outs.map((o,i)=>inside(h.ring[0],o.ring)&&!ringsIntersect(h.ring,o.ring)?i:-1).filter(i=>i>=0);
  if(candidates.length!==1)return null;
  assignments[candidates[0]].push(h);
 }
 const polys=[];
 for(let i=0;i<outs.length;i++){
  const rings=[outs[i],...assignments[i]],faces=triangulate(rings[0].ring,rings.slice(1).map(r=>r.ring));
  if(!faces)return null;
  polys.push({rings,faces});
 }
 return {id:String(rel.id),members:members.map(m=>({id:String(m.id),role:m.role})),polys};
}
function tileKeys(ring){
 const x=ring.map(p=>p[0]),z=ring.map(p=>p[1]),out=[];
 const [minX,minZ]=project(profile.bbox.minLat,profile.bbox.minLon,profile.origin),[maxX,maxZ]=project(profile.bbox.maxLat,profile.bbox.maxLon,profile.origin);
 for(let i=Math.max(Math.floor(minX/512),Math.floor(Math.min(...x)/512));i<=Math.min(Math.floor(maxX/512),Math.floor(Math.max(...x)/512));i++)
  for(let j=Math.max(Math.floor(minZ/512),Math.floor(Math.min(...z)/512));j<=Math.min(Math.floor(maxZ/512),Math.floor(Math.max(...z)/512));j++)out.push(i+':'+j);
 return out;
}
async function scan(source,expected,visit){
 const hash=crypto.createHash('sha256'),input=fs.createReadStream(source);input.on('data',b=>hash.update(b));
 await new Promise((resolve,reject)=>{input.on('error',reject);input.pipe(new Parser()).on('error',reject).on('data',batch=>{for(const n of batch)visit(n);}).on('end',resolve);});
 if(hash.digest('hex')!==expected)throw Error('PBF SHA mismatch');
}
async function run(source){
 if(!source||!fs.existsSync(source))throw Error('Usage: node scripts/import_plovdiv_maritsa.cjs pinned-bulgaria.osm.pbf');
 const road=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname,'../data/osm/plovdiv/road_network.json.gz'))));
 if(road.city!==profile.city||road.source.license!=='ODbL-1.0'||road.origin.lat!==profile.origin.lat||road.origin.lon!==profile.origin.lon)throw Error('Invalid map provenance');
 const rels=new Map(),ways=new Map(),points=new Map(),wayIds=new Set(),nodeIds=new Set(),sha=road.source.sourceSha256;
 await scan(source,sha,n=>{if(n.type==='relation'&&TARGETS.includes(String(n.id))&&n.tags?.type==='multipolygon'&&n.tags?.natural==='water'&&n.tags?.water==='river'&&/Марица|Maritsa|Maritza/i.test(n.tags.description||n.tags.name||'')){rels.set(String(n.id),n);for(const m of n.members||[])if(m.type==='way')wayIds.add(String(m.id));}});
 await scan(source,sha,n=>{if(n.type==='way'&&wayIds.has(String(n.id))){ways.set(String(n.id),n.refs);for(const id of n.refs)nodeIds.add(String(id));}});
 await scan(source,sha,n=>{if(n.type==='node'&&nodeIds.has(String(n.id))&&Number.isFinite(n.lat)&&Number.isFinite(n.lon))points.set(String(n.id),[n.lat,n.lon]);});
 const areas={},tiles={},stats={relations:0,outerRings:0,holes:0,omitted:[]};
 for(const id of TARGETS){
  const rel=rels.get(id),value=rel&&buildRelation(rel,ways,points);
  if(!value){stats.omitted.push(id);continue;}
  areas[id]=value;stats.relations++;stats.outerRings+=value.polys.length;
  for(let i=0;i<value.polys.length;i++){
   const poly=value.polys[i];stats.holes+=poly.rings.length-1;
   for(const key of tileKeys(poly.rings[0].ring))(tiles[key]??=[]).push([id,i]);
  }
 }
 if(!stats.relations)throw Error('No complete validated Maritsa multipolygon');
 const value={schema:1,city:profile.city,source:road.source.url,sourceSha256:sha,license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',tileSize:512,stats,areas,tiles};
 const output=path.join(__dirname,'../public/plovdiv_maritsa_data.js');
 fs.writeFileSync(output,'// Generated by scripts/import_plovdiv_maritsa.cjs; © OpenStreetMap contributors, ODbL 1.0.\nexport const PLOVDIV_MARITSA='+JSON.stringify(value)+';\n');
 console.log(JSON.stringify({stats,tiles:Object.keys(tiles).length,ways:ways.size,nodes:points.size,bytes:fs.statSync(output).size,sourceSha256:sha}));
}
module.exports={assemble,triangulate,buildRelation,tileKeys,area,inside};
if(require.main===module)run(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
