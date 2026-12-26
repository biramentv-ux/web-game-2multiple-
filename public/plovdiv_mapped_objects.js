/* Authentic OSM locations; original illustrative meshes, NOT surveys. One merged
 * visual-only draw per cell. Never writes physics or road data. */
import * as THREE from '/vendor/three.module.js';
import {PLOVDIV_MAPPED_OBJECTS} from '/plovdiv_mapped_objects_data.js';
const LIMITS={low:12,medium:24,high:48,ultra:64};
const RADII={bench:1.10,waste_basket:.4,bicycle_parking:1,drinking_water:.4,fountain:1.4,bus_stop:.35};
const ORDER=['bus_stop','fountain','drinking_water','bicycle_parking','bench','waste_basket'];
const ORIGIN={lat:42.1438,lon:24.7495};
export const PLOVDIV_OBJECT_TRIANGLE_CAP=6144;
function onRoad(x,z,radius,edges){
 for(const row of edges){
  if(!Array.isArray(row)||row.length<7)continue;
  const [a,b,c,d,width,layer,flag]=row;
  if(![a,b,c,d,width,layer,flag].every(Number.isFinite)||width<=0||layer!==0||flag!==0)continue;
  const dx=c-a,dz=d-b,den=dx*dx+dz*dz;if(den<1e-8)continue;
  const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/den));
  if(Math.hypot(x-a-dx*t,z-b-dz*t)<Math.min(width/2,8)+radius+.15)return true;
 }
 return false;
}
export function mappedObjectPlacements(tile,height,{quality='medium',mobile=false}={}){
 if(tile?.city!=='Plovdiv'||tile.realOsm!==true||tile.origin?.lat!==ORIGIN.lat||tile.origin?.lon!==ORIGIN.lon||
  !Array.isArray(tile.edges)||typeof height!=='function'||!/^(-?\d+):(-?\d+)$/.test(String(tile.cell)))return [];
 const limit=mobile?LIMITS.low:(LIMITS[quality]??LIMITS.medium),[ix,iz]=tile.cell.split(':').map(Number);
 const source=PLOVDIV_MAPPED_OBJECTS.tiles[tile.cell]??[],byKind=new Map(ORDER.map(k=>[k,[]]));
 for(const entry of source){
  const [x,z]=entry.v??[],kind=entry.kind;if(![x,z].every(Number.isFinite)||!byKind.has(kind)||
   x<ix*512||x>=(ix+1)*512||z<iz*512||z>=(iz+1)*512||onRoad(x,z,RADII[kind],tile.edges))continue;
  const y=height(x,z);if(!Number.isFinite(y))continue;
  byKind.get(kind).push({id:entry.id,kind,x,y,z});
 }
 // Interleave kinds so bench-rich squares cannot consume every budget slot.
 const out=[];for(let i=0;out.length<limit;i++){
  let found=false;for(const k of ORDER){const entry=byKind.get(k)[i];if(entry){found=true;out.push(entry);if(out.length===limit)break;}}
  if(!found)break;
 }
 return out;
}
// Templates use original visual geometry, no external assets. Local Y=ground,
// X/Z centered on the unmodified node; orientation and dimensions illustrative.
function parts(kind){
 const wood=0x875d3e,metal=0x535e64,stone=0xb3ada0,blue=0x377fa2,green=0x527761;
 const box=(x,y,z,sx,sy,sz,color)=>({shape:'box',x,y,z,sx,sy,sz,color});
 const cyl=(x,y,z,sx,sy,sz,color)=>({shape:'cyl',x,y,z,sx,sy,sz,color});
 switch(kind){
  case 'bench':return [box(0,.47,0,1.65,.10,.46,wood),box(0,.83,-.20,1.65,.32,.09,wood),box(-.63,.19,0,.13,.38,.42,metal),box(.63,.19,0,.13,.38,.42,metal),box(-.63,.64,-.20,.09,.46,.09,metal),box(.63,.64,-.20,.09,.46,.09,metal)];
  case 'waste_basket':return [cyl(0,.37,0,.52,.70,.52,green),cyl(0,.74,0,.57,.10,.57,metal),box(0,.81,.0,.32,.035,.15,0x353c3d)];
  case 'bicycle_parking':return [-.50,.50].flatMap(x=>[box(x,.35,-.28,.08,.70,.08,metal),box(x,.35,.28,.08,.70,.08,metal),box(x,.72,0,.08,.08,.64,metal)]);
  case 'drinking_water':return [cyl(0,.39,0,.27,.76,.27,metal),cyl(0,.80,0,.62,.12,.62,stone),box(.14,.92,0,.22,.11,.08,blue)];
  case 'fountain':return [cyl(0,.18,0,2.50,.36,2.50,stone),cyl(0,.37,0,2.22,.025,2.22,blue),cyl(0,.63,0,.34,.50,.34,stone)];
  case 'bus_stop':return [cyl(0,1.08,0,.09,2.16,.09,metal),box(0,2.18,0,.38,.49,.07,blue),box(0,2.18,.042,.25,.19,.015,0xeee9da)];
  default:return [];
 }
}
function yaw(id){let h=2166136261;for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;return (h%360)*Math.PI/180;}
export function createPlovdivMappedObjects(tile,height,options={}){
 const placements=mappedObjectPlacements(tile,height,options);if(!placements.length)return null;
 const rawBox=new THREE.BoxGeometry(1,1,1),rawCyl=new THREE.CylinderGeometry(.5,.5,1,8,1);
 const box=rawBox.toNonIndexed(),cylinder=rawCyl.toNonIndexed();rawBox.dispose();rawCyl.dispose();
 const positions=[],colors=[],accepted=[];let triangles=0;
 try{for(const entry of placements){
  const list=parts(entry.kind),count=list.reduce((n,p)=>n+(p.shape==='box'?box:cylinder).getAttribute('position').count/3,0);
  if(triangles+count>PLOVDIV_OBJECT_TRIANGLE_CAP)break;
  const angle=yaw(entry.id),c=Math.cos(angle),s=Math.sin(angle);
  for(const p of list){const a=(p.shape==='box'?box:cylinder).getAttribute('position'),color=new THREE.Color(p.color);
   for(let i=0;i<a.count;i++){const x=p.x+a.getX(i)*p.sx,z=p.z+a.getZ(i)*p.sz;
    positions.push(entry.x+c*x+s*z,entry.y+p.y+a.getY(i)*p.sy,entry.z-s*x+c*z);
    colors.push(color.r,color.g,color.b);
   }
  }
  triangles+=count;accepted.push(entry);
 }}finally{box.dispose();cylinder.dispose();}
 if(!positions.length)return null;
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86}));
 mesh.name='Plovdiv OSM mapped street furniture / illustrative visual-only meshes';
 mesh.userData.osmMappedProps={count:accepted.length,triangles,sourceSha256:PLOVDIV_MAPPED_OBJECTS.sourceSha256,
  positions:accepted,license:PLOVDIV_MAPPED_OBJECTS.license};
 return mesh;
}
