/* Only stops explicitly tagged shelter=yes in the same pinned OSM source.
 * The roof/post assembly is an original generic shelter, not a surveyed model.
 * Never create a new stop or replace/remove its existing mapped bus-stop post.
 */
import * as THREE from '/vendor/three.module.js';
import {PLOVDIV_SHELTERS} from '/plovdiv_shelters_data.js';
import {overlapsRoad,overlapsBuilding} from '/plovdiv_landmarks.js';
const ORIGIN={lat:42.1438,lon:24.7495};
const RADIUS=1.20,LIMITS={high:12,ultra:20};
export const SHELTER_TRIANGLE_CAP=1200;
function nearestRoadYaw(x,z,edges){
 let best=Infinity,yaw=null;
 for(const e of edges){
  if(!Array.isArray(e)||e.length<7)continue;
  const [a,b,c,d,w,layer,flag]=e;
  if(![a,b,c,d,w,layer,flag].every(Number.isFinite)||w<=0||layer!==0||flag!==0)continue;
  let dx=c-a,dz=d-b;const len=Math.hypot(dx,dz);if(len<.02)continue;
  const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(len*len)));
  const dist=Math.hypot(x-a-dx*t,z-b-dz*t);
  if(dist>=best)continue;
  if(dx<0||(dx===0&&dz<0)){dx=-dx;dz=-dz;}
  best=dist;yaw=Math.atan2(-dz,dx);
 }
 return best<=30?yaw:null;
}
export function shelterPlacements(tile,height,visibleMapped,{quality='medium',mobile=false}={}){
 const limit=!mobile&&LIMITS[quality];
 if(!limit||tile?.city!=='Plovdiv'||tile.realOsm!==true||tile.origin?.lat!==ORIGIN.lat||tile.origin?.lon!==ORIGIN.lon||
   !Array.isArray(tile.edges)||typeof height!=='function'||!Array.isArray(visibleMapped)||!/^(-?\d+):(-?\d+)$/.test(String(tile.cell)))return [];
 const source=new Map((PLOVDIV_SHELTERS.tiles[tile.cell]??[]).map(n=>[n.id,n]));
 const buildings=tile.streetscape?.buildings??[],out=[],seen=new Set();
 for(const post of visibleMapped){
  if(post.kind!=='bus_stop'||seen.has(post.id))continue;
  const node=source.get(post.id);if(!node)continue;
  const [x,z]=node.v;
  if(post.x!==x||post.z!==z||overlapsRoad(x,z,RADIUS,tile.edges)||overlapsBuilding(x,z,RADIUS,buildings))continue;
  const y=height(x,z),yaw=nearestRoadYaw(x,z,tile.edges);
  if(!Number.isFinite(y)||y!==post.y||!Number.isFinite(yaw))continue;
  out.push({id:node.id,x,y,z,yaw});seen.add(node.id);
  if(out.length>=limit)break;
 }
 return out;
}
// Generic compact open shelter: single roof and four supports. No assumed
// glass, bench, advertisements, timetables, operator branding or street signs.
const PARTS=[
 {x:0,y:2.51,z:0,sx:2.10,sy:.12,sz:.86,color:0x546a70},
 ...[-.94,.94].flatMap(x=>[-.33,.33].map(z=>({x,y:1.225,z,sx:.07,sy:2.45,sz:.07,color:0x6d7778})))
];
export function createPlovdivShelters(tile,height,visibleMapped,options={}){
 const placements=shelterPlacements(tile,height,visibleMapped,options);if(!placements.length)return null;
 const raw=new THREE.BoxGeometry(1,1,1),box=raw.toNonIndexed();raw.dispose();
 const positions=[],colors=[],accepted=[];let triangles=0;
 try{const a=box.attributes.position,count=PARTS.length*a.count/3;
  for(const entry of placements){
   if(triangles+count>SHELTER_TRIANGLE_CAP)break;
   const c=Math.cos(entry.yaw),s=Math.sin(entry.yaw);
   for(const [partIndex,p] of PARTS.entries()){const color=new THREE.Color(p.color),roofTop=partIndex===0?new THREE.Color(0x72878c):color;
    for(let i=0;i<a.count;i++){const x=p.x+a.getX(i)*p.sx,z=p.z+a.getZ(i)*p.sz;
     let y=entry.y+p.y+a.getY(i)*p.sy;
     // A shallow original canopy slope with a contrasting upper surface.
     // Only upper roof vertices move; the underside/supports/footprint stay fixed.
     if(partIndex===0&&a.getY(i)>0)y-=.06*(a.getZ(i)+.5);
     const faceColor=partIndex===0&&box.attributes.normal.getY(i)>.5?roofTop:color;
     positions.push(entry.x+c*x+s*z,y,entry.z-s*x+c*z);
     colors.push(faceColor.r,faceColor.g,faceColor.b);
    }
   }
   triangles+=count;accepted.push(entry);
  }
 }finally{box.dispose();}
 if(!positions.length)return null;
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.80,metalness:.16}));
 mesh.name='Plovdiv OSM stop shelter=yes / original illustrative canopy';
 mesh.userData.osmShelters={count:accepted.length,triangles,positions:accepted,sourceSha256:PLOVDIV_SHELTERS.sourceSha256,license:PLOVDIV_SHELTERS.license};
 return mesh;
}
