'use strict';
const fs=require('node:fs'),path=require('node:path');
const SHARDS=require('./shard_loader');
const {key,indexes}=require('./road_network');
const SURFACE=require('./plovdiv_surface');
// No measured Plovdiv lane surveys have been licensed/imported.
const LANES={cellGeometry:()=>[]};
const STREETSCAPE=require('./plovdiv_streetscape');
const CITY_FEATURES=require('./urban_features');
const FILE=path.join(__dirname,'..','..','data','osm','plovdiv','road_network.json.gz');
let instance=null;
function loadWorld(file=FILE){
  if(!fs.existsSync(file))return null;
  // Deterministically audited during import and again in CI. Runtime loads
  // integrity-checked independent chunks to avoid a 512MiB cold-start spike.
  const reportFile=path.join(path.dirname(file),'qa_report.json');
  if(!fs.existsSync(reportFile))throw Error('Missing OSM signed-off QA sidecar');
  const audit=JSON.parse(fs.readFileSync(reportFile,'utf8'));
  if(!/^[a-f0-9]{64}$/i.test(audit.graphSha256||'')||
    audit.invalidEdges!==0||audit.tileMismatches!==0||
    audit.allDistrictRoutesReachable!==true||audit.districtRoutes?.length!==12)
    throw Error('OSM verified QA provenance mismatch');
  const graph=SHARDS.loadShards(file,audit);
  if(graph.schemaVersion!==1||graph.city!=='Plovdiv'||graph.source?.license!=='ODbL-1.0'||
    Object.keys(graph.nodes).length!==audit.nodeCount||
    graph.edges.length!==audit.edgeCount||Object.keys(graph.tiles).length!==audit.tileCount||
    graph.restrictions.length!==audit.restrictionCount||
    graph.connectivity?.length!==audit.connectivityRelations)
    throw Error('OSM graph and QA sidecar topology counts mismatch');
  const idx=indexes(graph);
  const world={graph,idx,audit,cache:new Map(),spawnEdges:[]};
  const anchor=audit.districtAnchors.Center.nodeId;
  const near=graph.nodes[anchor],nearEdges=[];
  for(const e of graph.edges){
    // Center must obey the same grade-level eligibility as the other
    // audited districts. Do not start on an unsurveyed deck or tunnel.
    if(e.bridge||e.tunnel||e.layer!==0||/motorway|trunk/.test(e.highway))continue;
    const a=graph.nodes[e.a],b=graph.nodes[e.b];
    if(!a||!b||Math.hypot(b[0]-a[0],b[1]-a[1])<11)continue;
    const distance=((a[0]+b[0])/2-near[0])**2+((a[1]+b[1])/2-near[1])**2;
    if(distance<250**2)nearEdges.push({e,distance});
  }
  nearEdges.sort((a,b)=>a.distance-b.distance||a.e.id-b.e.id);
  world.spawnPoints=[];
  for(const item of nearEdges){
    const e=item.e,a=graph.nodes[e.a],b=graph.nodes[e.b],t=.5;
    const point={x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t,
      yaw:Math.atan2(b[0]-a[0],b[1]-a[1])};
    if(!Number.isFinite(SURFACE.sampleGround(point.x,point.z)))continue;
    if(world.spawnPoints.every(p=>Math.hypot(p.x-point.x,p.z-point.z)>=11)){
      world.spawnPoints.push(point);
      world.spawnEdges.push(e.id);
    }
    if(world.spawnPoints.length===10)break;
  }
  if(world.spawnPoints.length<10)throw Error('Insufficient separated OSM spawn lanes');
  return world;
}
function currentWorld(){if(instance===null)instance=loadWorld()||false;return instance||null;}
function resetWorldForTest(world){instance=world;}
function meta(world=currentWorld()){
  if(!world)return null;
  const g=world.graph;
  return {city:g.city,origin:g.origin,tileSize:g.tileSize,source:g.source,
    tiles:Object.keys(g.tiles).length,roads:g.edges.length,
    verticalStatus:g.verticalStatus,signalStatus:g.signalStatus,
    cityFeatures:world.audit?.graphSha256&&g.source?.sourceSha256?
      CITY_FEATURES.stats(g.city,{roadSourceSha:g.source.sourceSha256,
       roadGraphSha:world.audit.graphSha256}):null};
}
function tileId(x,z,world=currentWorld()){return key(x,z,world?.graph.tileSize||512);}
function tileAround(x,z,radius=1,world=currentWorld()){
  if(!world)return [];
  const s=world.graph.tileSize,cx=Math.floor(x/s),cz=Math.floor(z/s),out=[];
  for(let dx=-radius;dx<=radius;dx++)for(let dz=-radius;dz<=radius;dz++){
    const id=(cx+dx)+':'+(cz+dz);
    if(world.graph.tiles[id]?.length)out.push(id);
  }
  return out.sort();
}
function clipToCell(a,b,cell,size){
  const [ix,iz]=cell.split(':').map(Number),minX=ix*size,maxX=(ix+1)*size,
    minZ=iz*size,maxZ=(iz+1)*size,dx=b[0]-a[0],dz=b[1]-a[1];
  let lo=0,hi=1;
  for(const [p,q] of [[-dx,a[0]-minX],[dx,maxX-a[0]],
    [-dz,a[1]-minZ],[dz,maxZ-a[1]]]){
    if(Math.abs(p)<1e-12){if(q<0)return null;continue;}
    const r=q/p;
    if(p<0)lo=Math.max(lo,r);else hi=Math.min(hi,r);
    if(lo>hi)return null;
  }
  return [a[0]+lo*dx,a[1]+lo*dz,a[0]+hi*dx,a[1]+hi*dz];
}
function tilePayload(id,world=currentWorld()){
  if(!world)return null;
  if(world.cache.has(id))return world.cache.get(id);
  const g=world.graph,ids=g.tiles[id];
  if(!ids)return null;
  const seen=new Set(),edges=[];
  for(const edgeId of ids){
    const edge=g.edges[edgeId],osmSegment=edge.osmId.slice(0,edge.osmId.lastIndexOf(':'));
    if(seen.has(osmSegment))continue;
    seen.add(osmSegment);
    const a=g.nodes[edge.a],b=g.nodes[edge.b];
    if(!a||!b)throw Error('Missing OSM segment endpoint');
    const clipped=clipToCell(a,b,id,g.tileSize);
    if(!clipped)throw Error('Tile membership geometry mismatch '+id);
    edges.push([...clipped,edge.width,edge.layer,
      edge.bridge?1:edge.tunnel?2:0,edge.osmId]);
  }
  const streetscape=g.source?.sourceSha256&&world.audit?.graphSha256
    ? STREETSCAPE.tile(id,{roadSourceSha:g.source.sourceSha256,
        roadGraphSha:world.audit.graphSha256}):null;
  const packet={type:'osm_tile',city:g.city,cell:id,edges,realOsm:true,
    streetscape:streetscape||{buildings:[],trees:[],lamps:[],footways:[]},
    urbanFeatures:world.audit?.graphSha256&&g.source?.sourceSha256?
      CITY_FEATURES.tile(g.city,id,{roadSourceSha:g.source.sourceSha256,
       roadGraphSha:world.audit.graphSha256}):null,
    terrain:SURFACE.tileHeights(id,16,g.tileSize),
    surveyedDecks:SURFACE.deckTrianglesForCell(id,g.tileSize),
    surveyedUndersides:SURFACE.undersideTrianglesForCell(id,g.tileSize),
    surveyedLanes:LANES.cellGeometry(id,g.tileSize),
    origin:g.origin,verticalStatus:g.verticalStatus};
  world.cache.set(id,packet);
  // Bounded server memory for 10 concurrent cars with detailed building cells.
  if(world.cache.size>64)world.cache.delete(world.cache.keys().next().value);
  return packet;
}
const nearestCache=new WeakMap();
function candidateSegments(world,x,z){
  const g=world.graph,s=g.tileSize,cx=Math.floor(x/s),cz=Math.floor(z/s),
    id=cx+':'+cz;
  let cache=nearestCache.get(world);
  if(!cache){cache=new Map();nearestCache.set(world,cache);}
  if(cache.has(id))return cache.get(id);
  const seen=new Set(),segments=[];
  for(let radius=1;radius<=8;radius++){
    for(let ix=cx-radius;ix<=cx+radius;ix++)
      for(let iz=cz-radius;iz<=cz+radius;iz++){
        if(radius>1&&Math.max(Math.abs(ix-cx),Math.abs(iz-cz))!==radius)continue;
        for(const edgeId of g.tiles[ix+':'+iz]||[]){
          const edge=g.edges[edgeId];
          const physical=edge.osmId.slice(0,edge.osmId.lastIndexOf(':'));
          if(seen.has(physical))continue;
          seen.add(physical);
          const a=g.nodes[edge.a],b=g.nodes[edge.b],
            dx=b[0]-a[0],dz=b[1]-a[1],sq=dx*dx+dz*dz;
          if(sq>0)segments.push([a[0],a[1],dx,dz,1/sq,edge]);
        }
      }
    if(segments.length)break;
  }
  cache.set(id,segments);
  if(cache.size>1200)cache.delete(cache.keys().next().value);
  return segments;
}
function nearestRoadPoint(x,z,world=currentWorld()){
  if(!world)return {distance:Infinity,width:6,x,z,kind:'osm-unavailable'};
  let bestSq=Infinity,bx=x,bz=z,selected=null;
  for(const [ax,az,dx,dz,inverse,edge] of candidateSegments(world,x,z)){
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)*inverse));
    const px=ax+dx*t,pz=az+dz*t,xx=x-px,zz=z-pz,distanceSq=xx*xx+zz*zz;
    if(distanceSq<bestSq){bestSq=distanceSq;bx=px;bz=pz;selected=edge;}
  }
  return {distance:Math.sqrt(bestSq),x:bx,z:bz,
    width:selected?.width||6,kind:'osm',osmId:selected?.osmId,
    bridge:!!selected?.bridge,layer:selected?.layer||0,
    ...(selected?.surface?{surface:selected.surface}:{}),
    ...(selected?.smoothness?{smoothness:selected.smoothness}:{})};
}
function spawnPosition(slot,world=currentWorld(),district='Center'){
  if(!world?.spawnPoints?.length)throw Error('No verified Plovdiv road spawns');
  return require('./district_spawns').spawn(world,slot,district);
}
function sendInterest(ws,x,z,sendFn,world=currentWorld(),radius=1){
  if(!world||!ws)return;
  if(!ws.osmManifestSent){sendFn(ws,{type:'osm_manifest',...meta(world)});
    ws.osmManifestSent=true;}
  const active=new Set(tileAround(x,z,radius,world));
  const previous=ws.osmSeen||new Set();
  const removed=[...previous].filter(t=>!active.has(t));
  if(removed.length)sendFn(ws,{type:'osm_interest',removed,centerCell:tileId(x,z,world)});
  for(const id of active)if(!previous.has(id))sendFn(ws,tilePayload(id,world));
  ws.osmSeen=active;
}
module.exports={loadWorld,currentWorld,resetWorldForTest,meta,tileId,tileAround,
  tilePayload,nearestRoadPoint,spawnPosition,sendInterest};
