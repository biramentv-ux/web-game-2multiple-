'use strict';

/**
 * Dyrak Plovdiv / OSM real-road sector.
 *
 * The geographic source is OpenStreetMap contributors (ODbL 1.0).
 * A *bounded central Plovdiv sector* only, not the whole city, no live
 * traffic/photogrammetry, no Google imagery or copyrighted commercial map.
 *
 * No unverified street coordinates are baked into game assets. A live OSM
 * Overpass request is necessary and the map stays unavailable on failure.
 */
const MAP_ID='plovdiv-osm';
const CENTER=Object.freeze({lat:42.14365,lon:24.749});
const BBOX=Object.freeze({south:42.139,north:42.1483,west:24.742,east:24.756});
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
let roadGraph=null, roadIndex=new Map(),loadPromise=null,nextFetchAt=0,lastError='';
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
        width,highway:tag.highway,name:label});
    }
  }
  if(edges.length<20)throw Error('Insufficient verified real OSM roads for Plovdiv');
  return {mapId:MAP_ID,source:'© OpenStreetMap contributors',
    license:'ODbL-1.0',attribution:'https://www.openstreetmap.org/copyright',
    bounds:BBOX,center:CENTER,loadedAt:now,roadWidth:10,
    nodes,edges};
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
  if(graph===null){roadGraph=null;roadIndex=new Map();return;}
  if(graph.mapId!==MAP_ID||!Array.isArray(graph.nodes)||!Array.isArray(graph.edges))
    throw Error('Invalid Plovdiv graph');
  roadGraph=graph;roadIndex=indexGraph(graph);
}
function getGraph(){return roadGraph;}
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
  if(!roadGraph)throw Error('Plovdiv graph not loaded');
  const preferred=roadGraph.edges
    .filter(e=>e.length>=18&&e.width>=9)
    .sort((a,b)=>Math.hypot(roadGraph.nodes[a.a].x,roadGraph.nodes[a.a].z)-
      Math.hypot(roadGraph.nodes[b.a].x,roadGraph.nodes[b.a].z));
  const edge=preferred[0]||roadGraph.edges[0];
  const a=roadGraph.nodes[edge.a],b=roadGraph.nodes[edge.b];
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
module.exports={MAP_ID,CENTER,BBOX,HIGHWAY_WIDTH,coordinate,allowedWay,
  graphFromOverpass,indexGraph,setGraph,getGraph,closestRoad,spawn,overpassQuery,loadGraph};
