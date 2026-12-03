'use strict';

/**
 * Dyrak City Simulation v0.13: original OSM polygon contacts, deterministic
 * server traffic, intersection signal game cycle, tagged bridge-height proxy.
 * The OSM database remains ODbL 1.0; this is not navigation or measured DEM.
 */
const CELL=60;
const VEHICLE_RADIUS=1.65;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const compiled=new WeakMap();
function pointInPolygon(x,z,polygon){
  let inside=false;
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[i],b=polygon[j];
    if(((a.z>z)!==(b.z>z))&&(x<(b.x-a.x)*(z-a.z)/(b.z-a.z)+a.x))
      inside=!inside;
  }
  return inside;
}
function nearestBoundary(x,z,polygon){
  let best={distance:Infinity,x:0,z:0};
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length];
    const dx=b.x-a.x,dz=b.z-a.z,denom=dx*dx+dz*dz;
    const t=denom>1e-8?clamp(((x-a.x)*dx+(z-a.z)*dz)/denom,0,1):0;
    const px=a.x+dx*t,pz=a.z+dz*t;
    const d=Math.hypot(x-px,z-pz);
    if(d<best.distance)best={distance:d,x:px,z:pz};
  }
  return best;
}
function prepare(graph){
  if(!graph||!Array.isArray(graph.nodes)||!Array.isArray(graph.edges))return null;
  let cached=compiled.get(graph);
  if(cached)return cached;
  const buildings=[],grid=new Map();
  const add=(cell,id)=>{
    if(!grid.has(cell))grid.set(cell,[]);
    grid.get(cell).push(id);
  };
  for(const entry of graph.buildings||[]){
    const poly=entry.points;
    if(!Array.isArray(poly)||poly.length<3||poly.length>40||
      poly.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))continue;
    const minX=Math.min(...poly.map(p=>p.x)),maxX=Math.max(...poly.map(p=>p.x));
    const minZ=Math.min(...poly.map(p=>p.z)),maxZ=Math.max(...poly.map(p=>p.z));
    if(maxX-minX>180||maxZ-minZ>180)continue;
    const id=buildings.length;
    buildings.push({poly,minX,maxX,minZ,maxZ,height:entry.height||10});
    for(let cx=Math.floor((minX-3)/CELL);cx<=Math.floor((maxX+3)/CELL);cx++)
      for(let cz=Math.floor((minZ-3)/CELL);cz<=Math.floor((maxZ+3)/CELL);cz++)
        add(cx+':'+cz,id);
  }
  const adjacent=Array.from({length:graph.nodes.length},()=>[]);
  for(let i=0;i<graph.edges.length;i++){
    const e=graph.edges[i];
    if(!graph.nodes[e.a]||!graph.nodes[e.b])continue;
    const dir=String(e.oneway||'');
    if(dir!=='-1')adjacent[e.a].push({to:e.b,edge:i});
    if(dir!=='yes'&&dir!=='1'&&dir!=='true')adjacent[e.b].push({to:e.a,edge:i});
  }
  const signalByNode=new Set();
  for(let i=0;i<graph.nodes.length;i++){
    const node=graph.nodes[i];
    if((graph.signals||[]).some(s=>Math.hypot(s.x-node.x,s.z-node.z)<9))
      signalByNode.add(i);
  }
  cached={graph,buildings,grid,adjacent,signalByNode};compiled.set(graph,cached);
  return cached;
}
function collidingBuildings(graph,x,z,radius=VEHICLE_RADIUS,roadY=0){
  const scene=prepare(graph);
  if(!scene)return[];
  const result=[],used=new Set();
  for(let cx=Math.floor((x-radius)/CELL);cx<=Math.floor((x+radius)/CELL);cx++)
    for(let cz=Math.floor((z-radius)/CELL);cz<=Math.floor((z+radius)/CELL);cz++)
      for(const id of scene.grid.get(cx+':'+cz)||[]){
        if(used.has(id))continue;
        used.add(id);
        const b=scene.buildings[id];
        if(roadY>b.height+1.6)continue;
        if(x<b.minX-radius||x>b.maxX+radius||z<b.minZ-radius||z>b.maxZ+radius)
          continue;
        const boundary=nearestBoundary(x,z,b.poly);
        const inside=pointInPolygon(x,z,b.poly);
        if(inside||boundary.distance<radius)
          result.push({id,inside,...boundary});
      }
  return result.sort((a,b)=>a.distance-b.distance);
}
function resolveBuildings(car,graph){
  if(!graph||!Number.isFinite(car?.x)||!Number.isFinite(car?.z))return 0;
  let hits=0;
  // A bounded 3-pass projection prevents deep penetrations and corner jitter.
  for(let iter=0;iter<3;iter++){
    const contact=collidingBuildings(graph,car.x,car.z,VEHICLE_RADIUS,car.roadY||0)[0];
    if(!contact)break;
    const len=Math.max(.001,contact.distance);
    let nx=contact.inside?(contact.x-car.x)/len:(car.x-contact.x)/len;
    let nz=contact.inside?(contact.z-car.z)/len:(car.z-contact.z)/len;
    if(contact.distance<.001){nx=1;nz=0;}
    const depth=contact.inside?contact.distance+VEHICLE_RADIUS:
      VEHICLE_RADIUS-contact.distance;
    car.x+=nx*(depth+.005);
    car.z+=nz*(depth+.005);
    const toward=(Number(car.vx)||0)*nx+(Number(car.vz)||0)*nz;
    if(toward<0){
      car.vx-=toward*1.14*nx;
      car.vz-=toward*1.14*nz;
      const impact=clamp(-toward,0,45);
      car.damage=clamp((car.damage||0)+impact*.08,0,100);
      car.impact=Math.max(car.impact||0,impact/45*100);
    }
    hits++;
  }
  car.speed=(car.vx||0)*Math.sin(car.yaw||0)+(car.vz||0)*Math.cos(car.yaw||0);
  return hits;
}
/** Consistent 0-4m ramp proxy along a bridge-tagged OSM edge, never DEM. */
function edgeHeight(graph,edge,t){
  if(!edge?.bridge)return 0;
  const layer=clamp(Math.abs(Number(edge.layer)||1),1,2);
  return layer*4*clamp(Math.min(clamp(t,0,1),1-clamp(t,0,1))*5,0,1);
}
function roadHeightAt(graph,road){
  if(!graph||!Number.isInteger(road?.edgeId))return 0;
  const edge=graph.edges[road.edgeId];
  if(!edge)return 0;
  const a=graph.nodes[edge.a],b=graph.nodes[edge.b];
  if(!a||!b)return 0;
  const dx=b.x-a.x,dz=b.z-a.z,len=dx*dx+dz*dz;
  const t=len?clamp(((road.x-a.x)*dx+(road.z-a.z)*dz)/len,0,1):0;
  return edgeHeight(graph,edge,t);
}
function trafficRed(index,now=0){
  return (Math.floor((Math.max(0,now)+(index%2)*12000)/12000)%2)===0;
}
function trafficAspect(graph,x,z,now,range=13){
  if(!graph?.signals)return null;
  let best=-1,distance=range;
  for(let i=0;i<graph.signals.length;i++){
    const s=graph.signals[i],d=Math.hypot(s.x-x,s.z-z);
    if(d<distance){best=i;distance=d;}
  }
  if(best<0)return null;
  return {index:best,red:trafficRed(best,now),distance};
}
function applySignalRules(car,graph,now){
  if(!graph?.signals?.length)return false;
  const signal=trafficAspect(graph,car.x,car.z,now,9);
  if(!signal){car._signalInside=-1;car.signalAspect='none';return false;}
  car.signalAspect=signal.red?'red':'green';
  if(car._signalInside===signal.index)return false;
  car._signalInside=signal.index;
  if(signal.red&&Math.abs(car.speed||0)>4 &&
    now-(car._lastSignalViolation||-10000)>3000){
    car.signalViolations=(car.signalViolations||0)+1;
    car._lastSignalViolation=now;
    // Arcade penalty only: actual Sofia traffic-light timing/approach is unknown.
    car.heat=clamp((car.heat||0)+.10,0,5);
    return true;
  }
  return false;
}
function chooseNext(scene,npc){
  const roads=scene.adjacent[npc.to].filter(e=>e.to!==npc.from);
  const candidates=roads.length?roads:scene.adjacent[npc.to];
  if(!candidates.length)return false;
  const p=scene.graph.nodes[npc.to],a=scene.graph.nodes[npc.from];
  const vx=p.x-a.x,vz=p.z-a.z,mag=Math.hypot(vx,vz)||1;
  let best=null,score=-Infinity;
  for(const c of candidates){
    const target=scene.graph.nodes[c.to];
    const dx=target.x-p.x,dz=target.z-p.z,L=Math.hypot(dx,dz)||1;
    const alignment=(vx*dx+vz*dz)/(mag*L);
    const tie=((c.to*17+npc.seed*31)%23)*.001;
    const val=alignment+tie;
    if(val>score){score=val;best=c;}
  }
  const old=npc.to;
  npc.from=old;npc.to=best.to;
  npc.edgeIndex=best.edge;npc.progress=0;
  return true;
}
function createCityTraffic(graph,count=6){
  const scene=prepare(graph);
  if(!scene)return[];
  const path=graph.route?.nodeIds||[];
  if(path.length<4)return[];
  const cars=[];
  for(let i=0;i<Math.min(8,count);i++){
    const idx=clamp(Math.floor((i+1)*path.length/(count+2)),1,path.length-2);
    const from=path[idx],to=path[idx+1];
    const outgoing=scene.adjacent[from].find(x=>x.to===to);
    if(!outgoing)continue;
    const p=graph.nodes[from],q=graph.nodes[to];
    cars.push({id:'osm-traffic-'+i,kind:'traffic',seed:i+1,
      from,to,edgeIndex:outgoing.edge,progress:.1,
      x:p.x+(q.x-p.x)*.1,z:p.z+(q.z-p.z)*.1,
      yaw:Math.atan2(q.x-p.x,q.z-p.z),speed:8+i*.65,
      cruise:8+i*.65,color:0x8497a6,roadY:0});
  }
  return cars;
}
function stepCityTraffic(npc,dt,graph,now){
  const scene=prepare(graph);
  if(!scene)return;
  dt=clamp(dt,0,.07);
  let edge=graph.edges[npc.edgeIndex];
  if(!edge)return;
  const next=graph.nodes[npc.to],current=graph.nodes[npc.from];
  if(!next||!current)return;
  const approachingSignal=scene.signalByNode.has(npc.to) &&
    (1-npc.progress)*edge.length<Math.max(9,npc.speed*1.6);
  const signal=(graph.signals||[]).findIndex(s=>
    Math.hypot(s.x-next.x,s.z-next.z)<9);
  const stop=approachingSignal&&signal>=0&&trafficRed(signal,now);
  const target=stop?0:npc.cruise;
  npc.speed=clamp(npc.speed+(target-npc.speed)*Math.min(1,dt*3),0,npc.cruise);
  let travel=npc.speed*dt,steps=0;
  while(travel>1e-7&&steps++<5){
    edge=graph.edges[npc.edgeIndex];
    const a=graph.nodes[npc.from],b=graph.nodes[npc.to];
    const L=Math.max(.1,Math.hypot(a.x-b.x,a.z-b.z));
    const remain=(1-npc.progress)*L;
    if(stop&&remain<=4){
      npc.progress=Math.min(npc.progress,(L-4)/L);npc.speed=0;break;
    }
    if(travel<remain){npc.progress+=travel/L;travel=0;}
    else{travel-=remain;if(!chooseNext(scene,npc)){npc.speed=0;break;}}
  }
  const a=graph.nodes[npc.from],b=graph.nodes[npc.to];
  const t=clamp(npc.progress,0,1);
  npc.x=a.x+(b.x-a.x)*t;npc.z=a.z+(b.z-a.z)*t;
  npc.yaw=Math.atan2(b.x-a.x,b.z-a.z);
  npc.roadY=edgeHeight(graph,graph.edges[npc.edgeIndex],t);
}
module.exports={prepare,pointInPolygon,nearestBoundary,collidingBuildings,
  resolveBuildings,edgeHeight,roadHeightAt,trafficRed,trafficAspect,
  applySignalRules,createCityTraffic,stepCityTraffic};
