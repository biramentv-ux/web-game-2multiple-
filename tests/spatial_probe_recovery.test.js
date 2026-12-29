'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const THREE=require('three');

async function loadProbe(){
 const code=fs.readFileSync(require.resolve('../public/sofia_spatial_reflections.js'),'utf8').replace("import * as THREE from '/vendor/three.module.js';","const THREE=globalThis.__TEST_PROBE_RECOVERY_THREE;");
 globalThis.__TEST_PROBE_RECOVERY_THREE=THREE;
 return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}

test('failed cube capture restores render target, cube face, mip level, XR and mipmaps before fallback and rate-limited retry',async()=>{
 const {createSpatialReflectionProbe}=await loadProbe();
 for(const [quality,interval] of [['high',7.5],['ultra',4.5]]){
  const probe=createSpatialReflectionProbe({quality});
  const scene=new THREE.Scene(),fallback=new THREE.CubeTexture(),position=new THREE.Vector3(14,20,19);
  const oldTarget=new THREE.WebGLRenderTarget(1,1);
  let target=oldTarget,face=4,mip=2,draws=0,fail=true;
  const renderer={
   coordinateSystem:THREE.WebGLCoordinateSystem,xr:{enabled:true},
   getRenderTarget:()=>target,getActiveCubeFace:()=>face,getActiveMipmapLevel:()=>mip,
   setRenderTarget(t,f=0,m=0){target=t;face=f;mip=m;},
   render(){draws++;if(fail&&face===2)throw new Error('simulated cube-face failure');}
  };
  const visible=new THREE.Object3D(),hidden=new THREE.Object3D();
  hidden.visible=false;scene.add(visible,hidden);
  const args={renderer,scene,position,baselineTexture:fallback,p95:8,exclude:[visible,hidden],nowSeconds:1};
  assert.equal(probe.update(args),false);
  assert.equal(draws,3);
  assert.equal(target,oldTarget);
  assert.equal(face,4);assert.equal(mip,2);assert.equal(renderer.xr.enabled,true);
  assert.equal(probe.texture.generateMipmaps,true);
  assert.equal(scene.environment,fallback);assert.equal(visible.visible,true);assert.equal(hidden.visible,false);
  assert.equal(probe.stats().captures,0);assert.equal(probe.stats().active,false);
  for(let t=1.55;t<1+interval;t+=.55){
   assert.equal(probe.update({...args,nowSeconds:t}),false);
   probe.restore(scene,fallback);
   assert.equal(draws,3);assert.equal(scene.environment,fallback);
  }
  fail=false;
  assert.equal(probe.update({...args,nowSeconds:1+interval}),true);
  assert.equal(draws,9);assert.equal(target,oldTarget);assert.equal(renderer.xr.enabled,true);
  assert.equal(probe.stats().captures,1);assert.equal(scene.environment,probe.texture);
  assert.equal(probe.update({...args,nowSeconds:1+interval*2}),false);
  assert.equal(draws,9);
  probe.dispose();oldTarget.dispose();fallback.dispose();
 }
});

test('probe invalidation allows immediate recovery and rejected performance gate does not consume attempt interval',async()=>{
 const {createSpatialReflectionProbe}=await loadProbe();
 const probe=createSpatialReflectionProbe({quality:'high'});
 const scene=new THREE.Scene(),fallback=new THREE.CubeTexture(),position=new THREE.Vector3();
 let calls=0,fail=true;
 const original=THREE.CubeCamera.prototype.update;
 THREE.CubeCamera.prototype.update=function(){calls++;if(fail)throw new Error('temporary');};
 try{
  const args={renderer:{},scene,position,baselineTexture:fallback,p95:20,nowSeconds:1};
  assert.equal(probe.update(args),false);assert.equal(calls,0);
  assert.equal(probe.update({...args,p95:8}),false);assert.equal(calls,1);
  assert.equal(probe.update({...args,p95:8,nowSeconds:2}),false);assert.equal(calls,1);
  probe.invalidate();fail=false;
  assert.equal(probe.update({...args,p95:8,nowSeconds:2}),true);assert.equal(calls,2);
 }finally{THREE.CubeCamera.prototype.update=original;probe.dispose();fallback.dispose();}
});
