'use strict';
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto');
const TERRAIN=require('./terrain');
const FILE=path.join(__dirname,'..','..','data','surveys','sofia_lanes.json');
const HASH=x=>crypto.createHash('sha256').update(x).digest('hex');
const keys=(via,from,to,fromLane,toLane)=>
  [String(via),String(from),String(to),fromLane,toLane].join('|');
function validate(input,graph,{evidenceBytes}={}){
  const terrain=TERRAIN.currentTerrain(),base=terrain?TERRAIN.sampleMeters(terrain,0,0):null;
  if(input?.kind!=='independent_lane_survey_v1'||input?.horizontalCrs!=='LOCAL_SOFIA_METERS'||
    input.elevationRepresentation!=='EGM2008_ABSOLUTE'||
    !Number.isFinite(base)||!Number.isFinite(input.baseElevationMeters)||
    Math.abs(base-input.baseElevationMeters)>.025||
    input.origin?.lat!==graph.origin.lat||input.origin?.lon!==graph.origin.lon||
    input.verticalCrs!=='EPSG:3855 (EGM2008)'||
    !input.source?.license||!input.source?.url||!input.source?.provider||
    !Number.isFinite(input.source.horizontalAccuracyMeters)||
    input.source.horizontalAccuracyMeters<=0||input.source.horizontalAccuracyMeters>.5||
    !Buffer.isBuffer(evidenceBytes)||evidenceBytes.length<32||
    HASH(evidenceBytes)!==input.source.evidenceSha256)
    throw Error('Lane survey missing verified provenance, original evidence or matching geographic CRS');
  if(!Array.isArray(input.lanes)||!Array.isArray(input.connections)||
    !input.lanes.length)throw Error('Missing independently measured lanes');
  const used=new Set(graph.edges.map(e=>e.wayId)),checkLine=(points,minimum)=>{
    if(!Array.isArray(points)||points.length<minimum||
      !points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))
      throw Error('Lane geometry has invalid vertices');
    if(points.slice(1).some((p,i)=>Math.hypot(p[0]-points[i][0],p[2]-points[i][2])<.001))
      throw Error('Lane polyline has duplicate vertices');
  };
  const dedup=new Set();
  for(const lane of input.lanes){
    const way=String(lane.osmWayId);
    if(!used.has(way)||!['forward','reverse'].includes(lane.direction)||
      !Number.isInteger(lane.laneIndex)||lane.laneIndex<0||lane.laneIndex>11)
      throw Error('Lane survey refers to unknown OSM way or invalid lane');
    const key=way+':'+lane.direction+':'+lane.laneIndex;
    if(dedup.has(key))throw Error('Duplicate surveyed lane '+key);
    dedup.add(key);checkLine(lane.centerline,2);
    const candidates=graph.edges.filter(e=>e.wayId===way&&
      e.osmId.endsWith(lane.direction));
    if(!candidates.length)throw Error('No matching directed lane geometry');
    for(const point of lane.centerline){
      let nearest=Infinity;
      for(const edge of candidates){
        const a=graph.nodes[edge.a],b=graph.nodes[edge.b];
        const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz||1;
        const t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[2]-a[1])*dz)/d));
        const dd=Math.hypot(point[0]-a[0]-dx*t,point[2]-a[1]-dz*t);
        nearest=Math.min(nearest,dd);
      }
      const maxOffset=Math.max(...candidates.map(e=>e.width/2))+input.source.horizontalAccuracyMeters;
      if(nearest>maxOffset)throw Error('Surveyed lane too far from real OSM way '+key);
    }
  }
  for(const connection of input.connections){
    if(!graph.nodes[connection.via]||!used.has(String(connection.from))||
      !used.has(String(connection.to))||!Number.isInteger(connection.fromLane)||
      !Number.isInteger(connection.toLane))
      throw Error('Invalid surveyed lane connection');
    const fromAvailable=graph.edges.some(e=>e.wayId===String(connection.from)&&e.b===connection.via),
      toAvailable=graph.edges.some(e=>e.wayId===String(connection.to)&&e.a===connection.via);
    if(!fromAvailable||!toAvailable)throw Error('Survey connection has no OSM shared node');
    checkLine(connection.centerline,2);
    if(!dedup.has(String(connection.from)+':'+(connection.fromDirection||'forward')+':'+connection.fromLane)||
      !dedup.has(String(connection.to)+':'+(connection.toDirection||'forward')+':'+connection.toLane))
      throw Error('Survey connection references an unmeasured lane');
  }
  const relative=l=>({...l,centerline:l.centerline.map(p=>[p[0],p[1]-base,p[2]])});
  return {schemaVersion:2,kind:'verified_lane_geometry',verified:true,
    origin:input.origin,horizontalCrs:input.horizontalCrs,
    verticalCrs:input.verticalCrs,baseElevationMeters:base,source:input.source,
    lanes:input.lanes.map(relative),connections:input.connections.map(relative),
    audit:{checked:true,measuredLaneCount:input.lanes.length,
      measuredConnections:input.connections.length,
      roadWaysWithMeasuredLanes:new Set(input.lanes.map(l=>l.osmWayId)).size,
      totalRoadWays:used.size,
      notSurveyed:used.size-new Set(input.lanes.map(l=>l.osmWayId)).size,
      note:'Survey geometry verified against OSM links + evidence checksum; source authenticity still requires independent audit.'}};
}
function load(file=FILE){
  if(!fs.existsSync(file))return null;
  const g=JSON.parse(fs.readFileSync(file,'utf8'));
  if(g.schemaVersion!==2||g.kind!=='verified_lane_geometry'||g.verified!==true||
    g.audit?.checked!==true||!g.source?.evidenceSha256)
    throw Error('Unverified lane geometry manifest');
  return g;
}
let CACHED=null;
function current(){
  if(CACHED===null)CACHED=load()||false;
  return CACHED||null;
}
function link(via,from,to,fromLane,toLane,dataset=current()){
  return dataset?.connections?.find(c=>keys(c.via,c.from,c.to,c.fromLane,c.toLane)===
    keys(via,from,to,fromLane,toLane))||null;
}
function linksAt(via,from,to,dataset=current()){
  return dataset?.connections?.filter(c=>String(c.via)===String(via)&&
    String(c.from)===String(from)&&String(c.to)===String(to))||[];
}
function clip(a,b,x0,z0,x1,z1){
  const dx=b[0]-a[0],dz=b[2]-a[2];let low=0,high=1;
  for(const [p,q] of [[-dx,a[0]-x0],[dx,x1-a[0]],[-dz,a[2]-z0],[dz,z1-a[2]]]){
    if(Math.abs(p)<1e-12){if(q<0)return null;continue;}
    const t=q/p;if(p<0)low=Math.max(low,t);else high=Math.min(high,t);
    if(low>high)return null;
  }
  const at=t=>a.map((v,i)=>v+(b[i]-v)*t);
  return [at(low),at(high)];
}
const cellIndexes=new WeakMap();
function buildCellIndex(dataset,size){
  const buckets=new Map();
  for(const lane of dataset.lanes){
    for(let i=1;i<lane.centerline.length;i++){
      const a=lane.centerline[i-1],b=lane.centerline[i],
        x0=Math.floor(Math.min(a[0],b[0])/size),
        x1=Math.floor(Math.max(a[0],b[0])/size),
        z0=Math.floor(Math.min(a[2],b[2])/size),
        z1=Math.floor(Math.max(a[2],b[2])/size);
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        const segment=clip(a,b,x*size,z*size,(x+1)*size,(z+1)*size);
        if(!segment)continue;
        const cell=x+':'+z;
        if(!buckets.has(cell))buckets.set(cell,new Map());
        const keys=buckets.get(cell),id=lane.osmWayId+':'+lane.direction+':'+lane.laneIndex;
        if(!keys.has(id))keys.set(id,{osmWayId:lane.osmWayId,laneIndex:lane.laneIndex,
          source:'licensed-survey',segments:[]});
        keys.get(id).segments.push(segment);
      }
    }
  }
  return buckets;
}
function cellGeometry(cell,size=512,dataset=current()){
  if(!dataset)return [];
  let cache=cellIndexes.get(dataset);
  if(!cache||cache.size!==size){
    cache={size,buckets:buildCellIndex(dataset,size)};
    cellIndexes.set(dataset,cache);
  }
  return [...(cache.buckets.get(cell)?.values()||[])];
}
module.exports={validate,load,current,link,linksAt,cellGeometry};
