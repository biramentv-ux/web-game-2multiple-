'use strict';
// OSM IDs are the only topology. Tile boundaries never create road links.
const R=6378137, DEG=Math.PI/180, TILE=512, ORIGIN={lat:42.6977,lon:23.3219};
const DISTRICTS={'Center':[42.6977,23.3219],'Lozenets':[42.6652,23.329],
  'Mladost':[42.6452,23.381],'Lyulin':[42.715,23.251]};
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
function buildGraph({nodes,ways,relations=[],bbox,source}){
  const graph={schemaVersion:1,city:'Sofia',origin:ORIGIN,tileSize:TILE,bbox,source,
    nodes:{},edges:[],tiles:{},restrictions:[],unsupportedRestrictions:[],
    verticalStatus:'NO_SURVEYED_ELEVATION_IMPORTED',
    signalStatus:'ARTIFICIAL_ARCADE_PHASES_NOT_REAL_SIGNAL_SCHEDULES'};
  for(const w of ways){
    const wayId=String(w.id),tags=w.tags||{},
      oneway=tags.oneway==='-1'?-1:(['yes','1'].includes(tags.oneway)||tags.junction==='roundabout'||tags.highway==='motorway'?1:0);
    for(let i=1;i<w.refs.length;i++){
      const a=String(w.refs[i-1]),b=String(w.refs[i]),na=nodes.get(a),nb=nodes.get(b);
      if(!na||!nb||a===b)continue;
      if(!graph.nodes[a])graph.nodes[a]=[...project(...na),...na];
      if(!graph.nodes[b])graph.nodes[b]=[...project(...nb),...nb];
      const p=graph.nodes[a],q=graph.nodes[b];
      if(Math.hypot(p[0]-q[0],p[1]-q[1])<.05)continue;
      const cover=tileKeysForSegment(p,q);
      const add=(start,end,d)=>{
        const id=graph.edges.length;
        graph.edges.push({id,osmId:wayId+':'+(i-1)+':'+d,a:start,b:end,wayId,
          highway:tags.highway,bridge:tags.bridge==='yes'||tags.bridge==='viaduct',
          tunnel:tags.tunnel==='yes',layer:parseInt(tags.layer||'0',10)||0,
          width:roadWidth(tags.highway),lanes:Math.max(1,Math.min(8,parseInt(tags.lanes||'1',10)||1))});
        for(const cell of cover)(graph.tiles[cell]||=[]).push(id);
      };
      if(oneway>=0)add(a,b,'forward');
      if(oneway<=0)add(b,a,'reverse');
    }
  }
  const waysUsed=new Set(graph.edges.map(e=>e.wayId));
  for(const r of relations){
    if(r.viaWay){graph.unsupportedRestrictions.push(r.id);continue;}
    if(!r.via||!graph.nodes[r.via]||!waysUsed.has(r.from)||!waysUsed.has(r.to))continue;
    if(!/^(no_|only_)/.test(r.restriction)){graph.unsupportedRestrictions.push(r.id);continue;}
    if(/(^|;)motorcar(;|$)|(^|;)motor_vehicle(;|$)/.test(r.except||''))continue;
    graph.restrictions.push({id:r.id,via:r.via,from:r.from,to:r.to,restriction:r.restriction});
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
  return {out,into,rules};
}
function allowedTurn(g,idx,previous,next){
  if(previous==null)return true;
  const a=g.edges[previous],b=g.edges[next];
  if(a.b!==b.a)return false;
  for(const r of idx.rules.get(a.b+'|'+a.wayId)||[]){
    if(r.restriction.startsWith('no_')&&b.wayId===r.to)return false;
    if(r.restriction.startsWith('only_')&&b.wayId!==r.to)return false;
  }
  return true;
}
function findRoute(g,idx,start,target,maxStates=500000){
  if(start===target)return [];
  const seen=new Set(),queue=[],parent=new Map();
  for(const id of idx.out.get(start)||[]){seen.add(id);queue.push(id);parent.set(id,null);}
  let last=null;
  for(let head=0;head<queue.length&&head<maxStates;head++){
    const id=queue[head],e=g.edges[id];if(e.b===target){last=id;break;}
    for(const n of idx.out.get(e.b)||[]){
      if(seen.has(n)||!allowedTurn(g,idx,id,n))continue;
      seen.add(n);queue.push(n);parent.set(n,id);
    }
  }
  if(last==null)return null;
  const path=[];for(let p=last;p!=null;p=parent.get(p))path.push(p);
  return path.reverse();
}
function nearestAnchor(g,lat,lon,idx){
  const [x,z]=project(lat,lon,g.origin);let best=null,d=Infinity;
  for(const [id,p] of Object.entries(g.nodes)){
    if(!(idx.out.get(id)||[]).length||!(idx.into.get(id)||[]).length)continue;
    const delta=(p[0]-x)**2+(p[1]-z)**2;
    if(delta<d){best=id;d=delta;}
  }
  return {nodeId:best,distanceMeters:Math.sqrt(d)};
}
function auditGraph(g){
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
  for(let i=order.length-1;i>=0;i--){
    const n=order[i];if(seenReverse.has(n))continue;
    const stack=[n];seenReverse.add(n);let size=0;
    while(stack.length){
      const cur=stack.pop();size++;
      for(const id of idx.into.get(cur)||[]){
        const v=g.edges[id].a;
        if(!seenReverse.has(v)){seenReverse.add(v);stack.push(v);}
      }
    }
    components.push(size);
  }
  components.sort((a,b)=>b-a);
  const anchors=Object.fromEntries(Object.entries(DISTRICTS).map(([district,[lat,lon]])=>
    [district,nearestAnchor(g,lat,lon,idx)])),routes=[];
  for(const [from,a] of Object.entries(anchors))
    for(const [to,b] of Object.entries(anchors)){
      if(from===to)continue;
      const route=a.nodeId&&b.nodeId?findRoute(g,idx,a.nodeId,b.nodeId):null;
      routes.push({from,to,reachable:route!==null,edges:route?.length??null});
    }
  return {nodeCount:Object.keys(g.nodes).length,edgeCount:g.edges.length,
    tileCount:Object.keys(g.tiles).length,restrictionCount:g.restrictions.length,
    unsupportedRestrictions:g.unsupportedRestrictions.length,
    invalidEdges,tileMismatches,borderShared,
    stronglyConnectedComponents:components.length,largestScc:components[0]||0,
    districtAnchors:anchors,allDistrictRoutesReachable:routes.every(r=>r.reachable),districtRoutes:routes};
}
module.exports={ORIGIN,TILE,DISTRICTS,project,key,tileKeysForSegment,buildGraph,
  indexes,allowedTurn,findRoute,auditGraph,nearestAnchor};
