'use strict';
/**
 * Streaming precondition validator. Real district routes must physically join
 * through shared OSM streets at real geographic coordinates. Never invent
 * a teleport edge between remote sections of Sofia.
 */
const DEG=180/Math.PI;
function toGeo(graph,node){
  if(!graph?.center||!node)return null;
  const lat=graph.center.lat+node.z/111132;
  const lon=graph.center.lon+node.x/(111320*Math.cos(graph.center.lat/DEG));
  return {lat,lon};
}
function metersBetween(a,b){
  const radians=Math.PI/180;
  const dx=(a.lon-b.lon)*111320*Math.cos((a.lat+b.lat)*.5*radians);
  const dz=(a.lat-b.lat)*111132;
  return Math.hypot(dx,dz);
}
function sharedJunctions(a,b,threshold=3){
  if(!a?.nodes||!b?.nodes)return [];
  const matches=[];
  const bins=new Map(),scale=3/111132;
  for(let i=0;i<b.nodes.length;i++){
    const p=toGeo(b,b.nodes[i]);
    if(!p)continue;
    const k=Math.round(p.lat/scale)+':'+Math.round(p.lon/scale);
    if(!bins.has(k))bins.set(k,[]);
    bins.get(k).push({index:i,...p});
  }
  for(let i=0;i<a.nodes.length;i++){
    const p=toGeo(a,a.nodes[i]);
    if(!p)continue;
    const x=Math.round(p.lat/scale),y=Math.round(p.lon/scale);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      for(const q of bins.get((x+dx)+':'+(y+dy))||[]){
        if(metersBetween(p,q)<threshold){
          matches.push({from:i,to:q.index,meters:Number(metersBetween(p,q).toFixed(2))});
          if(matches.length>=100)return matches;
        }
      }
    }
  }
  return matches;
}
function manifest(sources){
  const sectors=Object.entries(sources).map(([id,source])=>{
    const g=source.getGraph();
    return {id,ready:!!g,center:g?.center||source.CENTER||null,
      bounds:g?.bounds||source.BBOX||null,
      roads:g?.edges?.length||0};
  });
  const links=[];
  for(let i=0;i<sectors.length;i++)for(let j=i+1;j<sectors.length;j++){
    const a=sectors[i],b=sectors[j];
    if(!a.ready||!b.ready||!a.bounds||!b.bounds)continue;
    // Fail closed on disjoint snapshots. Connecting them requires actual
    // intervening OSM tiles with shared road nodes, not a fictional jump.
    if(a.bounds.east<b.bounds.west||b.bounds.east<a.bounds.west||
       a.bounds.north<b.bounds.south||b.bounds.north<a.bounds.south)continue;
    const matches=sharedJunctions(sources[a.id].getGraph(),sources[b.id].getGraph());
    if(matches.length>=2)links.push({from:a.id,to:b.id,sharedNodes:matches.length});
  }
  return {status:'verified-topology-only',sectors,links,
    seamlessReady:links.length>=sectors.filter(x=>x.ready).length-1&&links.length>0,
    limitation:'Districts without connected intermediary OSM street tiles are not seamless.'};
}
module.exports={toGeo,metersBetween,sharedJunctions,manifest};
