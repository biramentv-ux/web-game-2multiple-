import * as THREE from '/vendor/three.module.js';
import {postfxAllowed,bloomSettings,edgeSmoothingPolicy,createPostfxBudget} from '/postfx_policy.js';
// WebGL-only cosmetic chain. No game state, lighting physics or network traffic.
let libPromise;
function library(){return libPromise??=import('/vendor/postprocessing.module.js');}
export function createAdaptivePostfx(){
 let composer=null,bloom=null,fxaa=null,renderer=null,scene=null,camera=null;
 let quality='medium',mobile=false,disposed=false,token=0;
 let budget=createPostfxBudget(),nativeAutoClear;
 function safeDispose(resource){
  try{resource?.dispose?.();}
  catch(error){console.warn('Postfx cleanup failure:',String(error?.message||error));}
 }
 function releaseComposer(){
  const previous=composer;composer=null;bloom=null;fxaa=null;
  safeDispose(previous);
  if(renderer&&nativeAutoClear!==undefined)renderer.autoClear=nativeAutoClear;
 }
 function renderNative(){
  const previous=renderer.autoClear;
  try{
   if(nativeAutoClear!==undefined)renderer.autoClear=nativeAutoClear;
   renderer.render(scene,camera);
  }finally{if(nativeAutoClear!==undefined)renderer.autoClear=previous;}
 }
 async function attach({renderer:r,scene:s,camera:c,quality:q='medium',mobile:m=false}={}){
  dispose();
  disposed=false;
  budget=createPostfxBudget();
  renderer=r;scene=s;camera=c;quality=q;mobile=m;
  nativeAutoClear=r?.autoClear;
  const generation=++token;
  if(!postfxAllowed({quality,mobile})||!r||!s||!c)return false;
  let candidate=null,pendingPass=null,looseEffects=[];
  try{
   const {EffectComposer,RenderPass,EffectPass,BloomEffect,FXAAEffect,VignetteEffect}=await library();
   if(generation!==token||disposed||renderer!==r||scene!==s)return false;
   candidate=new EffectComposer(r,{frameBufferType:THREE.HalfFloatType});
   pendingPass=new RenderPass(s,c);candidate.addPass(pendingPass);pendingPass=null;
   const b=new BloomEffect(bloomSettings(12,'clear',q));looseEffects.push(b);
   const aa=edgeSmoothingPolicy({quality:q,mobile:m}).enabled?new FXAAEffect():null;
   if(aa)looseEffects.push(aa);
   // Graphics 5.2: FXAA / subtle vignette and Bloom share ONE EffectPass.
   // The fallback renderer retains native MSAA on desktop.
   const vignette=q==='ultra'&&!m&&VignetteEffect?
     new VignetteEffect({offset:.42,darkness:.25}):null;
   if(vignette)looseEffects.push(vignette);
   // Film color treatment shares the same existing pass. Low/phone = zero.
   pendingPass=vignette?new EffectPass(c,b,aa,vignette):
     aa?new EffectPass(c,b,aa):new EffectPass(c,b);
   looseEffects=[]; // The EffectPass now owns its effects.
   candidate.addPass(pendingPass);pendingPass=null;
   composer=candidate;bloom=b;fxaa=aa;
   return true;
  }catch(error){
   if(generation!==token||disposed||renderer!==r||scene!==s)return false;
   console.warn('Postprocessing disabled:',String(error?.message||error));
   // addPass initializes before registering a pass; dispose unowned resources too.
   if(pendingPass&&!candidate?.passes?.includes(pendingPass))safeDispose(pendingPass);
   for(const effect of looseEffects)safeDispose(effect);
   safeDispose(candidate);releaseComposer();
   return false;
  }
 }
 function render(dt,p95,{hour=12,weather='clear'}={}){
  if(!renderer||!scene||!camera)return false;
  if(!composer||!budget.allow({quality,mobile,p95,dt})){
   renderNative();return false;
  }
  const settings=bloomSettings(hour,weather,quality);
  if(bloom?.luminanceMaterial?.threshold!==undefined)
   bloom.luminanceMaterial.threshold=settings.luminanceThreshold;
  if(bloom?.intensity!==undefined)bloom.intensity=settings.intensity;
  let renderState=null;
  try{
   if(typeof renderer.getRenderTarget==='function'&&typeof renderer.setRenderTarget==='function'){
    renderState=[renderer.getRenderTarget(),renderer.getActiveCubeFace(),renderer.getActiveMipmapLevel()];
   }
   composer.render(Math.min(.05,Math.max(0,Number(dt)||0)));
   return true;
  }catch(error){
   console.warn('Postfx draw failure; using native WebGL:',String(error?.message||error));
   if(renderState){
    try{renderer.setRenderTarget(...renderState);}
    catch(restoreError){console.warn('Postfx target restore failure:',String(restoreError?.message||restoreError));}
   }
   releaseComposer();renderNative();
   return false;
  }
 }
 function resize(width,height){
  if(composer&&width>0&&height>0)composer.setSize(width,height);
 }
 function dispose(){
  token++;
  releaseComposer();
  renderer=null;scene=null;camera=null;nativeAutoClear=undefined;
  disposed=true;
  budget.reset();
 }
 return {attach,render,resize,dispose,
  budgetStats:()=>budget.stats(),
  get active(){return !!composer&&!disposed;},
  get edgeSmoothing(){return !!fxaa&&!disposed;}};
}
