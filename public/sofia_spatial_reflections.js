/* Spatially local scene reflection probe for Sofia High / Ultra.
 * Unlike static skyboxes this samples actual currently streamed OSM meshes.
 * One 6-face update every few seconds, not SSR and not ray tracing.
 * Device-friendly quality gate and explicit dispose on map/quality changes.
 */
import * as THREE from '/vendor/three.module.js';

export function probePolicy({quality='medium',mobile=false,p95=null}={}){
 const enabled=!mobile&&(quality==='high'||quality==='ultra');
 const size=quality==='ultra'?128:64;
 const interval=quality==='ultra'?4.5:7.5;
 const minDistance=quality==='ultra'?14:24;
 const healthy=p95==null||Number.isFinite(p95)&&p95<=
  (quality==='ultra'?14:11);
 return {enabled,size,interval,minDistance,healthy};
}
export function createSpatialReflectionProbe({quality='medium',mobile=false}={}){
 const policy=probePolicy({quality,mobile});
 if(!policy.enabled)return {
  enabled:false,update:()=>false,dispose:()=>{},stats:()=>({enabled:false,captures:0})};
 const target=new THREE.WebGLCubeRenderTarget(policy.size,{
  type:THREE.UnsignedByteType,format:THREE.RGBAFormat,
  generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter
 });
 target.texture.colorSpace=THREE.SRGBColorSpace;
 target.texture.mapping=THREE.CubeReflectionMapping;
 const cube=new THREE.CubeCamera(.35,185,target);
 const previous=new THREE.Vector3();
 let lastAt=-1e9,captures=0,active=false,lastDurationMs=0,lastError='',disposable=false,
  lastScene=null;
 function invalidate(){lastAt=-1e9;active=false;}
 function update({renderer,scene,position,nowSeconds=0,baselineTexture,
   p95=null,exclude=[]}={}){
  if(disposable||!renderer||!scene||!position||!baselineTexture||
    !Number.isFinite(position.x)||!Number.isFinite(position.y)||
    !Number.isFinite(position.z))return false;
  const gate=probePolicy({quality,mobile,p95});
  if(!gate.healthy||nowSeconds-lastAt<gate.interval)return false;
  if(active&&position.distanceToSquared(previous)<gate.minDistance**2
    &&lastScene===scene)return false;
  // Even an unsuccessful six-face capture consumes the normal probe interval.
  // Explicit invalidation still allows an immediate refresh for a new lighting mode.
  lastAt=nowSeconds;
  const hidden=[];
  let renderState=null;
  try{
   // Avoid including self-reflection, and avoid a recursive cubemap feedback.
   for(const node of exclude){
    if(node&&node.visible){node.visible=false;hidden.push(node);}
   }
   scene.environment=baselineTexture;
   cube.position.set(position.x,position.y+1.6,position.z);
   scene.updateMatrixWorld(true);
   const started=performance.now();
   // CubeCamera restores these on success, but an interrupted face render can
   // leave the primary renderer targeting the probe with XR/mipmaps disabled.
   if(typeof renderer.getRenderTarget==='function'&&typeof renderer.setRenderTarget==='function'){
    renderState={target:renderer.getRenderTarget(),face:renderer.getActiveCubeFace(),
     mip:renderer.getActiveMipmapLevel(),xr:renderer.xr.enabled,
     generateMipmaps:target.texture.generateMipmaps};
   }
   cube.update(renderer,scene);
   lastDurationMs=performance.now()-started;
   previous.copy(position);captures++;active=true;lastScene=scene;
   scene.environment=target.texture;
   return true;
  }catch(e){
   // Shader/context failures must fail open to the tested horizon probe.
   lastError=String(e?.message||e).slice(0,180);
   if(renderState){
    target.texture.generateMipmaps=renderState.generateMipmaps;
    renderer.xr.enabled=renderState.xr;
    try{renderer.setRenderTarget(renderState.target,renderState.face,renderState.mip);}
    catch(restoreError){lastError=(lastError+'; restore: '+String(restoreError?.message||restoreError)).slice(0,180);}
   }
   scene.environment=baselineTexture;
   active=false;return false;
  }finally{
   for(const node of hidden)node.visible=true;
   // On a successful capture keep scene.environment=target; on failure revert.
   if(!active)scene.environment=baselineTexture;
  }
 }
 function restore(scene,baselineTexture){
  if(scene&&baselineTexture)scene.environment=active?target.texture:baselineTexture;
 }
 function dispose(){
  disposable=true;
  if(lastScene?.environment===target.texture)lastScene.environment=null;
  target.dispose();active=false;lastScene=null;
 }
 return {enabled:true,texture:target.texture,update,restore,invalidate,dispose,
  stats:()=>({enabled:true,captures,active,lastDurationMs,lastError,textureSize:policy.size})};
}
