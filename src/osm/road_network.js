'use strict';
// OSM IDs are the only topology. Tile boundaries never create road links.
const RE=require('./restriction_engine');
const LANES=require('./lane_graph');
const CONNECT=require('./connectivity');
const {cityProfile}=require('./city_profiles');
const {normalizedTag,SURFACE,SMOOTHNESS}=require('../drive2/road_grip');
const R=6378137,DEG=Math.PI/180,TILE=512;
const ORIGIN=cityProfile('sofia').origin,DISTRICTS=cityProfile('sofia').districts;
function project(lat,lon,o=ORIGIN){return [
  +((lon-o.lon)*DEG*R*Math.cos(o.lat*DEG)).toFixed(3),
  +((lat-o.lat)*DEG*R).toFixed(3)];}
function key(x,z,s=TILE){return Math.floor(x/s)+':'+Math.floor(z/s);}
function tileKeysForSegment(a,b,size=TILE){
  const ts=[0,1],dx=b[0]-a[0],dz=b[1]-a[1];
  for(const [initial,step] of [[a[0],dx],[a[1],dz]]){
    if(Math.abs(step)<1e-12)continue;
    for(let n=Math.floor(Math.min(initial,initial+step)/size)+1;n<=Math.floor(Math.max(initial,initial+step)/size);n++){
      const t=(n*size-initial)/step;if(t>0&&t<1)ts.push(t);
    }
  }
  ts.sort((a,b)=>a-b);
  const out=new Set([key(a[0],a[1],size),key(b[0],b[1],size)]);
  for(let i=1;i<ts.length;i++){
    const t=(ts[i]+ts[i-1])/2;
    out.add(key(a[0]+t*dx,a[1]+t*dz,size));
  }
  return [...out].sort();
}
function roadWidth(h){return /motorway|trunk/.test(h)?13:/primary|secondary/.test(h)?9:
  /tertiary|unclassified/.test(h)?7:5.8;}
function buildGraph({nodes,ways,relations=[],connectivityRelations=[],bbox,source,
  city='Sofia',origin=ORIGIN}){
  const graph={schemaVersion:1,city,origin,tileSize:TILE,bbox,source,
    nodes:{},edges:[],tiles:{},restrictions:[],unsupportedRestrictions:[],
    connectivity:[],unsupportedConnectivity:[],
    verticalStatus:'NO_SURVEYED_ELEVATION_IMPORTED',
    signalStatus:'ARTIFICIAL_ARCADE_PHASES_NOT_REAL_SIGNAL_SCHEDULES'};
  for(const w of ways){
    const wayId=String(w.id),tags=w.tags||{},
      oneway=tags.oneway==='-1'?-1:(['yes','1'].includes(tags.oneway)||tags.junction==='roundabout'||tags.highway==='motorway'?1:0);
    for(let i=1;i<w.refs.length;i++){
      const a=String(w.refs[i-1]),b=String(w.refs[i]),na=nodes.get(a),nb=nodes.get(b);
      if(!na||!nb||a===b)continue;
      if(!graph.nodes[a])graph.nodes[a]=[...project(...na,origin),...na];
      if(!graph.nodes[b])graph.nodes[b]=[...project(...nb,origin),...nb];
      const p=graph.nodes[a],q=graph.nodes[b];
      if(Math.hypot(p[0]-q[0],p[1]-q[1])<.05)continue;
      const cover=tileKeysForSegment(p,q);
      const add=(start,end,d)=>{
        const id=graph.edges.length;
        graph.edges.push({id,osmId:wayId+':'+(i-1)+':'+d,a:start,b:end,wayId,
          highway:tags.highway,bridge:tags.bridge==='yes'||tags.bridge==='viaduct',
          tunnel:tags.tunnel==='yes',layer:parseInt(tags.layer||'0',10)||0,
          width:roadWidth(tags.highway),lanes:Math.max(1,Math.min(12,parseInt(tags.lanes||'1',10)||1)),
          laneInfo:LANES.directionalLane(tags,d==='forward'?'forward':'backward'),
          ...(normalizedTag(tags.surface,SURFACE)?{surface:normalizedTag(tags.surface,SURFACE)}:{}),
          ...(normalizedTag(tags.smoothness,SMOOTHNESS)?{smoothness:normalizedTag(tags.smoothness,SMOOTHNESS)}:{})});
        for(const cell of cover)(graph.tiles[cell]||=[]).push(id);
      };
      if(oneway>=0)add(a,b,'forward');
      if(oneway<=0)add(b,a,'reverse');
    }
  }
  const waysUsed=new Set(graph.edges.map(e=>e.wayId));
  for(const r of relations){
    const viaWays=Array.isArray(r.viaWays)?r.viaWays:(r.viaWay?[r.viaWay]:[]);
    if(!waysUsed.has(r.from)||!waysUsed.has(r.to))continue;
    if(viaWays.length&&!viaWays.every(w=>waysUsed.has(w))){
      graph.unsupportedRestrictions.push(r.id);continue;
    }
    if(!viaWays.length&&(!r.via||!graph.nodes[r.via]))continue;
    if(/(^|;)motorcar(;|$)|(^|;)motor_vehicle(;|$)/.test(r.except||''))continue;
    const conditional=r.conditional||'';
    const conditionalValue=conditional.match(/^\s*(no_[a-z_]+|only_[a-z_]+)\s*@/);
    const kind=r.motorcarRestriction||r.restriction||(conditionalValue?.[1]||'');
    if(!/^(no_|only_)[a-z_]+$/.test(kind)){
      graph.unsupportedRestrictions.push(r.id);continue;
    }
    graph.restrictions.push({id:r.id,via:r.via||null,viaWays,
      from:r.from,to:r.to,restriction:kind,conditional,
      unconditional:!!(r.motorcarRestriction||r.restriction)});
  }
  for(const rel of connectivityRelations){
    if(!graph.nodes[rel.via]||!waysUsed.has(rel.from)||!waysUsed.has(rel.to))continue;
    if(!CONNECT.parse(rel.spec)){
      graph.unsupportedConnectivity.push(rel.id);continue;
    }
    graph.connectivity.push({id:rel.id,via:rel.via,from:rel.from,to:rel.to,spec:rel.spec});
  }
  return graph;
}
function indexes(g){
  const out=new Map(),into=new Map(),rules=new Map();
  for(const e of g.edges){
    if(!out.has(e.a))out.set(e.a,[]);
    if(!into.has(e.b))into.set(e.b,[]);
    out.get(e.a).push(e.id);into.get(e.b).push(e.id);
  }
  for(const r of g.restrictions){
    const k=r.via+'|'+r.from;if(!rules.has(k))rules.set(k,[]);
    rules.get(k).push(r);
  }
  return {out,into,rules,restrictions:RE.buildRestrictionIndex(g),
    connectivity:CONNECT.index(g)};
}
function allowedTurn(g,idx,previous,next,active=[],at=new Date()){
  return RE.transition(g,idx,previous,next,active,at).allowed;
}
function findRoute(g,idx,start,target,maxStates=500000){
  return RE.route(g,idx,start,target,{maxStates});
}
function nearestAnchor(g,lat,lon,idx,allowedNodes=null){
  const [x,z]=project(lat,lon,g.origin);let best=null,d=Infinity;
  for(const [id,p] of Object.entries(g.nodes)){
    if(allowedNodes&&!allowedNodes.has(id))continue;
    if(!(idx.out.get(id)||[]).length||!(idx.into.get(id)||[]).length)continue;
    const delta=(p[0]-x)**2+(p[1]-z)**2;
    if(delta<d){best=id;d=delta;}
  }
  return {nodeId:best,distanceMeters:Math.sqrt(d)};
}
function auditGraph(g,{districts=null,preferLargestScc=false}={}){
  const actualDistricts=districts||Object.values(require('./city_profiles').PROFILES)
    .find(p=>p.city===g.city)?.districts||DISTRICTS;
  const idx=indexes(g);let invalidEdges=0,tileMismatches=0,borderShared=0;
  for(const e of g.edges){
    const a=g.nodes[e.a],b=g.nodes[e.b];
    if(!a||!b||e.osmId.split(':')[0]!==e.wayId){invalidEdges++;continue;}
    const keys=tileKeysForSegment(a,b,g.tileSize);
    if(keys.length>1)borderShared++;
    for(const k of keys)if(!g.tiles[k]?.includes(e.id))tileMismatches++;
  }
  for(const [k,ids] of Object.entries(g.tiles))
    for(const id of ids){
      const e=g.edges[id];
      if(!e||!tileKeysForSegment(g.nodes[e.a],g.nodes[e.b],g.tileSize).includes(k))tileMismatches++;
    }
  // Iterative Kosaraju: every node participates, no recursion depth limit.
  const seen=new Set(),order=[];
  for(const n of Object.keys(g.nodes)){
    if(seen.has(n))continue;
    seen.add(n);const stack=[[n,0]];
    while(stack.length){
      const s=stack.at(-1),list=idx.out.get(s[0])||[];
      if(s[1]>=list.length){order.push(s[0]);stack.pop();continue;}
      const next=g.edges[list[s[1]++]].b;
      if(!seen.has(next)){seen.add(next);stack.push([next,0]);}
    }
  }
  const components=[],seenReverse=new Set();
  let largestNodes=null,largestSize=0;
  for(let i=order.length-1;i>=0;i--){
    const n=order[i];if(seenReverse.has(n))continue;
    const stack=[n];seenReverse.add(n);let size=0;
    const members=preferLargestScc?[]:null;
    while(stack.length){
      const cur=stack.pop();size++;
      if(members)members.push(cur);
      for(const id of idx.into.get(cur)||[]){
        const v=g.edges[id].a;
        if(!seenReverse.has(v)){seenReverse.add(v);stack.push(v);}
      }
    }
    components.push(size);
    if(members&&size>largestSize){largestSize=size;largestNodes=new Set(members);}
  }
  components.sort((a,b)=>b-a);
  const anchors=Object.fromEntries(Object.entries(actualDistricts).map(([district,[lat,lon]])=>
    [district,nearestAnchor(g,lat,lon,idx,largestNodes)])),routes=[];
  for(const [from,a] of Object.entries(anchors))
    for(const [to,b] of Object.entries(anchors)){
      if(from===to)continue;
      const route=a.nodeId&&b.nodeId?findRoute(g,idx,a.nodeId,b.nodeId):null;
      routes.push({from,to,reachable:route!==null,edges:route?.length??null});
    }
  let orphanConnectivity=0;
  for(const r of g.connectivity||[]){
    const hasArrival=(idx.into.get(r.via)||[]).some(id=>g.edges[id].wayId===r.from),
      hasExit=(idx.out.get(r.via)||[]).some(id=>g.edges[id].wayId===r.to);
    if(!hasArrival||!hasExit)orphanConnectivity++;
  }
  return {nodeCount:Object.keys(g.nodes).length,edgeCount:g.edges.length,
    tileCount:Object.keys(g.tiles).length,restrictionCount:g.restrictions.length,
    connectivityRelations:g.connectivity?.length||0,
    unsupportedConnectivity:g.unsupportedConnectivity?.length||0,
    orphanConnectivity,
    edgesWithExplicitTurnLanes:g.edges.filter(e=>e.laneInfo?.turnSource==='explicit').length,
    unsupportedRestrictions:g.unsupportedRestrictions.length,
    invalidEdges,tileMismatches,borderShared,
    stronglyConnectedComponents:components.length,largestScc:components[0]||0,
    districtAnchors:anchors,allDistrictRoutesReachable:routes.every(r=>r.reachable),districtRoutes:routes};
}
module.exports={ORIGIN,TILE,DISTRICTS,project,key,tileKeysForSegment,buildGraph,
  indexes,allowedTurn,findRoute,auditGraph,nearestAnchor};
