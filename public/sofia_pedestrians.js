/* Original low-poly ambient pedestrians on verified OSM walking corridors.
 * No assumed access to motorways, synthetic footways, crossing signal timing
 * or claims about real pedestrian counts. Visual only, no game collisions.
 */
import * as THREE from '/vendor/three.module.js';

function hash(text){
 let h=2166136261;
 for(const ch of String(text))h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
 return h;
}
export function selectFootwayWalkers(footways=[],quality='medium'){
 const cap=quality==='ultra'?28:quality==='high'?16:quality==='medium'?6:0;
 if(cap===0)return [];
 const paths=[];
 for(const segment of footways){
  const a=segment.from,b=segment.to;
  if(!Array.isArray(a)||!Array.isArray(b)||a.length!==2||b.length!==2||
     !a.every(Number.isFinite)||!b.every(Number.isFinite))continue;
  if(!['footway','pedestrian','path'].includes(segment.kind))continue;
  const length=Math.hypot(a[0]-b[0],a[1]-b[1]);
  if(length<7||length>120)continue;
  const id=String(segment.id||'');
  if(!/^\d+:\d+$/.test(id))continue;
  const identity=hash(id);
  if(identity%4!==0)continue;
  paths.push({
   id,a,b,length,
   speed:.85+(identity%90)/100,
   phase:(identity>>>7)%1000/1000,
   color:[0x334759,0x775946,0x66765e,0x393e4e,0x9b8272][(identity>>>5)%5]
  });
  if(paths.length>=cap)break;
 }
 return paths;
}
export function walkerPosition(walker,timeSeconds){
 const t=((Math.max(0,timeSeconds)*walker.speed/walker.length+walker.phase)%2+2)%2;
 const along=t<=1?t:2-t;
 const sign=t<=1?1:-1;
 return {
  x:walker.a[0]+(walker.b[0]-walker.a[0])*along,
  z:walker.a[1]+(walker.b[1]-walker.a[1])*along,
  yaw:Math.atan2((walker.b[0]-walker.a[0])*sign,
    (walker.b[1]-walker.a[1])*sign),
  bob:Math.sin(timeSeconds*walker.speed*11+walker.phase*6.28)*.035
 };
}
// Original chamfered backpack, in body-local coordinates, behind the torso.
// It is visual dress detail only, not a physical or independently routed object.
function backpackGeometry(){
 const outline=new THREE.Shape();
 outline.moveTo(-.12,-.25);
 for(const [x,y] of [[.12,-.25],[.18,-.19],[.18,.19],[.12,.25],
  [-.12,.25],[-.18,.19],[-.18,-.19]])outline.lineTo(x,y);
 outline.closePath();
 const geo=new THREE.ExtrudeGeometry(outline,{depth:.18,bevelEnabled:false});
 geo.translate(0,.08,-.36);
 return geo;
}
export function createPedestrianVisuals(tile,surfaceHeight,{quality='medium'}={}){
 const walkers=selectFootwayWalkers(tile?.streetscape?.footways,quality);
 if(!walkers.length)return null;
 const group=new THREE.Group();
 group.name='Visual walkers on OSM footway paths, not real counts';
 const body=new THREE.InstancedMesh(
  new THREE.CapsuleGeometry(.22,.62,3,5),
  new THREE.MeshStandardMaterial({color:0xffffff,roughness:.98}),
  walkers.length);
 const head=new THREE.InstancedMesh(
  new THREE.IcosahedronGeometry(.2,0),
  new THREE.MeshStandardMaterial({color:0xe1b897,roughness:.94}),
  walkers.length);
 const detailed=['high','ultra'].includes(quality)&&
  !(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches);
 const backpack=detailed?new THREE.InstancedMesh(backpackGeometry(),
  new THREE.MeshStandardMaterial({color:0xffffff,roughness:.93}),walkers.length):null;
 if(backpack){
  backpack.name='Original ambient pedestrian backpack';
  backpack.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  backpack.castShadow=false;
 }
 body.name='Pedestrian ambient visual body';
 head.name='Pedestrian ambient visual head';
 body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 head.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 body.castShadow=head.castShadow=false;
 const pivot=new THREE.Object3D();
 for(let i=0;i<walkers.length;i++){
  body.setColorAt(i,new THREE.Color(walkers[i].color));
  if(backpack)backpack.setColorAt(i,new THREE.Color(walkers[i].color).multiplyScalar(.48));
 }
 function setTransforms(seconds){
  for(let i=0;i<walkers.length;i++){
   const position=walkerPosition(walkers[i],seconds);
   const y=surfaceHeight(position.x,position.z);
   if(!Number.isFinite(y)){
    if(backpack){
     pivot.position.set(0,0,0);pivot.scale.set(0,0,0);pivot.updateMatrix();
     backpack.setMatrixAt(i,pivot.matrix);
    }
    continue;
   }
   pivot.position.set(position.x,y+.92+position.bob,position.z);
   pivot.rotation.set(0,position.yaw,0);
   pivot.scale.set(1,1,1);pivot.updateMatrix();body.setMatrixAt(i,pivot.matrix);
   if(backpack)backpack.setMatrixAt(i,pivot.matrix);
   pivot.position.set(position.x,y+1.73+position.bob,position.z);
   pivot.updateMatrix();head.setMatrixAt(i,pivot.matrix);
  }
  body.instanceMatrix.needsUpdate=true;
  head.instanceMatrix.needsUpdate=true;
  if(backpack)backpack.instanceMatrix.needsUpdate=true;
 }
 setTransforms(0);
 group.add(body,head);
 if(backpack)group.add(backpack);
 const centerX=tile.cell.split(':').map(Number)[0]*512+256,
  centerZ=tile.cell.split(':').map(Number)[1]*512+256;
 let lastUpdate=-100;
 function update(seconds,playerX,playerZ){
  const distance=Math.hypot(playerX-centerX,playerZ-centerZ);
  const maxDistance=quality==='ultra'?550:quality==='high'?420:340;
  const close=distance<maxDistance;
  group.visible=close;
  if(!close||seconds-lastUpdate<.13)return;
  lastUpdate=seconds;
  setTransforms(seconds);
 }
 return {group,walkers,update};
}
