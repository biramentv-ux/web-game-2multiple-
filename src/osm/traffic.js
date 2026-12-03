'use strict';
const {allowedTurn}=require('./road_network');
const LANES=require('./lane_graph');
const {transition}=require('./restriction_engine');
const SURFACE=require('./surface_world');
const YUKA_ADVISOR=require('./yuka_traffic');
const YUKA_ENABLED=process.env.DYRAK_YUKA_TRAFFIC!=='0';
function turnAngle(graph,currentId,nextId){
 if(!Number.isInteger(nextId))return 0;
 const a=graph.edges[currentId],b=graph.edges[nextId];
 if(!a||!b)return 0;
 const p=graph.nodes[a.a],q=graph.nodes[a.b],u=graph.nodes[b.a],v=graph.nodes[b.b];
 if(!p||!q||!u||!v)return 0;
 const ax=q[0]-p[0],az=q[1]-p[1],bx=v[0]-u[0],bz=v[1]-u[1];
 const size=Math.hypot(ax,az)*Math.hypot(bx,bz);
 return size>1e-6?Math.acos(Math.max(-1,Math.min(1,(ax*bx+az*bz)/size))):0;
}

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
function chooseEdge(g,idx,previous,at,seed,active=[],lane=0){
  const connections=LANES.laneGraphAt({graph:g,idx},at,active)
    .filter(c=>c.from===previous && c.fromLane===lane);
  if(!connections.length)return null;
  const current=g.edges[previous];
  const withoutUTurn=connections.filter(c=>g.edges[c.to].b!==current.a);
  const candidates=withoutUTurn.length?withoutUTurn:connections;
  const sameWay=candidates.filter(c=>g.edges[c.to].wayId===current.wayId);
  const options=sameWay.length?sameWay:candidates;
  options.sort((a,b)=>a.to-b.to||a.toLane-b.toLane);
  const chosen=options[Math.abs(seed)%options.length];
  return {id:chosen.to,lane:chosen.toLane,active:chosen.active};
}
function createTraffic(world,count=8,surface=SURFACE,district='Center'){
  if(!world)return [];
  const g=world.graph,anchorId=world.audit.districtAnchors[district]?.nodeId||
    world.audit.districtAnchors.Center.nodeId;
  const anchor=g.nodes[anchorId];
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
    return {id:String(world.graph.city).toLowerCase()+'-traffic-'+i,kind:'traffic',edgeId:e.id,from:e.a,to:e.b,
      travel:.35*length,turns:0,routeSeed:i*41+11,speed:9+i%4*1.1,
      lane:0,turnContext:[],x,z,y:surface.sampleGround(x,z)||0,
      yaw:Math.atan2(b[0]-a[0],b[1]-a[1]),color:i%2?0x6987a3:0xb9a082,
      waits:0};
  });
}
function stepTrafficFleet(cars,dt,world,surface=SURFACE){
  if(!world||!Array.isArray(cars)||!cars.length)return;
  const g=world.graph,idx=world.idx;
  const tick=(timeline.get(cars)||0)+1;timeline.set(cars,tick);
  // Fixed index ordering makes queue rules independent of caller iteration order.
  const ordered=[...cars].sort((a,b)=>a.id.localeCompare(b.id));
  const reservedIntersections=new Set();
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
    const movement=chooseEdge(g,idx,c.edgeId,e.b,c.routeSeed+c.turns*7,
      c.turnContext||[],c.lane||0);
    const next=movement?.id??null;
    // A car must not enter a new OSM edge less than 6m behind a car
    // already on that edge. This also covers turns across intersecting
    // source streets, not just queueing along the same original segment.
    const nextOccupied=next!==null&&ordered.some(other=>other!==c&&
      other.edgeId===next&&other.travel<6);
    const stop=next===null||light[axis]!=='green'||
      reservedIntersections.has(e.b)||nextOccupied;
    const lead=ordered.filter(other=>other!==c&&other.edgeId===c.edgeId&&
      other.travel>c.travel).reduce((min,other)=>Math.min(min,other.travel),Infinity);
    // Yuka can advise speed only; road geometry, lane restrictions,
    // authoritative pose and red-light gates stay in this OSM module.
    const advisedSpeed=YUKA_ENABLED?YUKA_ADVISOR.advisorySpeed(c,a,b,{
      dt,stopAt:stop?Math.max(0,length-3.5):null,
      leadTravel:Number.isFinite(lead)?lead:null,
      turnAngle:next!==null&&!stop?turnAngle(g,c.edgeId,next):0
    }):c.speed;
    let advance=Math.max(0,Math.min(dt,MS_TICK)*Math.max(0,advisedSpeed));
    if(stop)advance=Math.min(advance,Math.max(0,left-3.5));
    // Deterministic same-edge queue, minimum 6m apart. No teleportation.
    for(const lead of ordered){
      if(lead===c||lead.edgeId!==c.edgeId||lead.travel<=c.travel)continue;
      advance=Math.min(advance,Math.max(0,lead.travel-c.travel-6));
    }
    c.travel+=Math.max(0,advance);
    if(c.travel>=length-.0001&&next!==null&&!stop){
      reservedIntersections.add(e.b);
      c.edgeId=next;c.lane=movement.lane;
      c.turnContext=movement.active;c.travel=0;c.turns++;
    }else if(advance<.001)c.waits=(c.waits||0)+1;
    const seg=g.edges[c.edgeId],p=g.nodes[seg.a],q=g.nodes[seg.b],
      d=Math.hypot(q[0]-p[0],q[1]-p[1]),t=Math.min(1,c.travel/Math.max(.01,d));
    c.from=seg.a;c.to=seg.b;c.x=p[0]+(q[0]-p[0])*t;c.z=p[1]+(q[1]-p[1])*t;
    c.yaw=Math.atan2(q[0]-p[0],q[1]-p[1]);
    c.y=surface.sampleGround(c.x,c.z)||0;
  }
}
function laneGraphAt(world,node){
  return LANES.laneGraphAt(world,node);
}
module.exports={phase,chooseEdge,createTraffic,stepTrafficFleet,laneGraphAt};
