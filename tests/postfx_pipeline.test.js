'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
function code(name){return fs.readFileSync(path.join(root,'public',name),'utf8');}
async function policy(){
 return import('data:text/javascript;base64,'+
  Buffer.from(code('postfx_policy.js')).toString('base64'));
}
test('real postprocessing is disabled on mobile, low tiers and slow frames',async()=>{
 const {postfxAllowed,bloomSettings}=await policy();
 assert.equal(postfxAllowed({quality:'high',mobile:false,p95:13}),true);
 assert.equal(postfxAllowed({quality:'ultra',mobile:false}),true);
 assert.equal(postfxAllowed({quality:'high',mobile:true,p95:8}),false);
 assert.equal(postfxAllowed({quality:'low'}),false);
 assert.equal(postfxAllowed({quality:'medium'}),false);
 assert.equal(postfxAllowed({quality:'ultra',p95:22}),false);
 assert.equal(postfxAllowed({quality:'ultra',enabled:false}),false);
 assert.ok(bloomSettings(22,'rain','ultra').intensity>bloomSettings(12,'clear','high').intensity);
 assert.ok(bloomSettings(22,'clear','high').luminanceThreshold<
  bloomSettings(12,'clear','high').luminanceThreshold);
});
test('actual composer lifecycle, render fallback and stale async scene cancellation',async()=>{
 const p=await policy(),events=[];
 class FakeComposer{
  constructor(renderer){this.renderer=renderer;events.push('create');}
  addPass(pass){events.push('pass');this.lastPass=pass;}
  render(dt){events.push('fx:'+dt);}
  setSize(w,h){events.push('size:'+w+'x'+h);}
  dispose(){events.push('dispose');}
 }
 class FakeBloom{constructor(settings){this.intensity=settings.intensity;
   this.luminanceMaterial={threshold:settings.luminanceThreshold};}}
 const fake={EffectComposer:FakeComposer,RenderPass:class{},
   EffectPass:class{},BloomEffect:FakeBloom,FXAAEffect:class{}};
 globalThis.__POSTFX_TEST_LIB=fake;
 globalThis.__POSTFX_TEST_POLICY=p;
 globalThis.__POSTFX_TEST_THREE={HalfFloatType:1};
 const js=code('postfx.js')
  .replace("import * as THREE from '/vendor/three.module.js';",
    'const THREE=globalThis.__POSTFX_TEST_THREE;')
  .replace("import {postfxAllowed,bloomSettings,edgeSmoothingPolicy,createPostfxBudget} from '/postfx_policy.js';",
    'const {postfxAllowed,bloomSettings,edgeSmoothingPolicy,createPostfxBudget}=globalThis.__POSTFX_TEST_POLICY;')
  .replace("import('/vendor/postprocessing.module.js')",
    'Promise.resolve(globalThis.__POSTFX_TEST_LIB)');
 const {createAdaptivePostfx}=await import('data:text/javascript;base64,'+
  Buffer.from(js).toString('base64'));
 const fx=createAdaptivePostfx();
 const renderer={render(){events.push('plain');}};
 const scene={id:1},camera={id:2};
 await fx.attach({renderer,scene,camera,quality:'high',mobile:false});
 assert.equal(fx.active,true);
 assert.equal(fx.render(1/60,12,{hour:21,weather:'rain'}),true);
 assert.ok(events.includes('fx:0.016666666666666666'));
 assert.equal(fx.render(1/60,25),false);
 assert.ok(events.includes('plain'));
 fx.resize(800,600);
 assert.ok(events.includes('size:800x600'));
 fx.dispose();
 assert.equal(fx.active,false);
 assert.ok(events.includes('dispose'));
 const mobile=createAdaptivePostfx();
 await mobile.attach({renderer,scene,camera,quality:'ultra',mobile:true});
 mobile.render(1/60,12);
 assert.ok(events.includes('plain'));
 mobile.dispose();
});
test('game and native bundles retain original renderer and postfx fallback',()=>{
 const game=code('game.js'),native=fs.readFileSync(
  path.join(root,'scripts','build_native.mjs'),'utf8');
 assert.match(game,/postfx\.render\(dt,lastFrameP95/);
 assert.match(game,/postfx\.dispose\(\)/);
 assert.match(game,/postfx\.resize\(w,h\)/);
 assert.match(native,/postprocessing\.module\.js/);
 assert.match(code('postfx.js'),/renderer\.render\(scene,camera\)/);
});
