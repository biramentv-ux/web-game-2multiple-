/* Verified Plovdiv OSM landmark anchors; neutral original illustrative models,
 * not scans, portraits, real dimensions, inscriptions or surveyed orientations.
 */
import * as THREE from '/vendor/three.module.js';
import {PLOVDIV_LANDMARKS} from '/plovdiv_landmarks_data.js';
const ORIGIN={lat:42.1438,lon:24.7495};
const LIMITS={low:4,medium:8,high:12,ultra:16};
const RADII={statue:.75,bust:.60,sculpture:1,obelisk:.75,stone:.80,monument:.95};
const ORDER=['monument','obelisk','statue','bust','sculpture','stone'];
export const LANDMARK_TRIANGLE_CAP=3072;
function pointSegment(x,z,a,b,c,d){
 const dx=c-a,dz=d-b,den=dx*dx+dz*dz;
 const t=den>0?Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/den)):0;
 return Math.hypot(x-a-dx*t,z-b-dz*t);
}
export function overlapsRoad(x,z,radius,edges){
 for(const e of edges){
  if(!Array.isArray(e)||e.length<7)continue;
  const [a,b,c,d,width,layer,flag]=e;
  if(![a,b,c,d,width,layer,flag].every(Number.isFinite)||width<=0)continue;
  if(pointSegment(x,z,a,b,c,d)<Math.min(width/2,8)+radius+.15)return true;
 }
 return false;
}
export function overlapsBuilding(x,z,radius,buildings){
 for(const b of buildings){
  const ring=b?.outline;if(!Array.isArray(ring)||ring.length<3||ring.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))continue;
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [ax,az]=ring[i],[bx,bz]=ring[j];
   if(pointSegment(x,z,ax,az,bx,bz)<radius+.15)return true;
   if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
  }
  if(inside)return true;
 }
 return false;
}
export function landmarkPlacements(tile,height,{quality='medium',mobile=false}={}){
 if(tile?.city!=='Plovdiv'||tile.realOsm!==true||tile.origin?.lat!==ORIGIN.lat||tile.origin?.lon!==ORIGIN.lon||
   !Array.isArray(tile.edges)||typeof height!=='function'||!/^(-?\d+):(-?\d+)$/.test(String(tile.cell)))return [];
 const limit=mobile?LIMITS.low:(LIMITS[quality]??LIMITS.medium),[ix,iz]=tile.cell.split(':').map(Number);
 const byKind=new Map(ORDER.map(k=>[k,[]])),buildings=tile.streetscape?.buildings??[];
 for(const item of PLOVDIV_LANDMARKS.tiles[tile.cell]??[]){
  const [x,z]=item.v??[],kind=item.kind,radius=RADII[kind];
  if(![x,z,radius].every(Number.isFinite)||x<ix*512||x>=(ix+1)*512||z<iz*512||z>=(iz+1)*512||
   overlapsRoad(x,z,radius,tile.edges)||overlapsBuilding(x,z,radius,buildings))continue;
  const y=height(x,z);if(!Number.isFinite(y))continue;
  byKind.get(kind).push({id:item.id,kind,x,y,z});
 }
 const out=[];
 for(let i=0;out.length<limit;i++){
  let found=false;for(const k of ORDER){const v=byKind.get(k)[i];if(v){found=true;out.push(v);if(out.length===limit)break;}}
  if(!found)break;
 }
 return out;
}
const stone=0x9b9b91,baseStone=0x767a75,bronze=0x67684f;
const box=(x,y,z,sx,sy,sz,color)=>({shape:'box',x,y,z,sx,sy,sz,color});
const cyl=(x,y,z,sx,sy,sz,color)=>({shape:'cyl',x,y,z,sx,sy,sz,color});
const taper=(x,y,z,sx,sy,sz,color)=>({shape:'taper',x,y,z,sx,sy,sz,color});
const ico=(x,y,z,sx,sy,sz,color)=>({shape:'ico',x,y,z,sx,sy,sz,color});
function parts(kind){
 // Distinct representative silhouettes; no named person's likeness or copied sculpture.
 switch(kind){
  case 'statue':return [box(0,.15,0,1.05,.30,1.05,baseStone),box(0,.49,0,.78,.38,.78,stone),
   box(-.12,.96,0,.18,.56,.25,bronze),box(.12,.96,0,.18,.56,.25,bronze),
   taper(0,1.53,0,.55,.62,.34,bronze),ico(0,2.00,0,.31,.36,.31,bronze)];
  case 'bust':return [box(0,.11,0,.82,.22,.82,baseStone),box(0,.56,0,.55,.68,.55,stone),
   taper(0,1.07,0,.65,.34,.36,bronze),cyl(0,1.28,0,.19,.16,.19,bronze),ico(0,1.50,0,.32,.40,.32,bronze)];
  case 'sculpture':return [box(0,.12,0,1.25,.24,1.25,baseStone),
   ico(0,.70,0,.90,.96,.80,bronze),ico(.16,1.36,-.10,.60,.70,.54,stone)];
  case 'obelisk':return [box(0,.16,0,1.00,.32,1.00,baseStone),box(0,.41,0,.74,.18,.74,stone),
   taper(0,1.48,0,.52,1.96,.52,stone),taper(0,2.56,0,.30,.22,.30,baseStone)];
  case 'stone':return [box(0,.10,0,.98,.20,.82,baseStone),ico(0,.67,0,1.05,1.10,.76,stone)];
  case 'monument':return [box(0,.16,0,1.32,.32,1.32,baseStone),box(0,.43,0,1.07,.22,1.07,stone),
   box(0,.94,0,.75,.80,.62,stone),box(0,1.39,0,.88,.10,.75,baseStone)];
  default:return [];
 }
}
function yaw(id){let h=2166136261;for(const ch of id)h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;return(h%360)*Math.PI/180;}
export function createPlovdivLandmarks(tile,height,options={}){
 const placements=landmarkPlacements(tile,height,options);if(!placements.length)return null;
 const templates={box:new THREE.BoxGeometry(1,1,1),cyl:new THREE.CylinderGeometry(.5,.5,1,8,1),
  taper:new THREE.CylinderGeometry(.28,.5,1,4,1),ico:new THREE.IcosahedronGeometry(.5,0)};
 for(const k of Object.keys(templates))if(templates[k].index){const raw=templates[k];templates[k]=raw.toNonIndexed();raw.dispose();}
 const positions=[],colors=[],accepted=[];let triangles=0;
 try{for(const entry of placements){
  const list=parts(entry.kind),count=list.reduce((n,p)=>n+templates[p.shape].attributes.position.count/3,0);
  if(triangles+count>LANDMARK_TRIANGLE_CAP)break;
  const angle=yaw(entry.id),c=Math.cos(angle),s=Math.sin(angle);
  for(const p of list){const a=templates[p.shape].attributes.position,color=new THREE.Color(p.color);
   for(let i=0;i<a.count;i++){const x=p.x+a.getX(i)*p.sx,z=p.z+a.getZ(i)*p.sz;
    positions.push(entry.x+c*x+s*z,entry.y+p.y+a.getY(i)*p.sy,entry.z-s*x+c*z);
    colors.push(color.r,color.g,color.b);
   }
  }
  triangles+=count;accepted.push(entry);
 }}finally{for(const geo of Object.values(templates))geo.dispose();}
 if(!positions.length)return null;
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:.08}));
 mesh.name='Plovdiv OSM landmark anchors / original illustrative silhouettes';
 mesh.userData.osmLandmarks={count:accepted.length,triangles,positions:accepted,sourceSha256:PLOVDIV_LANDMARKS.sourceSha256,license:PLOVDIV_LANDMARKS.license};
 return mesh;
}
