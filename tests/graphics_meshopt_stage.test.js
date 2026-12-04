'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
test('six Meshopt variants are exact-SHA bound to original first-party car GLBs',async()=>{
 const original=JSON.parse(await fs.readFile(path.join(root,
  'public/assets/vehicles3d/manifest.json'),'utf8'));
 const compressed=JSON.parse(await fs.readFile(path.join(root,
  'public/assets/vehicles3d-meshopt/manifest.json'),'utf8'));
 assert.equal(compressed.productionDefault,false);
 assert.equal(compressed.assets.length,6);
 for(const entry of compressed.assets){
  const source=original.vehicles[entry.id].lods[entry.lod];
  assert.equal(entry.uncompressedSha256,source.sha256);
  const bytes=await fs.readFile(path.join(root,'public',entry.src));
  assert.equal(bytes.length,entry.bytes);
  assert.equal(sha(bytes),entry.sha256);
  assert.ok(bytes.length<source.bytes*.8,'Meshopt size should be at least 20% smaller');
  const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());
  assert.deepEqual(json.extensionsRequired,['EXT_meshopt_compression']);
  assert.ok(json.bufferViews.some(b=>b.extensions?.EXT_meshopt_compression));
  assert.equal(json.images.length,4);
  assert.ok(json.images.every(i=>i.mimeType==='image/png'&&!i.uri));
  assert.equal(json.buffers.some(b=>b.uri),false);
 }
});
test('independent glTF-Transform decoder validates 6 original compressed cars',async()=>{
 const {execFileSync}=require('node:child_process');
 const result=execFileSync(process.execPath,
  [path.join(root,'scripts/verify_graphics_meshopt.mjs')],
  {cwd:root,timeout:45000,encoding:'utf8'});
 assert.match(result,/Verified 6\/6 optional original Meshopt GLBs/);
});
test('browser compressed parser rejects external URLs, unexpected extensions and stale manifests',async()=>{
 let content=await fs.readFile(path.join(root,'public/graphics4_meshopt.js'),'utf8');
 const {inspectOptimizedManifest,inspectMeshoptCarGlb}=await import(
  'data:text/javascript;base64,'+Buffer.from(content).toString('base64'));
 const manifest=JSON.parse(await fs.readFile(path.join(root,
  'public/assets/vehicles3d-meshopt/manifest.json'),'utf8'));
 const candidate=manifest.assets[0];
 assert.equal(inspectOptimizedManifest(manifest,
  {id:candidate.id,lod:candidate.lod,sourceSha:candidate.uncompressedSha256}).sha256,
  candidate.sha256);
 assert.throws(()=>inspectOptimizedManifest(manifest,
  {id:candidate.id,lod:candidate.lod,sourceSha:'f'.repeat(64)}));
 const b=await fs.readFile(path.join(root,'public',candidate.src));
 const ab=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
 const doc=inspectMeshoptCarGlb(ab,{id:candidate.id,lod:candidate.lod});
 assert.ok(doc.extensionsRequired.includes('EXT_meshopt_compression'));
 assert.throws(()=>inspectMeshoptCarGlb(new ArrayBuffer(300),
  {id:candidate.id,lod:candidate.lod}));
});
