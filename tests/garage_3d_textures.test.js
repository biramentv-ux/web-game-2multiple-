'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const hash=b=>createHash('sha256').update(b).digest('hex');
test('PBR textures are deterministic and have strictly bounded dimensions',async()=>{
 const {makeCarPbrMaps,encodePngRGBA}=await import('../scripts/garage_3d_textures.mjs');
 for(const id of ['street-fox','iron-v8','aero-r']){
  for(const lod of ['low','high']){
   const maps=makeCarPbrMaps(id,lod);
   assert.deepEqual(Object.keys(maps).sort(),
     lod==='high'?['carbonWeave','metallicRoughness','paintAlbedo','paintNormal']:
      ['metallicRoughness','paintAlbedo']);
   const again=makeCarPbrMaps(id,lod);
   for(const [name,img] of Object.entries(maps)){
    assert.equal(hash(img),hash(again[name]));
    assert.ok(img.length>100&&img.length<450000);
    assert.deepEqual([...img.subarray(0,8)],[137,80,78,71,13,10,26,10]);
    assert.equal(img.readUInt32BE(16),lod==='high'?512:128);
    assert.equal(img.readUInt32BE(20),lod==='high'?512:128);
    assert.equal(img[24],8);assert.equal(img[25],6);
   }
  }
 }
 assert.throws(()=>encodePngRGBA(1024,1024,()=>[1,2,3,4]),/budget/);
 assert.throws(()=>makeCarPbrMaps('attack','high'),/Unsupported/);
});
test('PBR maps are original images, not references to external resources',async()=>{
 const {makeCarPbrMaps}=await import('../scripts/garage_3d_textures.mjs');
 const a=makeCarPbrMaps('street-fox','high'),b=makeCarPbrMaps('iron-v8','high');
 assert.notEqual(hash(a.paintAlbedo),hash(b.paintAlbedo));
 assert.notEqual(hash(a.metallicRoughness),hash(b.metallicRoughness));
 const maps=Object.values(a);
 assert.ok(maps.every(buf=>Buffer.isBuffer(buf)));
});
