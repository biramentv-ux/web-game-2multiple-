'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {once}=require('node:events');
const {server}=require('../server');

const source=fs.readFileSync(path.join(__dirname,'..','public','polyfork.js'),'utf8');
async function loadLogic(){
  const sourceWithoutThree=source.replace(/^import \* as THREE from '\/vendor\/three\.module\.js';\s*/,'');
  if(sourceWithoutThree===source)throw new Error('Unsupported Polyfork source import');
  return import('data:text/javascript;base64,'+Buffer.from(sourceWithoutThree).toString('base64'));
}
function makeGlb(json){
  const payload=Buffer.from(JSON.stringify(json));
  const size=Math.ceil(payload.length/4)*4;
  const buffer=new ArrayBuffer(20+size);
  const bytes=new Uint8Array(buffer);
  const view=new DataView(buffer);
  view.setUint32(0,0x46546c67,true);
  view.setUint32(4,2,true);
  view.setUint32(8,20+size,true);
  view.setUint32(12,size,true);
  view.setUint32(16,0x4e4f534a,true);
  bytes.set(payload,20);
  for(let i=payload.length;i<size;i++)bytes[20+i]=32;
  return buffer;
}

test('curated free Polyfork skin allowlist cannot construct arbitrary remote model URLs',async()=>{
  const m=await loadLogic();
  assert.equal(m.SKINS.length,12);
  assert.equal(m.SKINS.filter(s=>s.source==='khronos').length,3);
  assert.equal(m.SKINS.filter(s=>s.source==='dyrak3d').length,3);
  assert.equal(m.SKINS.filter(s=>s.source==='dyrak-procedural').length,2);
  assert.equal(m.safeSkinId('dyrak-vortex-gt'),'dyrak-vortex-gt');
  assert.equal(m.assetGlbUrl('dyrak-vortex-gt'),null);
  assert.equal(m.assetPageUrl('dyrak-vortex-gt'),null);
  assert.equal(m.safeSkinId('dyrak-obsidian-rs'),'dyrak-obsidian-rs');
  assert.equal(m.assetGlbUrl('dyrak-obsidian-rs'),null);assert.equal(m.assetPageUrl('dyrak-obsidian-rs'),null);
  assert.ok(m.SKINS.filter(s=>s.source==='dyrak3d').every(s=>m.assetGlbUrl(s.id)===null));
  assert.equal(m.assetGlbUrl('khronos-concept-carmine'),null);
  assert.equal(m.safeSkinId('invalid-id'),'procedural');
  assert.equal(m.assetGlbUrl('invalid-id'),null);
  assert.equal(m.assetGlbUrl('procedural'),null);
  assert.equal(m.assetGlbUrl('hatchback-80s-e95554'),
    'https://polyfork.dev/cdn/hatchback-80s-e95554.glb');
  assert.equal(m.assetPageUrl('boxy-sedan-70s-7d55f7'),
    'https://polyfork.dev/asset/boxy-sedan-70s-7d55f7');
  assert.ok(m.SKINS.every(s=>s.asset===null||/^[a-z0-9-]+$/.test(s.asset)));
});
test('GLB preflight validates binary framing, size and rejects external asset URIs',async()=>{
  const m=await loadLogic();
  const valid=makeGlb({asset:{version:'2.0'},scenes:[{nodes:[]}],buffers:[],images:[]});
  assert.equal(m.inspectGlb(valid).asset.version,'2.0');
  assert.throws(()=>m.inspectGlb(new ArrayBuffer(0)),/невалиден/);
  const tampered=valid.slice(0);
  new DataView(tampered).setUint32(8,999,true);
  assert.throws(()=>m.inspectGlb(tampered),/GLB/);
  const badImage=makeGlb({asset:{version:'2.0'},images:[{uri:'https://third-party.invalid/track.png'}]});
  assert.throws(()=>m.inspectGlb(badImage),/външни/);
  const badBuffer=makeGlb({asset:{version:'2.0'},buffers:[{uri:'../../../api/secrets'}]});
  assert.throws(()=>m.inspectGlb(badBuffer),/външни/);
  assert.throws(()=>m.inspectGlb(new ArrayBuffer(m.MAX_GLB_BYTES+1)),/голям/);
});
test('standard Dyrak visuals require zero CDN requests, preserve offline fallback',async()=>{
  const m=await loadLogic();
  let called=0;
  const old=global.fetch;
  global.fetch=async()=>{called++;throw new Error('External CDN unavailable');};
  const statuses=[];
  try{
    const skins=m.createPolyforkSkins(text=>statuses.push(text));
    await skins.select('procedural');
    assert.equal(skins.selected,'procedural');
    assert.equal(called,0);
    await skins.select('muscle-car-60s-524d46');
    assert.equal(skins.selected,'procedural');
    assert.equal(called,1);
    assert.ok(statuses.at(-1).includes('стандартния'));
  }finally{global.fetch=old;}
});
test('HTML import map and optional 3D loader are served only through allowed local paths',async()=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const home=await (await fetch(base+'/')).text();
    assert.match(home,/type="importmap"/);
    assert.match(home,/id="polyfork-skin"/);
    assert.match(home,/hatchback-80s-e95554/);
    assert.match(home,/value="dyrak-vortex-gt"/);
    assert.match(home,/value="dyrak-obsidian-rs"/);
    const paths=['/polyfork.js','/vortex_gt.js','/obsidian_rs.js',
      '/vendor/addons/loaders/GLTFLoader.js',
      '/vendor/addons/utils/BufferGeometryUtils.js'];
    for(const entry of paths){
      const response=await fetch(base+entry);
      assert.equal(response.status,200,entry);
      assert.match(response.headers.get('content-type'),/javascript/,entry);
      assert.ok((await response.text()).length>500,entry);
    }
    const unauthorized=await fetch(base+'/vendor/addons/../../../../package.json');
    // URL normalization may map to /package.json, but access is still confined
    // to the public directory by the existing static-file guard.
    assert.equal(unauthorized.status,404);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
