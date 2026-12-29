'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

async function load(failAt){
 const events=[];let failure=failAt,activeTarget=null,activeFace=0,activeMip=0;
 const renderer={autoClear:true,
  getRenderTarget:()=>activeTarget,getActiveCubeFace:()=>activeFace,getActiveMipmapLevel:()=>activeMip,
  setRenderTarget(t,f=0,m=0){activeTarget=t;activeFace=f;activeMip=m;},
  render(){events.push(['plain',this.autoClear,activeTarget,activeFace,activeMip]);}
 };
 class Disposable {constructor(name){this.name=name;events.push(['create',name]);}dispose(){events.push(['dispose',this.name]);}}
 class FakeComposer extends Disposable {
  constructor(r){super('composer');this.renderer=r;this.passes=[];r.autoClear=false;}
  addPass(p){if(failure==='attach'&&p.name==='effect-pass')throw new Error('test attach error');this.passes.push(p);}
  render(){events.push(['fx',this.renderer.autoClear]);if(failure==='draw'){renderer.setRenderTarget('internal',2,3);throw new Error('test draw error');}}
  dispose(){for(const pass of this.passes)pass.dispose();super.dispose();}
 }
 class RenderPass extends Disposable {constructor(){super('render-pass');}}
 class BloomEffect extends Disposable {constructor(){super('bloom');}}
 class FXAAEffect extends Disposable {constructor(){super('fxaa');}}
 class VignetteEffect extends Disposable {constructor(){super('vignette');}}
 class EffectPass extends Disposable {constructor(camera,...effects){super('effect-pass');this.effects=effects;}dispose(){for(const effect of this.effects)effect.dispose();super.dispose();}}
 const policySrc=fs.readFileSync(require.resolve('../public/postfx_policy.js'),'utf8');
 const p=await import('data:text/javascript;base64,'+Buffer.from(policySrc).toString('base64'));
 globalThis.__POSTFX_FALLBACK_LIB={EffectComposer:FakeComposer,RenderPass,EffectPass,BloomEffect,FXAAEffect,VignetteEffect};
 globalThis.__POSTFX_FALLBACK_POLICY=p;
 const js=fs.readFileSync(require.resolve('../public/postfx.js'),'utf8')
  .replace("import * as THREE from '/vendor/three.module.js';",'const THREE={HalfFloatType:1};')
  .replace("import {postfxAllowed,bloomSettings,edgeSmoothingPolicy,createPostfxBudget} from '/postfx_policy.js';",'const {postfxAllowed,bloomSettings,edgeSmoothingPolicy,createPostfxBudget}=globalThis.__POSTFX_FALLBACK_POLICY;')
  .replace("import('/vendor/postprocessing.module.js')",'Promise.resolve(globalThis.__POSTFX_FALLBACK_LIB)')
  +'\n// independent test '+failAt;
 const {createAdaptivePostfx}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const fx=createAdaptivePostfx(),args={renderer,scene:{},camera:{},quality:'ultra'};
 return {fx,args,renderer,events,fail:what=>failure=what};
}
test('budget fallback temporarily restores native autoClear and preserves composer render state',async()=>{
 const h=await load('budget');assert.equal(await h.fx.attach(h.args),true);
 assert.equal(h.renderer.autoClear,false);
 assert.equal(h.fx.render(1/60,30),false);
 assert.deepEqual(h.events.at(-1),['plain',true,null,0,0]);
 assert.equal(h.renderer.autoClear,false);
 h.fx.dispose();assert.equal(h.renderer.autoClear,true);
});
test('failed effect attachment disposes unattached pass and its effects plus composer, restores clear state',async()=>{
 const h=await load('attach');assert.equal(await h.fx.attach(h.args),false);
 for(const name of ['effect-pass','bloom','fxaa','vignette','render-pass','composer']){
  assert.equal(h.events.filter(e=>e[0]==='dispose'&&e[1]===name).length,1,name);
 }
 assert.equal(h.renderer.autoClear,true);assert.equal(h.fx.active,false);
 h.fx.render(1/60,12);assert.deepEqual(h.events.at(-1),['plain',true,null,0,0]);
 h.fail('none');assert.equal(await h.fx.attach(h.args),true);h.fx.dispose();assert.equal(h.renderer.autoClear,true);
});
test('failed composer drawing restores prior render target, face, mip and native clear before fallback',async()=>{
 const h=await load('draw');assert.equal(await h.fx.attach(h.args),true);
 h.renderer.setRenderTarget('original',1,2);
 assert.equal(h.fx.render(1/60,10),false);
 assert.deepEqual(h.events.at(-1),['plain',true,'original',1,2]);
 assert.equal(h.fx.active,false);assert.equal(h.renderer.autoClear,true);
 h.fx.dispose();assert.equal(h.events.filter(e=>e[0]==='dispose'&&e[1]==='composer').length,1);
});
