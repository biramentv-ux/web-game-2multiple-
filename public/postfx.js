import * as THREE from '/vendor/three.module.js';
import {postfxAllowed,bloomSettings,createPostfxBudget} from '/postfx_policy.js';
// WebGL-only cosmetic chain. No game state, lighting physics or network traffic.
let libPromise;
function library(){return libPromise??=import('/vendor/postprocessing.module.js');}
export function createAdaptivePostfx(){
 let composer=null,bloom=null,renderer=null,scene=null,camera=null;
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
   const {EffectComposer,RenderPass,EffectPass,BloomEffect}=await library();
   if(generation!==token||disposed||renderer!==r||scene!==s)return false;
   const fx=new EffectComposer(r,{frameBufferType:THREE.HalfFloatType});
   fx.addPass(new RenderPass(s,c));
   const b=new BloomEffect(bloomSettings(12,'clear',q));
   fx.addPass(new EffectPass(c,b));
   composer=fx;bloom=b;
   return true;
  }catch(error){
   console.warn('Postprocessing disabled:',String(error?.message||error));
   composer?.dispose();composer=null;bloom=null;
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
  composer.render(Math.min(.05,Math.max(0,Number(dt)||0)));
  return true;
 }
 function resize(width,height){
  if(composer&&width>0&&height>0)composer.setSize(width,height);
 }
 function dispose(){
  token++;
  composer?.dispose();composer=null;bloom=null;
  renderer=null;scene=null;camera=null;
  disposed=true;
  budget.reset();
 }
 return {attach,render,resize,dispose,
  budgetStats:()=>budget.stats(),
  get active(){return !!composer&&!disposed;}};
}
