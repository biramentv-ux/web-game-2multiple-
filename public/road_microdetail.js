/* DYRAK original procedural asphalt micro-normal and roughness maps.
 * HIGH 512² / ULTRA 1024², desktop only. Low/medium/touch get 0 new maps.
 * Each texture is created once and shared across real OSM tiles, with exactly
 * repeating UVs, no geodata invention and no network/third-party assets.
 * Three.js treats normal + roughness as non-color data (NoColorSpace). */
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
  maxTextureAllocations:size>0?2:0
 });
}
function dataTexture(data,size,quality){
 const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
 texture.colorSpace=THREE.NoColorSpace;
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
function raster(size,quality){
 const heights=new Uint8Array(size*size);
 let rng=0x9E3779B9;
 for(let y=0;y<size;y++){
  for(let x=0;x<size;x++){
   rng=(Math.imul(rng,1664525)+1013904223)>>>0;
   // Deterministic asphalt aggregate. Edge data wraps around seams.
   const coarse=Math.sin(x*.076)*Math.sin(y*.092)*15+
     Math.sin((x+y)*.031)*7;
   heights[y*size+x]=clamp(Math.round(128+coarse+
     (((rng>>>16)&255)-127)*.16),0,255);
  }
 }
 const normalData=new Uint8Array(size*size*4),
  roughnessData=new Uint8Array(size*size*4);
 const intensity=quality==='ultra'?2.9:2.2;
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
   // Three's roughnessMap uses the green channel; dry asphalt stays rough.
   const rough=clamp(Math.round(232+(heights[k]-128)*.12),200,250);
   roughnessData[i]=rough;roughnessData[i+1]=rough;
   roughnessData[i+2]=rough;roughnessData[i+3]=255;
  }
 }
 return {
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
 return {tiers:[...cache.keys()].sort(),textures:cache.size*2,
  rawBytes:[...cache.keys()].reduce((s,k)=>s+roadMicroPolicy({quality:k}).baseTextureBytes,0)};
}
