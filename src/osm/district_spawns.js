'use strict';
// Four source-audited district anchors per city. All available spawns remain
// EXACTLY on validated grade-level OSM driving edges (no fictional routes).
const cache=new WeakMap();
function points(world,district='Center'){
 if(!world||!world.graph||!world.audit?.districtAnchors)
  throw Error('Verified OSM city world required');
 if(district==='Center')return world.spawnPoints;
 const anchorId=world.audit.districtAnchors[district]?.nodeId;
 if(!anchorId||!world.graph.nodes[anchorId])
  throw Error('Unsupported verified city district '+district);
 let current=cache.get(world);
 if(!current){current=new Map();cache.set(world,current);}
 if(current.has(district))return current.get(district);
 const center=world.graph.nodes[anchorId],g=world.graph;
 const candidates=[];
 for(const e of g.edges){
  if(e.bridge||e.tunnel||e.layer!==0||/motorway|trunk/.test(e.highway))continue;
  const a=g.nodes[e.a],b=g.nodes[e.b];
  if(!a||!b)continue;
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(length<11)continue;
  // A fixed set of real edge fractions keeps start points inside known roads.
  for(const t of length>38?[.25,.5,.75]:[.5]){
   const x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
   const distance=Math.hypot(x-center[0],z-center[1]);
   if(distance<=760)candidates.push({x,z,
    yaw:Math.atan2(b[0]-a[0],b[1]-a[1]),
    distance,osmId:e.osmId});
  }
 }
 candidates.sort((a,b)=>a.distance-b.distance||
  a.osmId.localeCompare(b.osmId,'en',{numeric:true})||
  a.x-b.x||a.z-b.z);
 const selected=[];
 for(const item of candidates){
  if(selected.every(s=>Math.hypot(s.x-item.x,s.z-item.z)>=13))
   selected.push({x:item.x,z:item.z,yaw:item.yaw});
  if(selected.length===10)break;
 }
 if(selected.length!==10)
  throw Error('District '+district+' lacks ten independent source-backed road spawn positions');
 current.set(district,selected);
 return selected;
}
function spawn(world,slot=0,district='Center'){
 const all=points(world,district);
 return {...all[((slot%all.length)+all.length)%all.length]};
}
module.exports={points,spawn};
