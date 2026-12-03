'use strict';
// A 3D collision QUERY primitive, not an installed physics solver. Production
// surfaces must come from measured and licensed deck/terrain mesh data. A 2D
// bridge tag cannot yield a safe deck elevation or clearance.
const {wheelMount,WHEELS}=require('../suspension');
function downRayAt(x,y,z,triangles,maxDistance=50){
  if(![x,y,z,maxDistance].every(Number.isFinite)||maxDistance<0)return null;
  let hit=null;
  for(const tri of triangles){
    if(!Array.isArray(tri.vertices)||tri.vertices.length!==3)continue;
    const [a,b,c]=tri.vertices;
    const ax=a[0],az=a[2],bx=b[0],bz=b[2],cx=c[0],cz=c[2];
    const den=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
    if(Math.abs(den)<1e-9)continue;
    const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/den;
    const v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/den;
    const w=1-u-v;
    if(u< -1e-8||v< -1e-8||w< -1e-8)continue;
    const h=u*a[1]+v*b[1]+w*c[1];
    const distance=y-h;
    if(distance<0||distance>maxDistance)continue;
    if(hit===null||distance<hit.distance)hit={distance,y:h,
      material:tri.material||'unknown',source:tri.source||'unknown'};
  }
  return hit;
}
function fourWheelRays(vehicle,triangles,maxDistance=3){
  return WHEELS.map(w=>{
    const mount=wheelMount(vehicle,w);
    const hit=downRayAt(mount.x,mount.y,mount.z,triangles,maxDistance);
    return {wheel:w.id,mount,hit};
  });
}
function polygonPrismOverlap(car,obstacle){
  // Oriented 2D car footprint extruded between explicit Y bounds. The barrier
  // has an actual polygon and surveyed or otherwise validated vertical limits.
  const {x,z,y,yaw=0,length=4.5,width=1.8,height=1.5}=car;
  if(!Number.isFinite(obstacle.bottom)||!Number.isFinite(obstacle.top)||
      !Array.isArray(obstacle.polygon)||obstacle.polygon.length<3)return false;
  if(y+height/2<obstacle.bottom||y-height/2>obstacle.top)return false;
  const s=Math.sin(yaw),c=Math.cos(yaw);
  const local=[[-width/2,-length/2],[width/2,-length/2],
    [width/2,length/2],[-width/2,length/2]];
  const carPoly=local.map(([lx,lz])=>[x+c*lx+s*lz,z-s*lx+c*lz]);
  const polys=[carPoly,obstacle.polygon];
  for(const poly of polys)for(let i=0;i<poly.length;i++){
    const p=poly[i],q=poly[(i+1)%poly.length],ax=-(q[1]-p[1]),az=q[0]-p[0];
    const project=list=>list.map(([px,pz])=>px*ax+pz*az);
    const aa=project(carPoly),bb=project(obstacle.polygon);
    if(Math.max(...aa)<Math.min(...bb)||Math.max(...bb)<Math.min(...aa))return false;
  }
  return true;
}
module.exports={downRayAt,fourWheelRays,polygonPrismOverlap};
