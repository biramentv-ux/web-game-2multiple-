'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const root=path.join(__dirname,'..');
async function policy(){
 return import('data:text/javascript;base64,'+
  Buffer.from(await fs.readFile(path.join(root,'public','postfx_policy.js'),'utf8')).toString('base64'));
}
test('adaptive postprocessing drops excessive P95 instantly and delays re-enabling',async()=>{
 const {createPostfxBudget}=await policy();
 const fx=createPostfxBudget({cooldownSeconds:3,recoverSeconds:.8});
 assert.equal(fx.allow({quality:'high',p95:14,dt:.05}),true);
 assert.equal(fx.allow({quality:'high',p95:31,dt:.05}),false);
 assert.equal(fx.stats().throttles,1);
 for(let i=0;i<20;i++)assert.equal(fx.allow({quality:'high',p95:13,dt:.05}),false);
 assert.equal(fx.stats().blocked,true);
 let enabled=false;
 for(let i=0;i<90;i++)if(fx.allow({quality:'high',p95:13,dt:.05})){enabled=true;break;}
 assert.equal(enabled,true);
 assert.equal(fx.stats().blocked,false);
 assert.equal(fx.stats().throttles,1);
 assert.equal(fx.stats().recoveries,1);
});
test('postprocessing budget never enables mobile, slow GPU, or unmeasured recovery',async()=>{
 const {createPostfxBudget}=await policy();
 const b=createPostfxBudget({cooldownSeconds:2,recoverSeconds:1});
 assert.equal(b.allow({quality:'low',p95:8}),false);
 assert.equal(b.allow({quality:'ultra',mobile:true,p95:8}),false);
 assert.equal(b.allow({quality:'high',p95:25}),false);
 for(let i=0;i<180;i++)assert.equal(b.allow({quality:'high',p95:18,dt:1/60}),false);
 assert.equal(b.stats().blocked,true,'frames above recovery threshold must not silently restore bloom');
 for(let i=0;i<180;i++)b.allow({quality:'high',p95:15,dt:1/60});
 assert.equal(b.stats().blocked,false);
 b.reset();assert.equal(b.stats().blocked,false);
});
test('night, wet road and optional bloom remain GPU-only with server authority unchanged',async()=>{
 const {bloomSettings,postfxAllowed}=await policy();
 assert.ok(bloomSettings(22,'rain','ultra').intensity>bloomSettings(12,'clear','high').intensity);
 assert.equal(postfxAllowed({quality:'medium',mobile:false}),false);
 const playerPhysics=await fs.readFile(path.join(root,'src/osm/physics6dof.js'),'utf8');
 assert.doesNotMatch(playerPhysics,/postprocessing|BloomEffect|createPostfxBudget/);
});
