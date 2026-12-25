/* DYRAK original procedural asphalt albedo, micro-normal and roughness maps.
 * HIGH 512² / ULTRA 1024², desktop only. Low/medium/touch retain their original canvas material.
 * Each texture is created once and shared across real OSM tiles, with exactly
 * repeating UVs, no geodata invention and no network/third-party assets.
 * The three maps share one periodic aggregate field, unchanged 12-metre world UV.
 * Albedo is sRGB; normal and roughness remain linear non-color data. */
import * as THREE from '/vendor/three.module.js';

const cache=new Map();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function roadMicroPolicy({quality='medium',mobile=false}={}){
 const tier=!mobile&&['high','ultra'].includes(quality)?quality:'fallback';
 const size=tier==='ultra'?1024:tier==='high'?512:0;
 return Object.freeze({enabled:size>0,tier,resolution:size,
  normalStrength:tier==='ultra'?.22:tier==='high'?.16:0,
  // Two RGBA textures, 4 bytes per pixel, excluding generated mipmaps.
  baseTextureBytes:size*size*8,
  // The new albedo replaces the existing CanvasTexture: 3 maps as before.
  surfaceTextureBytes:size*size*12,
  maxTextureAllocations:size>0?3:0
 });
}
function dataTexture(data,size,quality,color=false){
 const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
 texture.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
 texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 texture.magFilter=THREE.LinearFilter;
 texture.minFilter=THREE.LinearMipmapLinearFilter;
 texture.anisotropy=quality==='ultra'?8:4;
 texture.generateMipmaps=true;
 texture.needsUpdate=true;
 texture.userData.sharedSofiaTexture=true;
 texture.userData.dyrakRoadMicro=true;
 return texture;
}
// Periodic, smooth value noise with independent seeded octave lattices.
// Unit-square sampling is resolution-independent; wrapped neighbors make the
// last texel as continuous with the first as any other pair.
function lattice(period,seed){
 const values=new Float32Array(period*period);
 let state=seed>>>0;
 for(let i=0;i<values.length;i++){
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  values[i]=(state>>>8)/16777215*2-1;
 }
 const sample=(u,v)=>{
  const x=u*period,y=v*period;
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const a=fx*fx*(3-2*fx),b=fy*fy*(3-2*fy);
  const x0=((ix%period)+period)%period,y0=((iy%period)+period)%period;
  const x1=(x0+1)%period,y1=(y0+1)%period;
  const n00=values[y0*period+x0],n10=values[y0*period+x1],
   n01=values[y1*period+x0],n11=values[y1*period+x1];
  return (n00+(n10-n00)*a)*(1-b)+(n01+(n11-n01)*a)*b;
 };
 // Raster texel centres repeat the same axis calculation on every row/column.
 // Cache the exact horizontal interpolation for each lattice row at the
 // target resolution. Float64 preserves the original arithmetic, not a
 // quantized intermediate; vertical interpolation uses the same expression.
 sample.grid=size=>{
  const lo=new Uint16Array(size),hi=new Uint16Array(size),weight=new Float64Array(size);
  const row0=new Uint32Array(size),row1=new Uint32Array(size);
  for(let i=0;i<size;i++){
   const x=(i+.5)/size*period,ix=Math.floor(x),f=x-ix;
   lo[i]=((ix%period)+period)%period;hi[i]=(lo[i]+1)%period;
   weight[i]=f*f*(3-2*f);row0[i]=lo[i]*size;row1[i]=hi[i]*size;
  }
  const horizontal=new Float64Array(period*size);
  for(let y=0;y<period;y++)for(let x=0;x<size;x++){
   const n0=values[y*period+lo[x]],n1=values[y*period+hi[x]];
   horizontal[y*size+x]=n0+(n1-n0)*weight[x];
  }
  return (x,y)=>{
   const b=weight[y];
   return horizontal[row0[y]+x]*(1-b)+horizontal[row1[y]+x]*b;
  };
 };
 return sample;
}
let fields;
function surfaceFields(){
 // Keep the entire extra CPU-side generator lazy for Low/medium/touch.
 if(!fields)fields=[lattice(4,0xA72D4931),lattice(16,0x1149B6F3),
  lattice(64,0xB7D51CE9),lattice(256,0x9E3779B9)];
 return fields;
}
function combineSurface(broad,aged,chip,grain){
 // Restrained irregular aggregate, rather than sinusoidal stripes or
 // simulated OSM potholes/cracks. Dark binder and pale stones share relief.
 const aggregate=chip*.42+grain*.58;
 const shade=broad*5+aged*7+aggregate*13;
 return {shade,height:aged*7+aggregate*29,roughness:232+aged*4+aggregate*11};
}
export function sampleRoadSurface(u,v){
 const [patch,wear,chips,grains]=surfaceFields();
 return combineSurface(patch(u,v),wear(u,v),chips(u,v),grains(u,v));
}
function raster(size,quality){
 // The extra temporary grid is worthwhile only for the largest raster.
 let sampleAt=(x,y)=>sampleRoadSurface((x+.5)/size,(y+.5)/size);
 if(quality==='ultra'){
  const [patch,wear,chips,grains]=surfaceFields().map(field=>field.grid(size));
  sampleAt=(x,y)=>combineSurface(patch(x,y),wear(x,y),chips(x,y),grains(x,y));
 }
 const heights=new Float32Array(size*size);
 const albedoData=new Uint8Array(size*size*4),normalData=new Uint8Array(size*size*4),
  roughnessData=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const k=y*size+x,i=k*4;
  const sample=sampleAt(x,y);
  heights[k]=sample.height;
  albedoData[i]=clamp(Math.round(58+sample.shade),0,255);
  albedoData[i+1]=clamp(Math.round(61+sample.shade*.91),0,255);
  albedoData[i+2]=clamp(Math.round(65+sample.shade*.8),0,255);
  albedoData[i+3]=255;
  const rough=clamp(Math.round(sample.roughness),212,250);
  roughnessData[i]=rough;roughnessData[i+1]=rough;
  roughnessData[i+2]=rough;roughnessData[i+3]=255;
 }
 // Scale derivatives in texture-space so finer Ultra sampling does not
 // flatten the same world-sized aggregate relative to High.
 const intensity=2.2*(size/512);
 for(let y=0;y<size;y++){
  const prev=((y+size-1)%size)*size,next=((y+1)%size)*size;
  for(let x=0;x<size;x++){
   const k=y*size+x,i=k*4,l=y*size+((x+size-1)%size),
    r=y*size+((x+1)%size);
   const dx=(heights[r]-heights[l])/255*intensity;
   const dy=(heights[next+x]-heights[prev+x])/255*intensity;
   const inverse=1/Math.hypot(dx,dy,1);
   normalData[i]=clamp(Math.round(((-dx*inverse)*.5+.5)*255),0,255);
   normalData[i+1]=clamp(Math.round(((-dy*inverse)*.5+.5)*255),0,255);
   normalData[i+2]=clamp(Math.round((inverse*.5+.5)*255),0,255);
   normalData[i+3]=255;
  }
 }
 return {
  albedo:dataTexture(albedoData,size,quality,true),
  normal:dataTexture(normalData,size,quality),
  roughness:dataTexture(roughnessData,size,quality)
 };
}
export function sharedRoadMicroTextures({quality='medium',mobile=false}={}){
 const policy=roadMicroPolicy({quality,mobile});
 if(!policy.enabled)return null;
 if(!cache.has(policy.tier))cache.set(policy.tier,raster(policy.resolution,policy.tier));
 return cache.get(policy.tier);
}
export function roadMicroCacheStats(){
 return {tiers:[...cache.keys()].sort(),textures:cache.size*3,
  rawBytes:[...cache.keys()].reduce((s,k)=>s+roadMicroPolicy({quality:k}).surfaceTextureBytes,0)};
}
