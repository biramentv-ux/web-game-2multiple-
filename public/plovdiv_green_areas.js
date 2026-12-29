/* Verified OSM simple green area ways; visual-only terrain overlay, no routing or collision. */
import * as THREE from '/vendor/three.module.js';
import {PLOVDIV_GREEN_AREAS} from '/plovdiv_green_areas_data.js';
const ORIGIN={lat:42.1438,lon:24.7495};
const LIMITS={low:2048,medium:4096,high:8192,ultra:12288};
const LIFTS={park:.015,grass:.012}; // Below existing .032 shoulder and .063 road.
const COLORS={park:0x527b44,grass:0x67854c};
export function clipConvexToCell(poly,cell){
 const [ix,iz]=cell.split(':').map(Number),x=ix*512,z=iz*512;
 for(const signed of [p=>p[0]-x,p=>x+512-p[0],p=>p[1]-z,p=>z+512-p[1]]){
  if(!poly.length)break;
  const out=[];let a=poly.at(-1),da=signed(a);
  for(const b of poly){
   const db=signed(b);
   if((da>=0)!==(db>=0)){
    const t=da/(da-db);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
   }
   if(db>=0)out.push(b);
   a=b;da=db;
  }
  poly=out;
 }
 return poly;
}
const signedArea=poly=>poly.reduce((n,a,i)=>n+a[0]*poly[(i+1)%poly.length][1]-a[1]*poly[(i+1)%poly.length][0],0)/2;
export function createPlovdivGreenAreas(tile,drape,{quality='medium',mobile=false}={}){
 if(tile?.city!=='Plovdiv'||tile.realOsm!==true||tile.origin?.lat!==ORIGIN.lat||tile.origin?.lon!==ORIGIN.lon||
   !/^(-?\d+):(-?\d+)$/.test(String(tile.cell))||typeof drape!=='function')return null;
 const ids=PLOVDIV_GREEN_AREAS.tiles[tile.cell]??[],positions=[],colors=[],accepted=[];
 const cap=mobile?LIMITS.low:(LIMITS[quality]??LIMITS.medium);
 for(const id of ids.slice().sort((a,b)=>(PLOVDIV_GREEN_AREAS.areas[a].kind==='park'?0:1)-(PLOVDIV_GREEN_AREAS.areas[b].kind==='park'?0:1)||Number(a)-Number(b))){
  const {ring,faces,kind}=PLOVDIV_GREEN_AREAS.areas[id],part=[];
  for(const indices of faces){
   const polygon=clipConvexToCell(indices.map(i=>ring[i]),tile.cell);
   if(polygon.length<3||Math.abs(signedArea(polygon))<1e-8)continue;
   const draped=drape(tile,polygon,LIFTS[kind]);
   if(!Array.isArray(draped)||draped.length%3||draped.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)))continue;
   if(positions.length/9+part.length/3+draped.length/3>cap){part.length=0;break;}
   part.push(...draped);
  }
  if(!part.length)continue;
  const color=new THREE.Color(COLORS[kind]);
  const nuanced=!mobile&&(quality==='high'||quality==='ultra');
  for(const p of part){
   positions.push(...p);
   // Use actual Float32 rendered world coordinates so shared edges have matching same-kind colour.
   const x=Math.fround(p[0]),z=Math.fround(p[2]);
   const tone=nuanced?1+.045*Math.sin(x*.039+z*.017)+.025*Math.cos(x*.013-z*.031):1;
   colors.push(color.r*tone,color.g*tone,color.b*tone);
  }
  accepted.push({id,kind,triangles:part.length/3});
 }
 if(!positions.length)return null;
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.98}));
 mesh.receiveShadow=true;mesh.name='Plovdiv OSM green areas / terrain-draped visual-only';
 mesh.userData.osmGreenAreas={areas:accepted,triangles:positions.length/9,sourceSha256:PLOVDIV_GREEN_AREAS.sourceSha256,license:PLOVDIV_GREEN_AREAS.license};
 return mesh;
}
