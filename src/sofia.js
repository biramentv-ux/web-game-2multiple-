'use strict';

/**
 * Dyrak Sofia / OSM real-road sector.
 *
 * The geographic source is OpenStreetMap contributors (ODbL 1.0).
 * A *bounded central Sofia sector* only, not the whole city, no live
 * traffic/photogrammetry, no Google imagery or copyrighted commercial map.
 *
 * No unverified street coordinates are baked into game assets. A live OSM
 * Overpass request is necessary and the map stays unavailable on failure.
 */
const fs=require('node:fs');
const path=require('node:path');
const SNAPSHOT_PATH=path.join(__dirname,'..','data','sofia-osm.json');
const MAP_ID='sofia-osm';
const CENTER=Object.freeze({lat:42.6940,lon:23.3220});
const BBOX=Object.freeze({south:42.6896,north:42.6984,west:23.3148,east:23.3292});
const HIGHWAY_WIDTH=Object.freeze({
  trunk:21,primary:17,secondary:15,tertiary:12,
  unclassified:10,residential:9,living_street:7,service:6
});
const EXCLUDED_ACCESS=new Set(['no','private']);
const CELL=50;
const MAX_SEGMENTS=2600;
const MAX_ELEMENTS=2200;
const OVERPASS='https://overpass-api.de/api/interpreter';
const TTL_MS=12*60*60*1000;
const RETRY_MS=2*60*1000;
let roadGraph=null, roadIndex=new Map(),loadPromise=null,nextFetchAt=0,lastError='',snapshotLoaded=false;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function coordinate(lat,lon){
  const radians=Math.PI/180;
  const x=(lon-CENTER.lon)*111320*Math.cos(CENTER.lat*radians);
  const z=(lat-CENTER.lat)*111132;
  return {x:Number(x.toFixed(2)),z:Number(z.toFixed(2))};
}
function allowedWay(way){
  const tags=way.tags||{};
  if(!Object.hasOwn(HIGHWAY_WIDTH,tags.highway))return false;
  if(EXCLUDED_ACCESS.has(tags.access)||EXCLUDED_ACCESS.has(tags.vehicle)||
     EXCLUDED_ACCESS.has(tags.motor_vehicle))return false;
  if(tags.area==='yes'||tags.highway==='construction')return false;
  return Array.isArray(way.geometry)&&way.geometry.length>=2;
}
function makeRoute(graph){
  const {nodes,edges}=graph;
  const adjacency=Array.from({length:nodes.length},()=>[]);
  for(const edge of edges){
    adjacency[edge.a].push({to:edge.b,length:edge.length});
    adjacency[edge.b].push({to:edge.a,length:edge.length});
  }
  // Keep the dominant truly connected drivable component, not a short
  // isolated downtown access alley. This avoids inventing cross-street links.
  const seen=new Uint8Array(nodes.length);
  let largest=[];
  for(let i=0;i<nodes.length;i++){
    if(seen[i]||!adjacency[i].length)continue;
    const queue=[i],component=[];
    seen[i]=1;
    for(let k=0;k<queue.length;k++){
      const u=queue[k];component.push(u);
      for(const edge of adjacency[u])if(!seen[edge.to]){
        seen[edge.to]=1;queue.push(edge.to);
      }
    }
    if(component.length>largest.length)largest=component;
  }
  if(!largest.length)throw Error('OSM route has no connected roads');
  // Select a real point near the geographic center, *inside that component*.
  const source=largest.reduce((best,id)=>
    Math.hypot(nodes[id].x,nodes[id].z)<Math.hypot(nodes[best].x,nodes[best].z)?id:best,
    largest[0]);
  // Dijkstra from central road node to the furthest reachable drivable node.
  const distances=Array(nodes.length).fill(Infinity),prev=Array(nodes.length).fill(-1);
  const visited=new Uint8Array(nodes.length);
  distances[source]=0;
  for(let turn=0;turn<nodes.length;turn++){
    let u=-1,best=Infinity;
    for(let i=0;i<distances.length;i++)if(!visited[i]&&distances[i]<best){
      best=distances[i];u=i;
    }
    if(u<0)break;
    visited[u]=1;
    for(const entry of adjacency[u]){
      const next=best+entry.length;
      if(next<distances[entry.to]){
        distances[entry.to]=next;prev[entry.to]=u;
      }
    }
  }
  let far=source;
  for(let i=0;i<distances.length;i++)
    if(Number.isFinite(distances[i])&&distances[i]>distances[far])far=i;
  if(distances[far]<260)throw Error('OSM sector has no usable 3D race route');
  const path=[];
  for(let v=far;v>=0;v=prev[v]){
    path.push(v);if(v===source)break;
  }
  path.reverse();
  const total=distances[far], checkpoints=[];
  const pointAlong=distance=>{
    let walked=0;
    for(let i=1;i<path.length;i++){
      const a=nodes[path[i-1]],b=nodes[path[i]];
      const length=Math.hypot(b.x-a.x,b.z-a.z);
      if(walked+length>=distance){
        const t=Math.max(0,Math.min(1,(distance-walked)/length));
        return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
      }
      walked+=length;
    }
    return {x:nodes[far].x,z:nodes[far].z};
  };
  for(let i=1;i<=4;i++)checkpoints.push(pointAlong(total*i/4));
  return {length:Number(total.toFixed(1)),nodeIds:path,
    points:path.map(id=>({x:nodes[id].x,z:nodes[id].z})),checkpoints};
}
function graphFromOverpass(payload,now=Date.now()){
  if(!payload||!Array.isArray(payload.elements)||payload.elements.length>MAX_ELEMENTS*10)
    throw Error('OSM response missing valid elements');
  const nodes=[],edges=[],lookup=new Map();
  function nodeFor(point){
    if(!Number.isFinite(point.lat)||!Number.isFinite(point.lon))return -1;
    const {x,z}=coordinate(point.lat,point.lon);
    // Keep only a physically bounded first sector within engine camera budget.
    if(Math.abs(x)>620||Math.abs(z)>520)return -1;
    const key=x.toFixed(2)+':'+z.toFixed(2);
    let id=lookup.get(key);
    if(id===undefined){
      id=nodes.length;
      nodes.push({id,x,z});
      lookup.set(key,id);
    }
    return id;
  }
  for(const way of payload.elements){
    if(edges.length>=MAX_SEGMENTS)break;
    if(way.type!=='way'||!allowedWay(way))continue;
    const tag=way.tags||{},width=HIGHWAY_WIDTH[tag.highway];
    const label=typeof tag.name==='string'?tag.name.slice(0,90):'';
    for(let i=1;i<way.geometry.length&&edges.length<MAX_SEGMENTS;i++){
      const a=nodeFor(way.geometry[i-1]),b=nodeFor(way.geometry[i]);
      if(a<0||b<0||a===b)continue;
      const start=nodes[a],end=nodes[b];
      const len=Math.hypot(end.x-start.x,end.z-start.z);
      if(len<.6||len>140)continue;
      edges.push({id:edges.length,a,b,length:Number(len.toFixed(2)),
        width,highway:tag.highway,name:label,
        bridge:!!tag.bridge&&tag.bridge!=='no'&&tag.bridge!=='0',
        oneway:['yes','1','true','-1'].includes(tag.oneway)?tag.oneway:'',
        layer:Math.min(5,Math.max(-5,Number(tag.layer)||0))});
    }
  }
  if(edges.length<20)throw Error('Insufficient verified real OSM roads for Sofia');
  const geometry={nodes,edges};
  const route=makeRoute(geometry);
  return {mapId:MAP_ID,source:'© OpenStreetMap contributors',
    license:'ODbL-1.0',attribution:'https://www.openstreetmap.org/copyright',
    bounds:BBOX,center:CENTER,loadedAt:now,roadWidth:10,
    nodes,edges,route};
}
function indexGraph(graph){
  const index=new Map(),nodes=graph.nodes;
  for(let i=0;i<graph.edges.length;i++){
    const edge=graph.edges[i],a=nodes[edge.a],b=nodes[edge.b];
    if(!a||!b)continue;
    const minX=Math.floor((Math.min(a.x,b.x)-edge.width)/CELL),
          maxX=Math.floor((Math.max(a.x,b.x)+edge.width)/CELL),
          minZ=Math.floor((Math.min(a.z,b.z)-edge.width)/CELL),
          maxZ=Math.floor((Math.max(a.z,b.z)+edge.width)/CELL);
    for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
      const key=x+':'+z;
      if(!index.has(key))index.set(key,[]);
      index.get(key).push(i);
    }
  }
  return index;
}
function setGraph(graph){
  if(graph===null){roadGraph=null;roadIndex=new Map();snapshotLoaded=false;return;}
  if(graph.mapId!==MAP_ID||graph.license!=='ODbL-1.0'||
    !Array.isArray(graph.nodes)||!Array.isArray(graph.edges)||
    graph.edges.length<20||graph.edges.length>MAX_SEGMENTS||
    !Array.isArray(graph.route?.checkpoints)||graph.route.checkpoints.length!==4||
    !Number.isFinite(graph.route.length)||graph.route.length<260||
    graph.nodes.some(n=>!Number.isFinite(n.x)||!Number.isFinite(n.z))||
    graph.edges.some(e=>!graph.nodes[e.a]||!graph.nodes[e.b]))
    throw Error('Invalid Sofia OSM snapshot');
  roadGraph=graph;roadIndex=indexGraph(graph);
}
function getGraph(){return roadGraph;}
function readSnapshot(){
  try{
    const raw=fs.readFileSync(SNAPSHOT_PATH,'utf8');
    if(raw.length>4*1024*1024)throw Error('Oversized Sofia snapshot');
    const data=JSON.parse(raw);
    setGraph(data);snapshotLoaded=true;
    return roadGraph;
  }catch(error){
    if(error.code!=='ENOENT')
      console.warn('SOFIA_SNAPSHOT_INVALID '+String(error?.message||error).slice(0,120));
    return null;
  }
}
function closestRoad(x,z){
  const graph=roadGraph;
  if(!graph)return {distance:Infinity,x:0,z:0,width:9,kind:'osm',edgeId:-1};
  const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL);
  let candidates=new Set();
  for(let radius=1;radius<=16;radius*=2){
    candidates=new Set();
    for(let ix=cx-radius;ix<=cx+radius;ix++)for(let iz=cz-radius;iz<=cz+radius;iz++){
      for(const id of roadIndex.get(ix+':'+iz)||[])candidates.add(id);
    }
    if(candidates.size)break;
  }
  let best={distance:Infinity,x:0,z:0,width:9,kind:'osm',edgeId:-1};
  for(const id of candidates){
    const edge=graph.edges[id],a=graph.nodes[edge.a],b=graph.nodes[edge.b];
    if(!a||!b)continue;
    const dx=b.x-a.x,dz=b.z-a.z,denom=dx*dx+dz*dz;
    const t=denom>0?clamp(((x-a.x)*dx+(z-a.z)*dz)/denom,0,1):0;
    const px=a.x+dx*t,pz=a.z+dz*t,distance=Math.hypot(x-px,z-pz);
    if(distance<best.distance)best={distance,x:px,z:pz,width:edge.width,
      kind:'osm',edgeId:id,highway:edge.highway,name:edge.name,progress:null};
  }
  return best;
}
function spawn(slot){
  if(!roadGraph)throw Error('Sofia graph not loaded');
  const preferred=roadGraph.edges
    .filter(e=>e.length>=18&&e.width>=9)
    .sort((a,b)=>Math.hypot(roadGraph.nodes[a.a].x,roadGraph.nodes[a.a].z)-
      Math.hypot(roadGraph.nodes[b.a].x,roadGraph.nodes[b.a].z));
  const path=roadGraph.route?.nodeIds||[];
  const start=roadGraph.nodes[path[0]];
  const end=roadGraph.nodes[path[1]];
  const edge=preferred[0]||roadGraph.edges[0];
  const a=start||roadGraph.nodes[edge.a],b=end||roadGraph.nodes[edge.b];
  const dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz)||1;
  const along=(slot%5)*7 + 7;
  const t=clamp(.15+along/L,.12,.87);
  const side=slot%2===0?-1.35:1.35;
  return {x:a.x+dx*t+dz/L*side,z:a.z+dz*t-dx/L*side,
    yaw:Math.atan2(dx,dz)};
}
function overpassQuery(){
  const b=BBOX;
  return '[out:json][timeout:25];(way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|living_street|service)$"]('+
    [b.south,b.west,b.north,b.east].join(',')+'););out geom;';
}
async function loadGraph(fetchFn=globalThis.fetch,now=Date.now()){
  // Validated, source-attributed immutable geometry is loaded in the build.
  // Never rely on public Overpass availability during an active race.
  if(snapshotLoaded&&roadGraph)return roadGraph;
  if(roadGraph && now-roadGraph.loadedAt<TTL_MS)return roadGraph;
  if(loadPromise)return loadPromise;
  if(now<nextFetchAt)throw Error('OSM source temporarily unavailable: '+lastError);
  loadPromise=(async()=>{
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),19000);
    try{
      const response=await fetchFn(OVERPASS,{method:'POST',
        headers:{'content-type':'application/x-www-form-urlencoded;charset=UTF-8'},
        body:'data='+encodeURIComponent(overpassQuery()),signal:controller.signal});
      if(!response?.ok)throw Error('OSM Overpass HTTP '+response?.status);
      const text=await response.text();
      if(text.length>8*1024*1024)throw Error('OSM response oversized');
      const graph=graphFromOverpass(JSON.parse(text),now);
      setGraph(graph);lastError='';nextFetchAt=now+TTL_MS;
      return graph;
    }catch(error){
      lastError=String(error?.message||error).slice(0,160);
      nextFetchAt=now+RETRY_MS;
      if(roadGraph)return roadGraph;
      throw error;
    }finally{clearTimeout(timeout);loadPromise=null;}
  })();
  return loadPromise;
}
readSnapshot(); // safe local source, no network request during require()
module.exports={MAP_ID,CENTER,BBOX,HIGHWAY_WIDTH,coordinate,allowedWay,makeRoute,
  graphFromOverpass,indexGraph,setGraph,getGraph,readSnapshot,closestRoad,spawn,overpassQuery,loadGraph};
