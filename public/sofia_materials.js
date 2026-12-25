/* Dyrak Racing original lightweight city PBR-like materials.
 * Procedural authored textures avoid unlicensed game assets or unknown CDNs.
 * All UVs are projected in the SAME world meters, so adjacent OSM tiles match.
 */
import * as THREE from '/vendor/three.module.js';
import {sharedRoadMicroTextures} from '/road_microdetail.js';

const cache=new Map();
// Grass pixels depend only on size, not anisotropy or the quality name.
// Keep the immutable canvas once per size; each quality still gets its own texture.
const grassCanvases=new Map();
function makeRng(seed){
 let x=seed>>>0;
 return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296;};
}
function clamp(v){return Math.max(0,Math.min(255,Math.round(v)));}
function createTextureCanvas(type,size,low){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=size;
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)return null;
 const rng=makeRng(type==='asphalt'?712341:type==='pavement'?179321:327614);
 const ground=type==='asphalt'?[58,61,65]:type==='pavement'?[122,123,117]:[70,91,67];
 ctx.fillStyle=`rgb(${ground.join(',')})`;
 ctx.fillRect(0,0,size,size);
 // Base grain uses deterministic one-pixel aggregate and subtle large stains.
 const noise=ctx.createImageData(size,size);
 // Keep the original operation order; only repeated coordinates/trig are hoisted.
 const xs=new Float64Array(size),xl=new Float64Array(size);
 const grass=type==='grass',amplitude=type==='asphalt'?33:42;
 const gx=grass?new Float64Array(size):null;
 for(let x=0;x<size;x++){xs[x]=x/17;xl[x]=x/43;if(grass)gx[x]=Math.sin(x*.15);}
 for(let y=0;y<size;y++){
  const ys=y/23,yl=y/37,gy=grass?Math.cos(y*.11):0;
  for(let x=0;x<size;x++){
   const i=(y*size+x)*4;
   const patch=Math.sin(xs[x]+ys)*4 + Math.sin(xl[x]-yl)*7;
   const raw=(rng()-.5)*amplitude+patch;
   const mark=grass ? (gx[x]*gy*10):0;
   noise.data[i]=clamp(ground[0]+raw+mark);
   noise.data[i+1]=clamp(ground[1]+raw*.91+mark*.8);
   noise.data[i+2]=clamp(ground[2]+raw*.8);
   noise.data[i+3]=255;
  }
 }
 ctx.putImageData(noise,0,0);
 if(type==='asphalt'){
  ctx.strokeStyle='rgba(12,18,24,.10)';ctx.lineWidth=1;
  for(let i=0;i<4;i++){
   let x=rng()*size,y=rng()*size;
   ctx.beginPath();ctx.moveTo(x,y);
   for(let j=0;j<4;j++){x+=4+rng()*18;y+=(rng()-.5)*8;ctx.lineTo(x,y);}
   ctx.stroke();
  }
 }else if(type==='pavement'){
  ctx.strokeStyle='rgba(28,30,30,.19)';ctx.lineWidth=1;
  for(let i=0;i<=size;i+=32){
   ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(size,i);ctx.stroke();
   for(let j=(i/32)%2?0:16;j<size;j+=32){
    ctx.beginPath();ctx.moveTo(j,i);ctx.lineTo(j,i+32);ctx.stroke();
   }
  }
 }else{
  for(let i=0;i<(low?160:440);i++){
   const x=rng()*size,y=rng()*size;
   ctx.fillStyle=rng()>.55?'rgba(152,145,86,.18)':'rgba(24,62,28,.26)';
   ctx.fillRect(x,y,1+rng()*5,1+rng()*3);
  }
 }
 return canvas;
}
function createTexture(type,quality){
 const low=quality==='low';
 const size=low?128:type==='grass'?256:
   quality==='ultra'?1024:quality==='high'?512:256;
 let canvas=type==='grass'?grassCanvases.get(size):null;
 if(!canvas){
  canvas=createTextureCanvas(type,size,low);
  if(!canvas)return null;
  if(type==='grass')grassCanvases.set(size,canvas);
 }
 const tex=new THREE.CanvasTexture(canvas);
 tex.colorSpace=THREE.SRGBColorSpace;
 tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
 tex.anisotropy=quality==='ultra'?8:quality==='high'?4:2;
 tex.generateMipmaps=true;
 tex.userData.sharedSofiaTexture=true;
 return tex;
}
function sharedTexture(type,quality){
 const key=type+':'+quality;
 if(!cache.has(key))cache.set(key,createTexture(type,quality));
 return cache.get(key);
}
export function normalizeQuality(profile='medium'){
 return ['low','medium','high','ultra'].includes(profile)?profile:'medium';
}
export function asphaltMaterial(quality='medium',{mobile=false}={}){
 quality=normalizeQuality(quality);
 const touch=mobile||(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches);
 const effectiveQuality=touch?(quality==='low'?'low':'medium'):quality;
 const micro=sharedRoadMicroTextures({quality,mobile:touch});
 // Wet clearcoat remains controlled by room weather, not invented puddle maps.
 return new THREE.MeshPhysicalMaterial({
  map:micro?.albedo||sharedTexture('asphalt',effectiveQuality),
  normalMap:micro?.normal||null,
  roughnessMap:micro?.roughness||null,
  normalScale:new THREE.Vector2(micro?quality==='ultra'?.22:.16:1,
    micro?quality==='ultra'?.22:.16:1),
  color:0xffffff,
  roughness:.91,clearcoat:.06,clearcoatRoughness:.3,
  metalness:.015,
  side:THREE.DoubleSide
 });
}
export function groundMaterial(quality='medium'){
 quality=normalizeQuality(quality);
 return new THREE.MeshStandardMaterial({
  map:sharedTexture('grass',quality),
  color:0xffffff,roughness:1,metalness:0,side:THREE.DoubleSide
 });
}
export function pavingMaterial(quality='medium',{mobile=false}={}){
 quality=normalizeQuality(quality);
 const touch=mobile||(typeof matchMedia==='function'&&matchMedia('(pointer:coarse)').matches);
 return new THREE.MeshStandardMaterial({
  map:sharedTexture('pavement',touch?(quality==='low'?'low':'medium'):quality),
  color:0xe9e5d7,roughness:.99,metalness:0,side:THREE.DoubleSide
 });
}
export function qualityParameters(profile='auto',{mobile=false,dpr=1,memory=4}={}){
 const q=profile==='auto'?(mobile||memory<4?'low':memory>=8?'high':'medium'):
   normalizeQuality(profile);
 return {
  quality:q,
  pixelRatio:Math.max(.7,Math.min(dpr,
   q==='low'?1:q==='medium'?1.25:q==='high'?1.7:2)),
  shadows:!mobile&&(q==='high'||q==='ultra'),
  shadowSize:q==='ultra'?2048:1024,
  nightLights:q==='high'||q==='ultra',
  surfaceDetails:q==='low'?.4:q==='medium'?.7:1
 };
}
export function setupSunShadow(renderer,sun,params){
 renderer.shadowMap.enabled=params.shadows;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 sun.castShadow=params.shadows;
 sun.shadow.mapSize.set(params.shadowSize,params.shadowSize);
 const cam=sun.shadow.camera;
 cam.left=cam.bottom=-80;cam.right=cam.top=80;
 cam.near=1;cam.far=460;
 sun.shadow.bias=-.00015;sun.shadow.normalBias=.035;
 cam.updateProjectionMatrix();
}
export function updateSunShadow(sun,player){
 if(!sun?.castShadow||!player)return;
 // Keep one well-resolved local shadow frustum following the player.
 const lightDir=sun.position.clone().normalize().multiplyScalar(180);
 sun.target.position.set(player.position.x,player.position.y,player.position.z);
 sun.position.copy(sun.target.position).add(lightDir);
 sun.target.updateMatrixWorld();
}
// Shared stylized horizon cubemap for physically based vehicle clearcoat.
// Not a reflection of actual buildings or a photogrammetry asset.
const horizonCubes=new Map();
export function createHorizonReflection(mode='day'){
 const variant=['day','night','dusk'].includes(mode)?mode:'day';
 if(horizonCubes.has(variant))return horizonCubes.get(variant);
 const faces=[];
 for(let face=0;face<6;face++){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  const grad=ctx.createLinearGradient(0,0,0,128);
  if(variant==='night'){
   grad.addColorStop(0,'#0b1930');grad.addColorStop(.52,'#1a2a3b');
   grad.addColorStop(.57,'#2d3747');grad.addColorStop(1,'#111a28');
  }else if(variant==='dusk'){
   grad.addColorStop(0,'#4e6584');grad.addColorStop(.52,'#d19f7d');
   grad.addColorStop(.57,'#687980');grad.addColorStop(1,'#263443');
  }else{
   grad.addColorStop(0,'#8dc1d7');grad.addColorStop(.52,'#d7e5df');
   grad.addColorStop(.57,'#95a7a5');grad.addColorStop(1,'#243b4b');
  }
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
  // Sky highlights are reflection probes, NOT buildings inserted in the OSM map.
  ctx.fillStyle=variant==='night'?'rgba(147,175,209,.16)':'rgba(255,255,255,.62)';
  if(face%2===0)ctx.fillRect(15,35,7,30);
  ctx.fillStyle='rgba(22,39,50,.72)';
  for(let i=0;i<8;i++){
   const h=10+((i*37+face*13)%31);
   ctx.fillRect(i*18,82-h,14,h+40);
  }
  faces.push(canvas);
 }
 const cube=new THREE.CubeTexture(faces);
 cube.colorSpace=THREE.SRGBColorSpace;
 cube.needsUpdate=true;
 horizonCubes.set(variant,cube);
 return cube;
}
export function applyRendererQuality(renderer,params){
 renderer.setPixelRatio(params.pixelRatio);
 renderer.toneMapping=THREE.ACESFilmicToneMapping;
 renderer.toneMappingExposure=1.15;
 renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.shadowMap.enabled=params.shadows;
 renderer.shadowMap.type=THREE.PCFSoftShadowMap;
}
