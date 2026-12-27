import * as THREE from '/vendor/three.module.js';
import {createPlovdivGreenAreas} from '/plovdiv_green_areas.js';
import {createPlovdivMaritsa} from '/plovdiv_maritsa.js';
import {createPlovdivLandmarks} from '/plovdiv_landmarks.js';
import {createPlovdivShelters} from '/plovdiv_shelters.js';
import {createPlovdivUrbanServices} from '/plovdiv_urban_services.js';
import {generateStreetFeatures,packExactStaticTriangles} from '/sofia_streetscape.js';
import {asphaltMaterial,groundMaterial,pavingMaterial} from '/sofia_materials.js';
import {createPedestrianVisuals} from '/sofia_pedestrians.js';
import {lightingState} from '/sofia_lighting.js';
import {populateUrbanTile} from '/sofia_city_assets.js';
import {cityDetailPolicy} from '/sofia_urban_policy.js';
import {cityFourTierLod} from '/graphics4_policy.js';
import {createCityBvh} from '/sofia_bvh.js';
import {generateCityOsmFeatures} from '/city_osm_features.js';

// Only original OSM segments are rendered. Elevations are Copernicus GLO-30
// DSM previews, not engineering/surveyed road-deck heights. Bridge/tunnel
// road decks are withheld until a verified same-datum mesh is supplied.
const received=new Map(),rendered=new Map();
let root=null,activeQuality='medium',activeCity='sofia',lastLightingState=null,lastDetailUpdate=-100;
let staticBvh=null;
function applyTileLighting(group,state){
 if(!state)return;
 const road=group.userData.osmRoadSurface?.material;
 if(road){
  road.roughness=state.asphaltRoughness;
  road.clearcoat=state.asphaltClearcoat;
  road.clearcoatRoughness=state.asphaltClearcoatRoughness;
 }
 const windows=group.userData.osmWindowGlass?.material;
 if(windows)windows.emissiveIntensity=state.facadeWindowEmissive;
 const lamps=group.userData.osmStreetLamp?.material;
 if(lamps)lamps.emissiveIntensity=state.streetlampEmissive;
 const halo=group.userData.osmLampHalo;
 if(halo){halo.visible=state.night>.24;
  halo.material.opacity=Math.min(.17,Math.max(0,state.night*.17));}
}
export function updateOsmLighting(hour,weather){
 lastLightingState=lightingState(hour,weather,activeQuality);
 for(const group of rendered.values())applyTileLighting(group,lastLightingState);
 return lastLightingState;
}
function dispose(group){
  staticBvh?.forget(group);
  group.traverse(o=>{
    if(o.geometry&&!o.userData?.sharedUrbanAsset)o.geometry.dispose();
    if(o.material){
      const materials=Array.isArray(o.material)?o.material:[o.material];
      if(!o.userData?.sharedUrbanAsset)for(const m of materials)m.dispose();
    }
  });
  group.parent?.remove(group);
}
function surfaceGrid(data){
  const values=data.terrain?.values,n=data.terrain?.n,
    [ix,iz]=data.cell.split(':').map(Number),
    x0=ix*512,z0=iz*512;
  if(!Array.isArray(values)||!Number.isInteger(n)||n<2||values.length!==n*n)
    return null;
  const step=512/(n-1);
  function height(x,z){
    const u=Math.max(0,Math.min(n-1,(x-x0)/step)),
      v=Math.max(0,Math.min(n-1,(z-z0)/step)),
      i=Math.min(n-2,Math.floor(u)),j=Math.min(n-2,Math.floor(v)),
      tx=u-i,tz=v-j;
    const a=values[j*n+i],b=values[j*n+i+1],
      c=values[(j+1)*n+i],d=values[(j+1)*n+i+1];
    if(![a,b,c,d].every(Number.isFinite))return null;
    return a*(1-tx)*(1-tz)+b*tx*(1-tz)+c*(1-tx)*tz+d*tx*tz;
  }
  const positions=[],uvs=[];
  function triangle(a,b,c){
    positions.push(...a,...b,...c);
    for(const v of [a,b,c])uvs.push(v[0]/42,v[2]/42);
  }
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const x=x0+i*step,z=z0+j*step;
    const a=[x,values[j*n+i],z],
      b=[x+step,values[j*n+i+1],z],
      c=[x+step,values[(j+1)*n+i+1],z+step],
      d=[x,values[(j+1)*n+i],z+step];
    if([a,b,c,d].some(v=>!Number.isFinite(v[1])))continue;
    triangle(a,d,c);triangle(a,c,b);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.computeVertexNormals();
  return {geo,height};
}
// Visual-only clipping of the existing road footprint to the exact
// triangles that surfaceGrid renders. No edits to received OSM or DSM data.
// Coordinates are normalized into cell-grid units to bound numerical error.
function clipRoadPolygon(poly,signed){
 if(!poly.length)return [];
 const out=[];
 let a=poly[poly.length-1],da=signed(a);
 for(const b of poly){
  const db=signed(b),insideA=da>=0,insideB=db>=0;
  if(insideA!==insideB){
   const t=da/(da-db);
   out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
  }
  if(insideB)out.push(b);
  a=b;da=db;
 }
 return out;
}
export function drapeRoadFootprint(data,corners,lift){
 const {values,n}=data.terrain||{};
 if(!Array.isArray(values)||!Number.isInteger(n)||n<2||n>65||values.length!==n*n)return null;
 const [cx,cz]=data.cell.split(':').map(Number),x0=cx*512,z0=cz*512,step=512/(n-1);
 if(![x0,z0,lift].every(Number.isFinite)||!corners.every(p=>p.every(Number.isFinite)))return null;
 const poly=corners.map(([x,z])=>[(x-x0)/step,(z-z0)/step]),last=n-1;
 const clampIndex=v=>Math.max(-1,Math.min(last,Math.floor(v)));
 const minX=clampIndex(Math.min(...poly.map(p=>p[0]))),maxX=clampIndex(Math.max(...poly.map(p=>p[0])));
 const minZ=clampIndex(Math.min(...poly.map(p=>p[1]))),maxZ=clampIndex(Math.max(...poly.map(p=>p[1])));
 const faces=[];
 const cap=v=>Math.max(0,Math.min(last,v));
 for(let j=minZ;j<=maxZ;j++)for(let i=minX;i<=maxX;i++){
  // Preserve the old lateral road footprint outside the tile boundary;
  // the existing surface sampler clamps any such fringe to its known edge.
  let piece=poly;
  if(i>=0)piece=clipRoadPolygon(piece,p=>p[0]-i);
  if(i<last)piece=clipRoadPolygon(piece,p=>i+1-p[0]);
  if(j>=0)piece=clipRoadPolygon(piece,p=>p[1]-j);
  if(j<last)piece=clipRoadPolygon(piece,p=>j+1-p[1]);
  if(piece.length<3)continue;
  const ix=Math.max(0,Math.min(last-1,i)),iz=Math.max(0,Math.min(last-1,j));
  const a=values[iz*n+ix],b=values[iz*n+ix+1],
   c=values[(iz+1)*n+ix+1],d=values[(iz+1)*n+ix];
  if(![a,b,c,d].every(Number.isFinite))continue;
  const diagonal=p=>(cap(p[0])-ix)-(cap(p[1])-iz);
  // Same diagonal a-c as surfaceGrid. Within this rectangle, each
  // half-plane (including a clamped fringe) is an affine height surface.
  const halves=piece.every(p=>Math.abs(diagonal(p))<1e-12)?[true]:[true,false];
  for(const upper of halves){
   const half=clipRoadPolygon(piece,p=>upper?diagonal(p):-diagonal(p));
   if(half.length<3)continue;
   for(let k=1;k+1<half.length;k++){
    const p=half[0],q=half[k],r=half[k+1];
    const area=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
    if(Math.abs(area)<1e-12)continue;
    for(const [u,v] of [p,q,r]){
     const s=cap(u)-ix,t=cap(v)-iz;
     const h=upper?a+(b-a)*s+(c-b)*t:a+(d-a)*t+(c-d)*s;
     faces.push([x0+u*step,h+lift,z0+v*step]);
    }
   }
  }
 }
 return faces;
}
function roadGeometry(data,height,{shoulder=false,drape=false}={}){
  const seen=new Set(),positions=[],uvs=[];
  for(const [x,z,bx,bz,width,layer,flag,osmId] of data.edges||[]){
    const id=String(osmId).replace(/:(forward|reverse)$/,'');
    if(seen.has(id))continue;
    seen.add(id);
    if(flag||layer!==0)continue; // unknown bridge/tunnel clearance
    const aY=height(x,z),bY=height(bx,bz);
    if(!Number.isFinite(aY)||!Number.isFinite(bY))continue;
    const dx=bx-x,dz=bz-z,len=Math.hypot(dx,dz);
    if(len<.02)continue;
    const offset=Math.min(width/2,8)+(shoulder?.85:0),px=dz/len*offset,pz=-dx/len*offset;
    const lift=shoulder?.032:.063;
    const a=[x+px,aY+lift,z+pz],
      b=[x-px,aY+lift,z-pz],
      c=[bx+px,bY+lift,bz+pz],
      d=[bx-px,bY+lift,bz-pz];
    // Plovdiv's DSM often rises above a strip interpolated only at its
    // endpoints. Subdivide only the client mesh; area and OSM XZ are fixed.
    const draped=drape?drapeRoadFootprint(data,[a,c,d,b].map(p=>[p[0],p[2]]),lift):null;
    for(const p of draped??[a,c,b,b,c,d]){
      positions.push(...p);
      uvs.push(p[0]/12,p[2]/12); // world-space UV preserves tile continuity
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geo.computeVertexNormals();
  return geo;
}
// Road paint is an artistic visual proxy aligned to genuine OSM segments.
// Lane paint locations are not surveyed and do not influence driving topology.
function roadPaint(data,height){
 const pts=[],seen=new Set();
 const emit=(x,z,bx,bz)=>{
  const y=height(x,z),by=height(bx,bz);
  if(!Number.isFinite(y)||!Number.isFinite(by))return;
  pts.push(x,y+.095,z,bx,by+.095,bz);
 };
 for(const [x,z,bx,bz,width,layer,flag,id] of data.edges||[]){
  const uniq=String(id).replace(/:(forward|reverse)$/,'');
  if(seen.has(uniq)||flag||layer!==0)continue;
  seen.add(uniq);
  const dx=bx-x,dz=bz-z,len=Math.hypot(dx,dz);
  if(len<5||width<6.8)continue;
  const ux=dx/len,uz=dz/len;
  for(let dist=2;dist<len-2;dist+=13){
   const b=Math.min(len-2,dist+4);
   if(b<=dist)break;
   emit(x+ux*dist,z+uz*dist,x+ux*b,z+uz*b);
  }
  if(pts.length>45000)break;
 }
 if(!pts.length)return null;
 const geometry=new THREE.BufferGeometry();
 geometry.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
 return new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({
   color:0xf6ecd5,transparent:true,opacity:.6,depthWrite:false
 }));
}
// Lossless packing is restricted to four source-pinned static prop
// overlay meshes, not roads, terrain, collision geometry or animated objects.
const PLOVDIV_OVERLAY_PACK_NAMES=new Map([
 ['Plovdiv OSM mapped street furniture / illustrative visual-only meshes','osmMappedProps'],
 ['Plovdiv OSM landmark anchors / original illustrative silhouettes','osmLandmarks'],
 ['Plovdiv OSM stop shelter=yes / original illustrative canopy','osmShelters'],
 ['Plovdiv OSM public service anchors / original illustrative props','osmUrbanServices']
]);
const PLOVDIV_OVERLAY_SOURCE='ae189e1667890e2810134f163488ac820ef61067863303243ee72ce5d327b059';
export function packPlovdivStaticOverlays(group,tile,{quality='medium',mobile=false}={}){
 if(mobile||!['high','ultra'].includes(quality)||tile?.city!=='Plovdiv'||tile.realOsm!==true||
  tile.origin?.lat!==42.1438||tile.origin?.lon!==24.7495||typeof group?.traverse!=='function')return 0;
 let packed=0;
 group.traverse(mesh=>{
  const key=PLOVDIV_OVERLAY_PACK_NAMES.get(mesh.name),geo=mesh.geometry,meta=key&&mesh.userData?.[key];
  if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||!geo||geo.index||
    mesh.userData?.sharedUrbanAsset||meta?.sourceSha256!==PLOVDIV_OVERLAY_SOURCE||meta.license!=='ODbL-1.0'||
    meta.triangles*3!==geo.attributes.position?.count)return;
  // Exact bit tuples, including normals/colors, preserve expanded triangle order;
  // the existing packer leaves buffers alone when indexing would increase bytes.
  packExactStaticTriangles(geo);
  if(geo.index)packed++;
 });
 return packed;
}
function makeTile(data){
  const group=new THREE.Group();
  group.name=activeCity+' OSM / '+data.cell+' / measured DSM preview';
  const surface=surfaceGrid(data);
  if(!surface)return group;
  group.userData.surfaceHeight=surface.height;
  const terrain=new THREE.Mesh(surface.geo,groundMaterial(activeQuality));
  terrain.receiveShadow=true;group.add(terrain);
  const drape=activeCity==='plovdiv';
  if(drape){
   const green=createPlovdivGreenAreas(data,drapeRoadFootprint,{quality:activeQuality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
   if(green)group.add(green);
   const water=createPlovdivMaritsa(data,drapeRoadFootprint,{quality:activeQuality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
   if(water)group.add(water);
  }
  const shoulders=new THREE.Mesh(roadGeometry(data,surface.height,{shoulder:true,drape}),
    pavingMaterial(activeQuality));
  shoulders.receiveShadow=true;group.add(shoulders);
  const road=new THREE.Mesh(roadGeometry(data,surface.height,{drape}),asphaltMaterial(activeQuality));
  road.receiveShadow=true;group.userData.osmRoadSurface=road;group.add(road);
  const paint=roadPaint(data,surface.height);
  if(paint){group.add(paint);group.userData.osmRoadPaint=paint;}
  // Only provenance-verified OSM nodes/ways. Never draw unknown bridge decks.
  const cityFeatures=generateCityOsmFeatures(data,surface.height,{quality:activeQuality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
  group.add(cityFeatures);
  if(activeCity==='plovdiv'){
   const landmarks=createPlovdivLandmarks(data,surface.height,{quality:activeQuality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
   if(landmarks)group.add(landmarks);
   const mapped=cityFeatures.children.find(mesh=>mesh.userData.osmMappedProps)?.userData.osmMappedProps;
   const shelters=createPlovdivShelters(data,surface.height,mapped?.positions,{quality:activeQuality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
   if(shelters)group.add(shelters);
   const existing=[...(mapped?.positions??[]),...(landmarks?.userData.osmLandmarks?.positions??[]),
    ...(shelters?.userData.osmShelters?.positions??[])];
   const services=createPlovdivUrbanServices(data,surface.height,existing,{quality:activeQuality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
   if(services)group.add(services);
   packPlovdivStaticOverlays(group,data,{quality:activeQuality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
  }
  // Map geometry is sourced from the SAME Geofabrik OSM snapshot. Visual
  // building heights without OSM height tags are intentionally approximate.
  const streets=generateStreetFeatures(data,surface.height,{
    lowPower:(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches)||activeQuality==='low',
    quality:activeQuality,city:activeCity
  });
  group.add(streets);
  group.userData.osmWindowGlass=streets.children.find(n=>n.userData.osmWindowGlass)||null;
  group.userData.osmStreetLamp=streets.children.find(n=>n.userData.osmStreetLamp)||null;
  group.userData.osmLampHalo=streets.children.find(n=>n.userData.dyrakLampHalo)||null;
  group.userData.osmLampSites=streets.userData.osmLampSites||[];
  group.userData.osmFacadeWindows=streets.children.find(n=>n.name==='OSM wall approximate window panes')||null;
  group.userData.osmArchitecturalTrim=streets.children.find(n=>n.name==='Approximate architectural lintels and window sills')||null;
  const streetLife=createPedestrianVisuals(data,surface.height,{quality:activeQuality});
  if(streetLife){group.add(streetLife.group);group.userData.streetLife=streetLife;}
  // Survey meshes, when supplied with validated vertical datum and licence,
  // are rendered as geometry; bridge flags alone never generate deck slabs.
  const deckVertices=[];
  for(const tri of data.surveyedDecks||[]){
    if(!Array.isArray(tri.vertices)||tri.vertices.length!==3)continue;
    if(tri.vertices.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)))
      deckVertices.push(...tri.vertices[0],...tri.vertices[1],...tri.vertices[2]);
  }
  if(deckVertices.length){
    const deckGeometry=new THREE.BufferGeometry();
    deckGeometry.setAttribute('position',new THREE.Float32BufferAttribute(deckVertices,3));
    deckGeometry.computeVertexNormals();
    group.add(new THREE.Mesh(deckGeometry,new THREE.MeshStandardMaterial({
      color:0x566872,roughness:.88,side:THREE.DoubleSide
    })));
  }
  const undersideVertices=[];
  for(const tri of data.surveyedUndersides||[]){
    if(tri.vertices?.length===3&&tri.vertices.every(p=>
      p.length===3&&p.every(Number.isFinite)))
      undersideVertices.push(...tri.vertices[0],...tri.vertices[1],...tri.vertices[2]);
  }
  if(undersideVertices.length){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(undersideVertices,3));
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
      color:0x41494f,roughness:1,side:THREE.DoubleSide
    })));
  }
  const laneVertices=[];
  for(const lane of data.surveyedLanes||[])
    for(const segment of lane.segments||[]){
      if(segment.length!==2||!segment.every(p=>p.length===3&&p.every(Number.isFinite)))continue;
      for(const point of segment)laneVertices.push(point[0],point[1]+.045,point[2]);
    }
  if(laneVertices.length){
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(laneVertices,3));
    group.add(new THREE.LineSegments(geo,new THREE.LineBasicMaterial({
      color:0xc2e7ec,transparent:true,opacity:.75
    })));
  }
  return group;
}
function renderTile(data){
  if(!root)return;
  if(rendered.has(data.cell))dispose(rendered.get(data.cell));
  const group=makeTile(data);
  root.add(group);rendered.set(data.cell,group);
  applyTileLighting(group,lastLightingState);
  staticBvh?.track(group);
  // Optional CC0 assets may resolve later; removed cells must never reappear.
  void populateUrbanTile(data,group,group.userData.surfaceHeight,activeQuality)
    .catch(error=>console.warn('Optional urban visuals:',error.message));
}
export function nearbyOsmLampSites(position,{max=5,radius=85}={}){
 if(!position||!Number.isFinite(position.x)||!Number.isFinite(position.z))return [];
 const limit=Math.max(0,Math.min(8,Math.floor(max)));
 const radiusSq=radius*radius,candidates=[];
 for(const cell of rendered.values())for(const site of cell.userData.osmLampSites||[]){
  const d=(site.x-position.x)**2+(site.z-position.z)**2;
  if(d<=radiusSq)candidates.push({site,d});
 }
 candidates.sort((a,b)=>a.d-b.d||String(a.site.id).localeCompare(String(b.site.id)));
 return candidates.slice(0,limit).map(entry=>entry.site);
}
export function updateOsmStreetLife(position,timeSeconds,p95=null){
  if(!position||!Number.isFinite(position.x)||!Number.isFinite(position.z))return;
  for(const group of rendered.values())
    group.userData.streetLife?.update(timeSeconds,position.x,position.z);
  if(timeSeconds-lastDetailUpdate<.55)return;
  lastDetailUpdate=timeSeconds;
  // Toggle cosmetic draw calls; never remove OSM roads, buildings or collisions.
  for(const [cell,group] of rendered){
    const [ix,iz]=cell.split(':').map(Number);
    // Distance to cell bounds, not its center: nearby facades remain detailed
    // when the driver is at the edge of a 512 m streaming cell.
    const dx=Math.max(ix*512-position.x,0,position.x-(ix+1)*512);
    const dz=Math.max(iz*512-position.z,0,position.z-(iz+1)*512);
    const distance=Math.hypot(dx,dz);
    const legacy=cityDetailPolicy(activeQuality,distance,p95);
    const policy=cityFourTierLod(distance,{quality:activeQuality,
      mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches,p95});
    // Never hide true OSM road, terrain or building collision geometry.
    if(group.userData.osmFacadeWindows)group.userData.osmFacadeWindows.visible=legacy.windows&&policy.windows;
    if(group.userData.osmArchitecturalTrim)group.userData.osmArchitecturalTrim.visible=legacy.trim&&policy.trim;
    if(group.userData.osmUrbanOverlays)group.userData.osmUrbanOverlays.visible=legacy.urban&&policy.urban;
    if(group.userData.osmRoadPaint)group.userData.osmRoadPaint.visible=policy.roadPaint;
    group.userData.dyrakVisualLod=policy.level;
  }
}
export function attachOsmScene(scene,{quality='medium',city='sofia'}={}){
  if(!['sofia','plovdiv'].includes(city))throw Error('Unsupported world renderer city');
  // Source data and BVH are city-scoped. Never reuse Sofia spatial geometry
  // for an unrelated Plovdiv coordinate system.
  if(activeCity!==city)received.clear();
  activeCity=city;
  staticBvh?.dispose();staticBvh=null;
  staticBvh=createCityBvh({city,quality,
    mobile:typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches});
  activeQuality=quality;
  lastDetailUpdate=-100;
  if(root){
    for(const node of rendered.values())dispose(node);
    rendered.clear();dispose(root);
  }
  root=new THREE.Group();root.name=activeCity.toUpperCase()+' OSM / DEM-preview multi-tile';
  scene.add(root);
  for(const tile of received.values())renderTile(tile);
}
export function acceptOsmTile(packet){
  if(!packet?.cell||!Array.isArray(packet.edges)||packet.realOsm!==true)return;
  if(activeCity==='plovdiv'&&packet.city!=='Plovdiv')return;
  if(packet.city&&packet.city.toLowerCase()!==activeCity)return;
  received.set(packet.cell,packet);renderTile(packet);
}
export function forgetOsmTiles(cells){
  for(const cell of cells||[]){
    received.delete(cell);
    if(rendered.has(cell)){dispose(rendered.get(cell));rendered.delete(cell);}
  }
}
export function radarRoadSegments(x,z,range=170,maxSegments=1500){
 const out=[],seen=new Set();
 const rangeSq=(range+20)*(range+20);
 for(const tile of received.values())for(const [ax,az,bx,bz,width,layer,flag,id] of tile.edges||[]){
  const uniq=String(id).replace(/:(forward|reverse)$/,'');
  if(seen.has(uniq))continue;
  const dx=Math.max(0,Math.max(Math.min(ax,bx)-x,x-Math.max(ax,bx)));
  const dz=Math.max(0,Math.max(Math.min(az,bz)-z,z-Math.max(az,bz)));
  if(dx*dx+dz*dz>rangeSq)continue;
  seen.add(uniq);
  out.push([ax,az,bx,bz,width,flag===1?1:flag===2?2:layer!==0?3:0]);
  if(out.length>=maxSegments)return out;
 }
 return out;
}
export function releaseOsmBvh(){staticBvh?.dispose();staticBvh=null;}
export function osmCameraObstructionDistance(focus,desired){
  return staticBvh?.obstructionDistance(focus,desired)??null;
}
export function resetOsm(){
  releaseOsmBvh();
  lastLightingState=null;lastDetailUpdate=-100;
  received.clear();
  if(root){
    for(const node of rendered.values())dispose(node);
    rendered.clear();dispose(root);root=null;
  }
}
