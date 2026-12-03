/* Dyrak original procedural Sofia facade materials, not surveyed facades.
 * Uses source-authentic building footprints only. Maps, normal maps and
 * roughness maps are created offline within the client from seeded noise.
 * The maps have no network requests and are safe to reuse across streamed cells.
 */
import * as THREE from '/vendor/three.module.js';

const textureCache=new Map();
function makeRng(seed){let x=seed>>>0;return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);}
function clamp(v){return Math.max(0,Math.min(255,Math.round(v)));}
function mapsFor(quality='medium'){
 const key=['high','ultra'].includes(quality)?'high':'medium';
 if(textureCache.has(key))return textureCache.get(key);
 const size=key==='high'?256:128;
 const rng=makeRng(0x5F1A2),rough=new Uint8ClampedArray(size*size*4),
  normal=new Uint8ClampedArray(size*size*4),albedo=new Uint8ClampedArray(size*size*4);
 const heights=new Float32Array(size*size);
 // Weathered stucco plus fine plaster grain, with authored 2D horizontal banding.
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*size+x,u=x/size,v=y/size;
  const mortar=(Math.min(Math.abs((v*8)%1-.5),.5)<.023)?-.18:0;
  const patch=.025*Math.sin(u*19+v*7)+.035*Math.sin(u*9-v*24);
  heights[i]=.5+(rng()-.5)*.11+patch+mortar;
 }
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*size+x,idx=i*4;
  const h=heights[i],left=heights[y*size+(x+size-1)%size],
   right=heights[y*size+(x+1)%size],
   top=heights[((y+size-1)%size)*size+x],
   bottom=heights[((y+1)%size)*size+x];
  const nx=(left-right)*2,ny=(top-bottom)*2;
  const len=Math.hypot(nx,ny,1);
  // Neutral map modulates the actual OSM building palette (vertexColors).
  const tone=clamp(235+(h-.5)*105);
  albedo.set([tone,tone,clamp(tone-2),255],idx);
  const r=clamp(196+(h-.5)*42);
  rough.set([r,r,r,255],idx);
  normal.set([clamp(128+nx/len*127),clamp(128+ny/len*127),
   clamp(128+1/len*127),255],idx);
 }
 function toMap(bytes,colorSpace){
  const texture=new THREE.DataTexture(bytes,size,size,THREE.RGBAFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.colorSpace=colorSpace;
  texture.userData.sharedSofiaTexture=true;
  texture.needsUpdate=true;
  return texture;
 }
 const result={
  map:toMap(albedo,THREE.SRGBColorSpace),
  roughnessMap:toMap(rough,THREE.NoColorSpace),
  normalMap:toMap(normal,THREE.NoColorSpace)
 };
 textureCache.set(key,result);
 return result;
}
export function facadeMaterial(quality='medium'){
 if(quality==='low'){
  return new THREE.MeshStandardMaterial({
   vertexColors:true,side:THREE.DoubleSide,roughness:.94,metalness:0
  });
 }
 const maps=mapsFor(quality);
 return new THREE.MeshStandardMaterial({
  ...maps,
  vertexColors:true,side:THREE.DoubleSide,
  normalScale:new THREE.Vector2(.29,.29),
  roughness:.99,metalness:.015
 });
}
export function roofMaterial(quality='medium'){
 return new THREE.MeshStandardMaterial({
  vertexColors:true,side:THREE.DoubleSide,roughness:.88,metalness:0
 });
}
// No persistent per-tile textures; cache only two static source-independent maps.
export function facadeTextureCacheSize(){return textureCache.size;}
