/* Source-pinned Maritsa water boundary overlay, visual only (not measured water level).
 * Every polygon derives from a complete OSM multipolygon and its actual holes.
 */
import * as THREE from '/vendor/three.module.js';
import {PLOVDIV_MARITSA} from '/plovdiv_maritsa_data.js';
import {clipConvexToCell} from '/plovdiv_green_areas.js';
const ORIGIN={lat:42.1438,lon:24.7495};
const LIMITS={low:2048,medium:4096,high:8192,ultra:12288};
const LIFT=.022; // Above green overlay, below existing .032 shoulder/.063 road.
const project=(lat,lon)=>[(lon-ORIGIN.lon)*Math.PI/180*6378137*Math.cos(ORIGIN.lat*Math.PI/180),(lat-ORIGIN.lat)*Math.PI/180*6378137].map(n=>Number(n.toFixed(3)));
const [minX,minZ]=project(42.095,24.670),[maxX,maxZ]=project(42.185,24.865);
const area=p=>p.reduce((n,a,i)=>n+a[0]*p[(i+1)%p.length][1]-a[1]*p[(i+1)%p.length][0],0)/2;
function clip(poly,signed){
 if(!poly.length)return [];
 const out=[];let a=poly.at(-1),da=signed(a);
 for(const b of poly){
  const db=signed(b);
  if((da>=0)!==(db>=0)){
   const t=da/(da-db);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
  }
  if(db>=0)out.push(b);
  a=b;da=db;
 }
 return out;
}
const usable=p=>p.length>=3&&Math.abs(area(p))>1e-8;
export function clipMaritsaTriangle(triangle,cell){
 let poly=clipConvexToCell(triangle,cell);
 for(const fn of [p=>p[0]-minX,p=>maxX-p[0],p=>p[1]-minZ,p=>maxZ-p[1]])poly=clip(poly,fn);
 return usable(poly)?poly:[];
}
// The bridge roadbed is unsurveyed, so suppress water visualization within
// its real OSM segment corridor rather than painting the DSM bridge elevation.
export function bridgeCorridor(edge){
 if(!Array.isArray(edge)||edge.length<7)return null;
 const [ax,az,bx,bz,width,layer,flag]=edge;
 if(![ax,az,bx,bz,width,layer,flag].every(Number.isFinite)||width<=0||!(flag===1||layer>0))return null;
 const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);if(len<.02)return null;
 const ux=dx/len,uz=dz/len,r=Math.min(width/2,8)+.85;
 const along=p=>(p[0]-ax)*ux+(p[1]-az)*uz,side=p=>(p[0]-ax)*uz-(p[1]-az)*ux;
 return [p=>along(p)+r,p=>len+r-along(p),p=>side(p)+r,p=>r-side(p)];
}
export function subtractBridgeCorridor(poly,planes){
 if(!planes)return [poly];
 let overlap=poly;for(const fn of planes){overlap=clip(overlap,fn);if(!usable(overlap))return [poly];}
 let inside=poly;const outside=[];
 for(const fn of planes){
  const piece=clip(inside,p=>-fn(p));if(usable(piece))outside.push(piece);
  inside=clip(inside,fn);if(!usable(inside))break;
 }
 return outside;
}
// Static periodic, procedural micro-normal detail. This is a visual approximation,
// not measured current, waves or hydrology. One 64 KiB base map is shared by
// every desktop High/Ultra water tile; fallback modes never allocate it.
let rippleNormal;
function maritsaRippleNormal(){
 if(rippleNormal)return rippleNormal;
 const size=128,data=new Uint8Array(size*size*4),tau=Math.PI*2;
 const waves=[[3,5,.16,.3],[7,-2,.10,1.9],[11,9,.06,-.8]].map(([x,y,a,p])=>[x,y,a*x/Math.hypot(x,y),a*y/Math.hypot(x,y),p]);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size,v=(y+.5)/size;let dx=0,dy=0;
  for(const [fx,fy,ax,ay,p] of waves){const w=Math.cos(tau*(fx*u+fy*v)+p);dx+=ax*w;dy+=ay*w;}
  const n=1/Math.hypot(dx,dy,1),i=4*(y*size+x);
  data[i]=Math.round(127.5*(1-dx*n));data[i+1]=Math.round(127.5*(1-dy*n));data[i+2]=Math.round(127.5*(1+n));data[i+3]=255;
 }
 const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
 texture.colorSpace=THREE.NoColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;
 texture.anisotropy=4;texture.needsUpdate=true;texture.userData.sharedSofiaTexture=true;
 rippleNormal=texture;return texture;
}
export function createPlovdivMaritsa(tile,drape,{quality='medium',mobile=false}={}){
 if(tile?.city!=='Plovdiv'||tile.realOsm!==true||tile.origin?.lat!==ORIGIN.lat||tile.origin?.lon!==ORIGIN.lon||
   !/^(-?\d+):(-?\d+)$/.test(String(tile.cell))||!Array.isArray(tile.edges)||typeof drape!=='function')return null;
 const refs=PLOVDIV_MARITSA.tiles[tile.cell]??[],positions=[],drawn=[];
 const cap=mobile?LIMITS.low:(LIMITS[quality]??LIMITS.medium);
 const bridges=tile.edges.map(bridgeCorridor).filter(Boolean);
 // Fail closed rather than approximate in an unexpectedly dense bridge cell.
 if(bridges.length>128)return null;
 for(const [id,index] of refs){
  const poly=PLOVDIV_MARITSA.areas[id].polys[index],ring=poly.rings.flatMap(r=>r.ring),part=[];
  for(const indices of poly.faces){
   const initial=clipMaritsaTriangle(indices.map(i=>ring[i]),tile.cell);if(!initial.length)continue;
   let pieces=[initial];
   for(const planes of bridges){
    pieces=pieces.flatMap(p=>subtractBridgeCorridor(p,planes));
    if(pieces.length>128){pieces=[];break;}
   }
   for(const piece of pieces){
    const draped=drape(tile,piece,LIFT);
    if(!Array.isArray(draped)||draped.length%3||draped.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)))continue;
    if(positions.length/9+part.length/3+draped.length/3>cap)return null;
    part.push(...draped);
   }
  }
  if(!part.length)continue;
  for(const p of part)positions.push(...p);
  drawn.push({id,index,triangles:part.length/3});
 }
 if(!positions.length)return null;
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const material=new THREE.MeshStandardMaterial({color:0x396f87,roughness:.36,metalness:.08});
 if(!mobile&&(quality==='high'||quality==='ultra')){
  // Base UVs on actual rendered Float32 world coordinates for continuous
  // sampling at shared cell boundaries, independent of clipping/triangulation.
  const pos=geometry.getAttribute('position'),uv=new Float32Array(pos.count*2);
  for(let i=0;i<pos.count;i++){uv[i*2]=pos.getX(i)/16;uv[i*2+1]=pos.getZ(i)/16;}
  geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  material.normalMap=maritsaRippleNormal();
  const strength=quality==='ultra'?.18:.12;material.normalScale.set(strength,strength);
 }
 const mesh=new THREE.Mesh(geometry,material);
 mesh.name='Maritsa verified OSM riverbank / terrain-draped visual-only';
 mesh.receiveShadow=true;mesh.userData.osmMaritsa={polys:drawn,triangles:positions.length/9,sourceSha256:PLOVDIV_MARITSA.sourceSha256,license:PLOVDIV_MARITSA.license};
 return mesh;
}
