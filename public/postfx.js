import * as THREE from '/vendor/three.module.js';
import {postfxAllowed,bloomSettings,edgeSmoothingPolicy,createPostfxBudget} from '/postfx_policy.js';
// WebGL-only cosmetic chain. No game state, lighting physics or network traffic.
let libPromise;
function library(){return libPromise??=import('/vendor/postprocessing.module.js');}
export function createAdaptivePostfx(){
 let composer=null,bloom=null,fxaa=null,renderer=null,scene=null,camera=null;
 let quality='medium',mobile=false,disposed=false,token=0;
 let budget=createPostfxBudget();
 async function attach({renderer:r,scene:s,camera:c,quality:q='medium',mobile:m=false}={}){
  dispose();
  disposed=false;
  budget=createPostfxBudget();
  renderer=r;scene=s;camera=c;quality=q;mobile=m;
  const generation=++token;
  if(!postfxAllowed({quality,mobile})||!r||!s||!c)return false;
  try{
   const {EffectComposer,RenderPass,EffectPass,BloomEffect,FXAAEffect,VignetteEffect}=await library();
   if(generation!==token||disposed||renderer!==r||scene!==s)return false;
   const fx=new EffectComposer(r,{frameBufferType:THREE.HalfFloatType});
   fx.addPass(new RenderPass(s,c));
   const b=new BloomEffect(bloomSettings(12,'clear',q));
   const aa=edgeSmoothingPolicy({quality:q,mobile:m}).enabled?new FXAAEffect():null;
   // Graphics 5.2: FXAA / subtle vignette and Bloom share ONE EffectPass.
   // The fallback renderer retains native MSAA on desktop.
   const vignette=q==='ultra'&&!m&&VignetteEffect?
     new VignetteEffect({offset:.42,darkness:.25}):null;
   // Film color treatment shares the same existing pass. Low/phone = zero.
   fx.addPass(vignette?new EffectPass(c,b,aa,vignette):
     aa?new EffectPass(c,b,aa):new EffectPass(c,b));
   composer=fx;bloom=b;fxaa=aa;
   return true;
  }catch(error){
   console.warn('Postprocessing disabled:',String(error?.message||error));
   composer?.dispose();composer=null;bloom=null;fxaa=null;
   return false;
  }
 }
 function render(dt,p95,{hour=12,weather='clear'}={}){
  if(!renderer||!scene||!camera)return false;
  if(!composer||!budget.allow({quality,mobile,p95,dt})){
   renderer.render(scene,camera);return false;
  }
  const settings=bloomSettings(hour,weather,quality);
  if(bloom?.luminanceMaterial?.threshold!==undefined)
   bloom.luminanceMaterial.threshold=settings.luminanceThreshold;
  if(bloom?.intensity!==undefined)bloom.intensity=settings.intensity;
  try{
   composer.render(Math.min(.05,Math.max(0,Number(dt)||0)));
   return true;
  }catch(error){
   console.warn('Postfx draw failure; using native WebGL:',String(error?.message||error));
   composer?.dispose();composer=null;bloom=null;fxaa=null;
   renderer.render(scene,camera);
   return false;
  }
 }
 function resize(width,height){
  if(composer&&width>0&&height>0)composer.setSize(width,height);
 }
 function dispose(){
  token++;
  composer?.dispose();composer=null;bloom=null;fxaa=null;
  renderer=null;scene=null;camera=null;
  disposed=true;
  budget.reset();
 }
 return {attach,render,resize,dispose,
  budgetStats:()=>budget.stats(),
  get active(){return !!composer&&!disposed;},
  get edgeSmoothing(){return !!fxaa&&!disposed;}};
}
