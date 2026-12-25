/* Dyrak original procedural Sofia facade materials, not surveyed facades.
 * Uses source-authentic building footprints only. Maps, normal maps and
 * roughness maps are created offline within the client from seeded noise.
 * The maps have no network requests and are safe to reuse across streamed cells.
 */
import * as THREE from '/vendor/three.module.js';

const textureCache=new Map();
function makeRng(seed){let x=seed>>>0;return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);}
function clamp(v){return Math.max(0,Math.min(255,Math.round(v)));}
// Periodic, independently seeded plaster fields. Integer lattice periods
// keep all edges continuous while retaining neutral OSM vertex colors.
function periodicHash(periodX,periodY,seed){
 const wrap=(n,p)=>((n%p)+p)%p;
 return (i,j)=>{
  let h=(seed^Math.imul(wrap(i,periodX),0x9E3779B1)^
   Math.imul(wrap(j,periodY),0x85EBCA77))>>>0;
  h=Math.imul(h^(h>>>16),0x7FEB352D);
  h=Math.imul(h^(h>>>15),0x846CA68B);
  return ((h^(h>>>16))>>>0)/4294967295*2-1;
 };
}
function periodicField(u,v,periodX,periodY,seed){
 const x=u*periodX,y=v*periodY,ix=Math.floor(x),iy=Math.floor(y);
 const fx=x-ix,fy=y-iy,a=fx*fx*(3-2*fx),b=fy*fy*(3-2*fy);
 const hash=periodicHash(periodX,periodY,seed);
 const l=hash(ix,iy),r=hash(ix+1,iy),t=hash(ix,iy+1),q=hash(ix+1,iy+1);
 return (l+(r-l)*a)*(1-b)+(t+(q-t)*a)*b;
}
export function sampleFacadeSurface(u,v){
 const mottling=periodicField(u,v,5,5,0xFACADE);
 const runoff=periodicField(u,v,17,3,0xACED12);
 const plaster=periodicField(u,v,37,37,0xF1723);
 const grain=periodicField(u,v,113,113,0xD19A4);
 return surfaceValues(mottling,runoff,plaster,grain);
}
// The fixed texel-center raster repeats the same horizontal interpolation
// across many output rows. Keep Float64 intermediates and the original
// operation order; the arbitrary-coordinate sampler above stays unchanged.
function periodicRaster(size,periodX,periodY,seed){
 const hash=periodicHash(periodX,periodY,seed);
 const lattice=new Float64Array((periodX+1)*(periodY+1));
 for(let j=0;j<=periodY;j++)for(let i=0;i<=periodX;i++)
  lattice[j*(periodX+1)+i]=hash(i,j);
 const rows=new Float64Array((periodY+1)*size);
 const yBase=new Uint32Array(size),yBlend=new Float64Array(size);
 for(let x=0;x<size;x++){
  const t=(x+.5)/size*periodX,ix=Math.floor(t),f=t-ix,a=f*f*(3-2*f);
  for(let j=0;j<=periodY;j++){
   const k=j*(periodX+1)+ix,l=lattice[k],r=lattice[k+1];
   rows[j*size+x]=l+(r-l)*a;
  }
 }
 for(let y=0;y<size;y++){
  const t=(y+.5)/size*periodY,iy=Math.floor(t),f=t-iy;
  yBase[y]=iy*size;yBlend[y]=f*f*(3-2*f);
 }
 return (x,y)=>{
  const k=yBase[y]+x,b=yBlend[y];
  return rows[k]*(1-b)+rows[k+size]*b;
 };
}
function surfaceValues(mottling,runoff,plaster,grain){
 // Subtle smooth plaster weathering; no guessed masonry or specific real facade.
 // Fine relief and roughness share the same plaster structure.
 return {height:.5+plaster*.105+grain*.07,
  tone:235+mottling*9+runoff*5+plaster*6+grain*4,
  roughness:205+mottling*5+plaster*13+grain*8};
}
function mapsFor(quality='medium'){
 const key=['high','ultra'].includes(quality)?'high':'medium';
 if(textureCache.has(key))return textureCache.get(key);
 const size=key==='high'?256:128;
 const rng=makeRng(0x5F1A2),rough=new Uint8ClampedArray(size*size*4),
  normal=new Uint8ClampedArray(size*size*4),albedo=new Uint8ClampedArray(size*size*4);
 const heights=new Float32Array(size*size);
 // High/Ultra use seamless original plaster. Medium retains the legacy raster.
 if(key==='high'){
  const mottling=periodicRaster(size,5,5,0xFACADE);
  const runoff=periodicRaster(size,17,3,0xACED12);
  const plaster=periodicRaster(size,37,37,0xF1723);
  const grain=periodicRaster(size,113,113,0xD19A4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=y*size+x,idx=i*4;
   const sample=surfaceValues(mottling(x,y),runoff(x,y),plaster(x,y),grain(x,y));
   heights[i]=sample.height;
   const tone=clamp(sample.tone);
   albedo[idx]=albedo[idx+1]=tone;
   albedo[idx+2]=clamp(tone-2);albedo[idx+3]=255;
   const r=clamp(sample.roughness);
   rough[idx]=rough[idx+1]=rough[idx+2]=r;rough[idx+3]=255;
  }
 }else{
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const i=y*size+x,u=x/size,v=y/size;
   const mortar=(Math.min(Math.abs((v*8)%1-.5),.5)<.023)?-.18:0;
   const patch=.025*Math.sin(u*19+v*7)+.035*Math.sin(u*9-v*24);
   heights[i]=.5+(rng()-.5)*.11+patch+mortar;
  }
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
  if(key==='medium'){
   const tone=clamp(235+(h-.5)*105);
   albedo.set([tone,tone,clamp(tone-2),255],idx);
   const r=clamp(196+(h-.5)*42);
   rough.set([r,r,r,255],idx);
  }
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
