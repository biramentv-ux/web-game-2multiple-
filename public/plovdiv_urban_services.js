/* Verified OSM outdoor service anchors; original non-interactive visual props.
 * No operator branding, actual map content, prices, payment or measured likeness.
 */
import * as THREE from '/vendor/three.module.js';
import {PLOVDIV_URBAN_SERVICES} from '/plovdiv_urban_services_data.js';
import {overlapsRoad,overlapsBuilding} from '/plovdiv_landmarks.js';
const ORIGIN={lat:42.1438,lon:24.7495};
const LIMITS={high:12,ultra:20};
const RADII={food_drink:.60,parking_ticket:.35,transit_ticket:.45,information_board:.75,information_map:.75,post_box:.40};
const ORDER=['post_box','information_board','information_map','transit_ticket','parking_ticket','food_drink'];
const EXISTING_RADIUS={bench:1.10,waste_basket:.4,bicycle_parking:1,drinking_water:.4,fountain:1.4,bus_stop:.35,statue:.75,bust:.60,sculpture:1,obelisk:.75,stone:.80,monument:.95};
export const URBAN_SERVICE_TRIANGLE_CAP=2040;
function nearProp(x,z,radius,props){
 return props.some(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&
  Math.hypot(x-p.x,z-p.z)<radius+(RADII[p.kind]??EXISTING_RADIUS[p.kind]??1.20)+.05);
}
export function urbanServicePlacements(tile,height,existing=[],{quality='medium',mobile=false}={}){
 const limit=!mobile&&LIMITS[quality];
 if(!limit||tile?.city!=='Plovdiv'||tile.realOsm!==true||tile.origin?.lat!==ORIGIN.lat||tile.origin?.lon!==ORIGIN.lon||
   !Array.isArray(tile.edges)||typeof height!=='function'||!Array.isArray(existing)||!/^(-?\d+):(-?\d+)$/.test(String(tile.cell)))return [];
 const [ix,iz]=tile.cell.split(':').map(Number),buildings=tile.streetscape?.buildings??[];
 const byKind=new Map(ORDER.map(k=>[k,[]]));
 for(const n of PLOVDIV_URBAN_SERVICES.tiles[tile.cell]??[]){
  const [x,z]=n.v??[],kind=n.kind,r=RADII[kind];
  if(![x,z,r].every(Number.isFinite)||x<ix*512||x>=(ix+1)*512||z<iz*512||z>=(iz+1)*512||
   overlapsRoad(x,z,r,tile.edges)||overlapsBuilding(x,z,r,buildings)||nearProp(x,z,r,existing))continue;
  const y=height(x,z);if(!Number.isFinite(y))continue;
  byKind.get(kind).push({id:n.id,kind,x,y,z});
 }
 const out=[];
 for(let i=0;out.length<limit;i++){
  let found=false;for(const k of ORDER){const v=byKind.get(k)[i];if(v){found=true;if(nearProp(v.x,v.z,RADII[k],out))continue;out.push(v);if(out.length===limit)break;}}
  if(!found)break;
 }
 return out;
}
const box=(x,y,z,sx,sy,sz,color)=>({x,y,z,sx,sy,sz,color});
const gray=0x788385,blue=0x466976,dark=0x333e43,stone=0xb3b6ad,screen=0x344953,panel=0xa7b0a7;
function parts(kind){
 // Neutral illustrative silhouettes, no labels, operators, symbols or readable
 // map content. Approximate dimensions are deliberately compact.
 switch(kind){
  case 'food_drink':return [box(0,.09,0,.70,.18,.60,gray),box(0,.94,0,.82,1.56,.64,blue),
   box(0,1.22,.329,.64,.78,.024,dark),box(0,.58,.329,.54,.24,.024,screen),box(0,1.70,0,.84,.05,.66,gray),
   // Compact cabinet edge trims and a shallow sheltered collection ledge;
   // decorative only, no branding, payment or usable interface.
   box(-.345,1.22,.344,.035,.83,.03,gray),box(.345,1.22,.344,.035,.83,.03,gray),
   box(0,.72,.359,.56,.035,.065,gray)];
  case 'parking_ticket':return [box(0,.06,0,.42,.12,.42,gray),box(0,.58,0,.21,1.04,.23,dark),
   box(0,1.25,0,.43,.48,.34,blue),box(0,1.31,.178,.32,.23,.016,screen)];
  case 'transit_ticket':return [box(0,.09,0,.55,.18,.52,gray),box(0,.87,0,.63,1.38,.50,blue),
   box(0,1.18,.258,.48,.42,.016,screen),box(0,.64,.258,.42,.16,.016,dark)];
  case 'information_board':
  case 'information_map':return [box(-.54,.70,0,.07,1.40,.07,gray),box(.54,.70,0,.07,1.40,.07,gray),
   box(0,1.30,0,1.28,.82,.10,gray),box(0,1.30,.058,1.16,.70,.016,kind==='information_map'?panel:stone),
   // Narrow raised rails frame the blank panel without changing the board footprint.
   box(0,1.68,.075,1.24,.04,.02,dark),box(0,.92,.075,1.24,.04,.02,dark),
   box(-.60,1.30,.075,.04,.72,.02,dark),box(.60,1.30,.075,.04,.72,.02,dark)];
  case 'post_box':return [box(0,.12,0,.42,.24,.40,gray),box(0,.67,0,.55,.86,.46,blue),
   box(0,.87,.237,.34,.075,.014,dark),box(0,1.11,0,.57,.06,.47,gray)];
  default:return [];
 }
}
function yaw(id){let h=2166136261;for(const ch of id)h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;return(h%360)*Math.PI/180;}
export function createPlovdivUrbanServices(tile,height,existing=[],options={}){
 const placements=urbanServicePlacements(tile,height,existing,options);if(!placements.length)return null;
 const raw=new THREE.BoxGeometry(1,1,1),geo=raw.toNonIndexed();raw.dispose();
 const positions=[],colors=[],accepted=[];let triangles=0;
 try{const a=geo.attributes.position;
  for(const entry of placements){
   const list=parts(entry.kind),count=list.length*a.count/3;if(triangles+count>URBAN_SERVICE_TRIANGLE_CAP)break;
   const angle=yaw(entry.id),c=Math.cos(angle),s=Math.sin(angle);
   for(const [partIndex,p] of list.entries()){const color=new THREE.Color(p.color);
    for(let i=0;i<a.count;i++){const x=p.x+a.getX(i)*p.sx,y=p.y+a.getY(i)*p.sy;let z=p.z+a.getZ(i)*p.sz;
     // Original angled terminal face and matching display, using the existing
     // 4-box budget. Only front head vertices and the display are displaced;
     // the post/base, back and placement remain unchanged.
     if(entry.kind==='parking_ticket'&&((partIndex===2&&z>0)||partIndex===3))z-=.25*(y-1.01);
     positions.push(entry.x+c*x+s*z,entry.y+p.y+a.getY(i)*p.sy,entry.z-s*x+c*z);
     colors.push(color.r,color.g,color.b);
    }
   }
   triangles+=count;accepted.push(entry);
  }
 }finally{geo.dispose();}
 if(!positions.length)return null;
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();
 const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.80,metalness:.08}));
 mesh.name='Plovdiv OSM public service anchors / original illustrative props';
 mesh.userData.osmUrbanServices={count:accepted.length,triangles,positions:accepted,sourceSha256:PLOVDIV_URBAN_SERVICES.sourceSha256,license:PLOVDIV_URBAN_SERVICES.license};
 return mesh;
}
