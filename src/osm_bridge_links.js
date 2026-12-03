'use strict';
/** Map independently tagged OSM bridge lines to the matching OSM road segments.
 * Real-source geometry only. No fictional bridge positions or elevations.
 */
function distanceToSegment(p,a,b){
  const dx=b.x-a.x,dz=b.z-a.z,L=dx*dx+dz*dz;
  const t=L>1e-8?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/L)):0;
  return Math.hypot(p.x-(a.x+dx*t),p.z-(a.z+dz*t));
}
function tagBridgeEdges(graph){
  if(!graph||!Array.isArray(graph.edges)||!Array.isArray(graph.bridges))return 0;
  const segments=[];
  for(const bridge of graph.bridges){
    for(let i=1;i<(bridge.points||[]).length;i++){
      const a=bridge.points[i-1],b=bridge.points[i];
      if(!Number.isFinite(a.x)||!Number.isFinite(a.z)||
         !Number.isFinite(b.x)||!Number.isFinite(b.z))continue;
      const len=Math.hypot(b.x-a.x,b.z-a.z);
      if(len<.6)continue;
      segments.push({a,b,len,layer:Math.max(1,Math.min(2,Math.abs(Number(bridge.layer)||1)))});
    }
  }
  let tagged=0;
  for(const edge of graph.edges){
    if(edge.bridge){tagged++;continue;}
    const a=graph.nodes[edge.a],b=graph.nodes[edge.b];
    if(!a||!b)continue;
    const length=Math.hypot(a.x-b.x,a.z-b.z);
    if(length<.5)continue;
    const mid={x:(a.x+b.x)/2,z:(a.z+b.z)/2};
    for(const segment of segments){
      // Geometry on the same road, not just another underpass crossing.
      const similarity=Math.abs(((b.x-a.x)*(segment.b.x-segment.a.x)+
        (b.z-a.z)*(segment.b.z-segment.a.z))/(length*segment.len));
      if(similarity<.98)continue;
      if(distanceToSegment(mid,segment.a,segment.b)>1.3)continue;
      if(distanceToSegment(a,segment.a,segment.b)>2.0||
         distanceToSegment(b,segment.a,segment.b)>2.0)continue;
      edge.bridge=true;edge.layer=segment.layer;tagged++;break;
    }
  }
  return tagged;
}
module.exports={tagBridgeEdges,distanceToSegment};
