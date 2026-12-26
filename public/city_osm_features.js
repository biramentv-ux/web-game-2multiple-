/* Genuine OSM city detail overlays from source-pinned Geofabrik extraction.
 * Coordinates are real imported way/node locations. Rail gauge, signal
 * fixtures and pavement widths are ARTISTIC visual proxies, not surveys.
 * No 3D geometry is generated for bridge/tunnel/layer unless surveyed.
 */
import * as THREE from '/vendor/three.module.js';
import {createPlovdivMappedObjects} from '/plovdiv_mapped_objects.js';

function bounded(list,limit){return Array.isArray(list)?list.slice(0,limit):[];}
function geometry(features,height,{lift=.13,offset=0,width=0}={}){
 const positions=[];
 for(const item of features){
  const [ax,az,bx,bz]=item.v||[];
  if(![ax,az,bx,bz].every(Number.isFinite))continue;
  const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
  if(len<.08||len>650)continue;
  const px=dz/len*offset,pz=-dx/len*offset;
  for(const s of width?[1,-1]:[1]){
   const offsetX=px*s,offsetZ=pz*s;
   const aY=height(ax+offsetX,az+offsetZ),
    bY=height(bx+offsetX,bz+offsetZ);
   if(!Number.isFinite(aY)||!Number.isFinite(bY))continue;
   positions.push(ax+offsetX,aY+lift,az+offsetZ,
    bx+offsetX,bY+lift,bz+offsetZ);
  }
 }
 if(!positions.length)return null;
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 return geo;
}
function addLine(group,features,height,{label,color,opacity=.9,
 lift=.13,offset=0,width=0}={}){
 const geo=geometry(features,height,{lift,offset,width});
 if(!geo)return 0;
 const line=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({
  color,transparent:true,opacity,depthWrite:false
 }));
 line.name=label;
 group.add(line);
 return geo.attributes.position.count/2;
}
// Original eight-segment half-ring visor over the existing illustrative lens.
// The local +Z orientation follows the existing lamp; this is not surveyed heading.
function signalVisorGeometry(){
 const shape=new THREE.Shape();
 const arc=(radius,i)=>[radius*Math.cos(i*Math.PI/8),radius*Math.sin(i*Math.PI/8)];
 shape.moveTo(...arc(.16,0));
 for(let i=1;i<=8;i++)shape.lineTo(...arc(.16,i));
 for(let i=8;i>=0;i--)shape.lineTo(...arc(.135,i));
 shape.closePath();
 return new THREE.ExtrudeGeometry(shape,{depth:.20,bevelEnabled:false});
}
export function generateCityOsmFeatures(tile,surfaceHeight,{quality='medium',mobile=false}={}){
 const root=new THREE.Group(),source=tile?.urbanFeatures;
 root.name=(tile?.city||'City')+' / verified OSM transit & intersection overlays';
 const mapped=createPlovdivMappedObjects(tile,surfaceHeight,{quality,mobile});
 if(mapped)root.add(mapped);
 if(!source||typeof surfaceHeight!=='function')return root;
 const low=mobile||quality==='low',min=quality==='ultra'?1.5:quality==='high'?1:0.6;
 const routes=new THREE.Group();
 routes.name='Verified OSM tram routes and boulevard centerlines, approximate styling';
 root.add(routes);
 const rails=bounded(source.tram,low?165:quality==='ultra'?600:320);
 // Twin painted lines are artistic, not a claim about surveyed 1435mm rails.
 addLine(routes,rails,surfaceHeight,{label:'OpenStreetMap railway=tram / visual gauge approximation',
  color:0xb8c3d4,lift:.16*min,offset:.7,width:2});
 addLine(routes,bounded(source.roundabouts,low?100:230),surfaceHeight,{
  label:'OSM junction=roundabout / true geometry',color:0xe9a957,lift:.15});
 addLine(routes,bounded(source.boulevards,low?100:250),surfaceHeight,{
  label:'Named OSM boulevard centerline / NO invented lane markings',
  color:0xd9d3b0,opacity:.38,lift:.13});
 const walking=new THREE.Group();
 walking.name='Verified OSM highway=pedestrian path centerlines';
 addLine(walking,bounded(source.pedestrian,low?80:210),surfaceHeight,{
  label:'OSM pedestrian street centerline / width not surveyed',
  color:0xe0c88b,opacity:.82,lift:.13});
 root.add(walking);
 // Only mapped OSM highway=traffic_signals node positions. Fixtures and
 // light phases are intentionally NON-authoritative and illustrative.
 const markers=bounded(source.signals,low?22:quality==='ultra'?90:55)
  .filter(v=>v?.v?.length===2&&v.v.every(Number.isFinite))
  .map(v=>({v,base:surfaceHeight(v.v[0],v.v[1])}))
  .filter(v=>Number.isFinite(v.base));
 if(markers.length){
  const pole=new THREE.InstancedMesh(
   new THREE.CylinderGeometry(.055,.085,1,6),
   new THREE.MeshStandardMaterial({color:0x666d72,roughness:.72,metalness:.65}),
   markers.length);
  const head=new THREE.InstancedMesh(
   new THREE.BoxGeometry(.37,.95,.32),
   new THREE.MeshStandardMaterial({color:0x2a3036,roughness:.6}),
   markers.length);
  const light=new THREE.InstancedMesh(
   new THREE.SphereGeometry(.11,6,6),
   new THREE.MeshStandardMaterial({color:0xf0b95c,
    emissive:0xa47520,emissiveIntensity:.35,roughness:.58}),
   markers.length);
  const detailed=!low&&(quality==='high'||quality==='ultra');
  const visor=detailed?new THREE.InstancedMesh(
   signalVisorGeometry(),head.material,markers.length):null;
  if(visor)visor.name='Illustrative signal lens visor / no surveyed heading or real phase';
  const p=new THREE.Object3D();
  for(let i=0;i<markers.length;i++){
   const {v,base}=markers[i],[x,z]=v.v;
   p.position.set(x,base+1.55,z);p.scale.set(1,3.1,1);
   p.updateMatrix();pole.setMatrixAt(i,p.matrix);
   p.position.set(x,base+3.1,z);p.scale.set(1,1,1);
   p.updateMatrix();head.setMatrixAt(i,p.matrix);
   p.position.set(x,base+3.1,z+.18);
   p.updateMatrix();light.setMatrixAt(i,p.matrix);
   if(visor){
    p.position.set(x,base+3.1,z+.16);
    p.updateMatrix();visor.setMatrixAt(i,p.matrix);
   }
  }
  for(const mesh of [pole,head,light])mesh.instanceMatrix.needsUpdate=true;
  const fixture=new THREE.Group();
  fixture.name='OSM traffic signal nodes / approximate visual fixtures, NOT real light timing';
  fixture.add(pole,head,light);
  if(visor){visor.instanceMatrix.needsUpdate=true;fixture.add(visor);}
  root.add(fixture);
 }
 root.userData.cityFeatureSummary={
  signals:markers.length,tramSegments:rails.length,
  roundabouts:source.roundabouts?.length||0,
  namedBoulevards:source.boulevards?.length||0,
  pedestrianSegments:source.pedestrian?.length||0
 };
 return root;
}
