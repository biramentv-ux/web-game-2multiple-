'use strict';
/**
 * Additional BOUNDED Sofia race sectors. Each sector has its own independent,
 * reviewable ODbL source snapshot. It is not seamless whole-city streaming.
 * We never advertise a district before real geometry has been validated.
 */
const fs=require('node:fs');
const path=require('node:path');
const base=require('./sofia');
const {worldFromParsed,project}=require('./osm_features');
const {tagBridgeEdges}=require('./osm_bridge_links');

const CONFIGS=Object.freeze({
  'sofia-lozenets-osm':Object.freeze({
    id:'sofia-lozenets-osm',label:'СОФИЯ · ЛОЗЕНЕЦ',
    center:{lat:42.6732,lon:23.3244},
    bounds:{south:42.6686,north:42.6778,west:23.3174,east:23.3314}
  }),
  'sofia-mladost-osm':Object.freeze({
    id:'sofia-mladost-osm',label:'СОФИЯ · МЛАДОСТ',
    center:{lat:42.6502,lon:23.3755},
    bounds:{south:42.6456,north:42.6548,west:23.3685,east:23.3825}
  }),
  'sofia-lyulin-osm':Object.freeze({
    id:'sofia-lyulin-osm',label:'СОФИЯ · ЛЮЛИН',
    center:{lat:42.7142,lon:23.2530},
    bounds:{south:42.7096,north:42.7188,west:23.2460,east:23.2600}
  })
});
const CELL=50;
function createSource(config){
  const filename=path.join(__dirname,'..','data',config.id+'.json');
  let graph=null,index=new Map();
  function buildGraph(parsed,now=Date.now()){
    if(!parsed||!Array.isArray(parsed.elements))throw Error('Missing OSM elements');
    const nodes=[],edges=[],lookup=new Map();
    function nodeFor(p){
      if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lon))return -1;
      const pos=project(config.center,p);
      if(Math.abs(pos.x)>630||Math.abs(pos.z)>540)return -1;
      const key=pos.x+':'+pos.z;let n=lookup.get(key);
      if(n===undefined){n=nodes.length;nodes.push({id:n,...pos});lookup.set(key,n);}
      return n;
    }
    for(const way of parsed.elements){
      if(edges.length>=2600)break;
      if(way.type!=='way'||!base.allowedWay(way))continue;
      const tags=way.tags||{},width=base.HIGHWAY_WIDTH[tags.highway];
      for(let j=1;j<way.geometry.length&&edges.length<2600;j++){
        const a=nodeFor(way.geometry[j-1]),b=nodeFor(way.geometry[j]);
        if(a<0||b<0||a===b)continue;
        const L=Math.hypot(nodes[a].x-nodes[b].x,nodes[a].z-nodes[b].z);
        if(L<.6||L>140)continue;
        edges.push({id:edges.length,a,b,length:Number(L.toFixed(2)),width,
          highway:tags.highway,name:String(tags.name||'').slice(0,90),
          bridge:!!tags.bridge&&tags.bridge!=='no'&&tags.bridge!=='0',
          oneway:['yes','1','true','-1'].includes(tags.oneway)?tags.oneway:'',
          layer:Math.min(5,Math.max(-5,Number(tags.layer)||0))});
      }
    }
    if(edges.length<25)throw Error('Insufficient real OSM streets for '+config.id);
    const route=base.makeRoute({nodes,edges});
    if(route.length<260||route.checkpoints.length!==4)
      throw Error('Missing connected OSM route');
    return {mapId:config.id,source:'© OpenStreetMap contributors',
      attribution:'https://www.openstreetmap.org/copyright',license:'ODbL-1.0',
      bounds:config.bounds,center:config.center,loadedAt:now,nodes,edges,
      route,...worldFromParsed(parsed,config.center)};
  }
  function setGraph(value){
    if(value===null){graph=null;index=new Map();return;}
    if(value.mapId!==config.id||value.license!=='ODbL-1.0'||
      !Array.isArray(value.nodes)||!Array.isArray(value.edges)||
      value.edges.length<25||value.edges.length>2600||
      !Array.isArray(value.route?.checkpoints)||value.route.checkpoints.length!==4||
      value.nodes.some(n=>!Number.isFinite(n.x)||!Number.isFinite(n.z))||
      value.edges.some(e=>!value.nodes[e.a]||!value.nodes[e.b]))
      throw Error('Invalid verified OSM snapshot '+config.id);
    // Legacy OSM snapshots store true bridge ways in graph.bridges separately
    // from drivable edge tags; match their exact geometry before simulation.
    tagBridgeEdges(value);
    const cells=new Map();
    for(let i=0;i<value.edges.length;i++){
      const e=value.edges[i],a=value.nodes[e.a],b=value.nodes[e.b];
      const minX=Math.floor((Math.min(a.x,b.x)-e.width)/CELL),
        maxX=Math.floor((Math.max(a.x,b.x)+e.width)/CELL),
        minZ=Math.floor((Math.min(a.z,b.z)-e.width)/CELL),
        maxZ=Math.floor((Math.max(a.z,b.z)+e.width)/CELL);
      for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++){
        const key=x+':'+z;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(i);
      }
    }
    graph=value;index=cells;
  }
  function readSnapshot(){
    try{
      const data=fs.readFileSync(filename,'utf8');
      if(data.length>4*1024*1024)throw Error('OSM snapshot too large');
      setGraph(JSON.parse(data));return graph;
    }catch(error){
      if(error.code!=='ENOENT')
        console.warn('OSM_DISTRICT_SNAPSHOT_INVALID '+config.id+' '+error.message);
      return null;
    }
  }
  function closestRoad(x,z){
    if(!graph)return {distance:Infinity,width:9,kind:'osm',edgeId:-1};
    const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL),candidates=new Set();
    for(let radius=1;radius<=16;radius*=2){
      for(let ix=cx-radius;ix<=cx+radius;ix++)for(let iz=cz-radius;iz<=cz+radius;iz++){
        for(const n of index.get(ix+':'+iz)||[])candidates.add(n);
      }
      if(candidates.size)break;
    }
    let result={distance:Infinity,width:9,kind:'osm',edgeId:-1,x:0,z:0};
    for(const id of candidates){
      const e=graph.edges[id],a=graph.nodes[e.a],b=graph.nodes[e.b];
      const dx=b.x-a.x,dz=b.z-a.z,denom=dx*dx+dz*dz;
      const t=denom>0?Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/denom)):0;
      const px=a.x+dx*t,pz=a.z+dz*t,distance=Math.hypot(x-px,z-pz);
      if(distance<result.distance)result={distance,x:px,z:pz,
        width:e.width,kind:'osm',edgeId:id,name:e.name,highway:e.highway,progress:null};
    }
    return result;
  }
  function spawn(slot){
    if(!graph)throw Error('District street data unavailable');
    const ids=graph.route.nodeIds,a=graph.nodes[ids[0]],b=graph.nodes[ids[1]];
    const dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz)||1;
    const t=Math.max(.12,Math.min(.87,.15+((slot%5)*7+7)/L));
    const side=slot%2===0?-1.35:1.35;
    return {x:a.x+dx*t+dz/L*side,z:a.z+dz*t-dx/L*side,yaw:Math.atan2(dx,dz)};
  }
  readSnapshot();
  return {MAP_ID:config.id,CENTER:config.center,BBOX:config.bounds,
    buildGraph,setGraph,getGraph:()=>graph,readSnapshot,closestRoad,spawn,
    loadGraph:async()=>graph||Promise.reject(Error('OSM snapshot unavailable'))};
}
const SOURCES=Object.freeze(Object.fromEntries(
  Object.values(CONFIGS).map(config=>[config.id,createSource(config)])
));
module.exports={CONFIGS,SOURCES,createSource};
