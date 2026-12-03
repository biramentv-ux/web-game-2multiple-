'use strict';
const {allowedTurn}=require('./road_network');
// Deterministic ACTUAL-OSM-TOPOLOGY arcade traffic. The light schedules below
// are invented for the game, explicitly not observational city signal timing.
const timeline=new WeakMap();
const MS_TICK=1/60;
function angleAxis(dx,dz){return Math.abs(dx)>=Math.abs(dz)?'EW':'NS';}
function phase(nodeId,tick){
  // Two non-overlapping green phases. Amber is treated as STOP for NPCs.
  let hash=0;for(let i=0;i<nodeId.length;i++)hash=(hash*31+nodeId.charCodeAt(i))|0;
  const offset=(Math.abs(hash)%4)*120,part=((tick+offset)%960+960)%960;
  return {EW:part<360?'green':part<450?'amber':'red',
    NS:part>=480&&part<840?'green':part>=840&&part<930?'amber':'red'};
}
function chooseEdge(g,idx,previous,at,seed){
  const legal=(idx.out.get(at)||[]).filter(next=>allowedTurn(g,idx,previous,next));
  if(!legal.length)return null;
  const from=g.edges[previous];
  const withoutUTurn=legal.filter(id=>g.edges[id].b!==from.a);
  const candidates=withoutUTurn.length?withoutUTurn:legal;
  // Prefer continuing the same OSM way; deterministic fallback rotation.
  const straight=candidates.filter(id=>g.edges[id].wayId===from.wayId);
  if(straight.length)return straight[Math.abs(seed)%straight.length];
  return candidates[Math.abs(seed)%candidates.length];
}
function createTraffic(world,count=8){
  if(!world)return [];
  const g=world.graph,anchor=g.nodes[world.audit.districtAnchors.Center.nodeId];
  const eligible=g.edges.filter(e=>{
    const a=g.nodes[e.a],b=g.nodes[e.b],length=Math.hypot(a[0]-b[0],a[1]-b[1]);
    return !e.bridge&&!e.tunnel&&e.layer===0&&length>7 &&
      Math.hypot((a[0]+b[0])/2-anchor[0],(a[1]+b[1])/2-anchor[1])<650;
  });
  const selected=[];
  for(const e of eligible){
    const a=g.nodes[e.a],b=g.nodes[e.b],t=.35;
    const pos={x:a[0]+(b[0]-a[0])*t,z:a[1]+(b[1]-a[1])*t};
    if(selected.every(s=>Math.hypot(s.x-pos.x,s.z-pos.z)>=18))selected.push({e,...pos});
    if(selected.length>=count)break;
  }
  return selected.map(({e,x,z},i)=>{
    const a=g.nodes[e.a],b=g.nodes[e.b],length=Math.hypot(a[0]-b[0],a[1]-b[1]);
    return {id:'sofia-traffic-'+i,kind:'traffic',edgeId:e.id,from:e.a,to:e.b,
      travel:.35*length,turns:0,routeSeed:i*41+11,speed:9+i%4*1.1,
      x,z,yaw:Math.atan2(b[0]-a[0],b[1]-a[1]),color:i%2?0x6987a3:0xb9a082,
      waits:0};
  });
}
function stepTrafficFleet(cars,dt,world){
  if(!world||!Array.isArray(cars)||!cars.length)return;
  const g=world.graph,idx=world.idx;
  const tick=(timeline.get(cars)||0)+1;timeline.set(cars,tick);
  // Fixed index ordering makes queue rules independent of caller iteration order.
  const ordered=[...cars].sort((a,b)=>a.id.localeCompare(b.id));
  for(const c of ordered){
    const e=g.edges[c.edgeId];if(!e)continue;
    const a=g.nodes[e.a],b=g.nodes[e.b];
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(length<.1)continue;
    const left=length-c.travel;
    const axis=angleAxis(b[0]-a[0],b[1]-a[1]);
    const light=phase(e.b,tick);
    // Stop-line: 3.5m before a red/amber intersection. Do not ignore a
    // restriction because the lights happen to be green.
    const next=chooseEdge(g,idx,c.edgeId,e.b,c.routeSeed+c.turns*7);
    const stop=next===null||light[axis]!=='green';
    let advance=Math.max(0,Math.min(dt,MS_TICK)*Math.max(0,c.speed));
    if(stop)advance=Math.min(advance,Math.max(0,left-3.5));
    // Deterministic same-edge queue, minimum 6m apart. No teleportation.
    for(const lead of ordered){
      if(lead===c||lead.edgeId!==c.edgeId||lead.travel<=c.travel)continue;
      advance=Math.min(advance,Math.max(0,lead.travel-c.travel-6));
    }
    c.travel+=Math.max(0,advance);
    if(c.travel>=length-.0001&&next!==null&&!stop){
      c.edgeId=next;c.travel=0;c.turns++;
    }else if(advance<.001)c.waits=(c.waits||0)+1;
    const seg=g.edges[c.edgeId],p=g.nodes[seg.a],q=g.nodes[seg.b],
      d=Math.hypot(q[0]-p[0],q[1]-p[1]),t=Math.min(1,c.travel/Math.max(.01,d));
    c.from=seg.a;c.to=seg.b;c.x=p[0]+(q[0]-p[0])*t;c.z=p[1]+(q[1]-p[1])*t;
    c.yaw=Math.atan2(q[0]-p[0],q[1]-p[1]);
  }
}
function laneGraphAt(world,node){
  if(!world)return [];
  const {graph:g,idx}=world;
  const incoming=idx.into.get(node)||[],outgoing=idx.out.get(node)||[];
  const output=[];
  for(const from of incoming)for(const to of outgoing)
    if(allowedTurn(g,idx,from,to))
      output.push({from,to,fromLanes:g.edges[from].lanes,toLanes:g.edges[to].lanes});
  return output;
}
module.exports={phase,chooseEdge,createTraffic,stepTrafficFleet,laneGraphAt};
