'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),urban=path.join(root,'public','assets','urban');
function glbFixture(){
 const vertices=Buffer.alloc(44);
 for(const [i,n] of [0,0,0,1,0,0,0,1,0].entries())vertices.writeFloatLE(n,i*4);
 for(const [i,n] of [0,1,2].entries())vertices.writeUInt16LE(n,36+i*2);
 const json={asset:{version:'2.0',generator:'Dyrak Racing CI'},
  buffers:[{byteLength:44}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:36,target:34962},
   {buffer:0,byteOffset:36,byteLength:6,target:34963}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',
    min:[0,0,0],max:[1,1,0]},
   {bufferView:1,componentType:5123,count:3,type:'SCALAR',min:[0],max:[2]}],
  meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
  nodes:[{mesh:0}],scenes:[{nodes:[0]}],scene:0
 };
 const source=Buffer.from(JSON.stringify(json));
 const padding=(4-source.length%4)%4;
 const chunk=Buffer.concat([source,Buffer.alloc(padding,0x20)]);
 const header=Buffer.alloc(20);
 header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);
 header.writeUInt32LE(20+chunk.length+8+vertices.length,8);
 header.writeUInt32LE(chunk.length,12);header.writeUInt32LE(0x4e4f534a,16);
 const binHead=Buffer.alloc(8);binHead.writeUInt32LE(vertices.length,0);
 binHead.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([header,chunk,binHead,vertices]);
}
test('real glTF Transform CLI optimizes a local GLB and stays decoder-free',async()=>{
 const source=path.join(urban,'ci-src-'+process.pid+'.glb');
 const output=path.join(urban,'ci-optimized-'+process.pid+'.glb');
 try{
  await fs.writeFile(source,glbFixture());
  const run=spawnSync(process.execPath,['scripts/optimize_urban_glb.mjs',
   path.relative(root,source),path.relative(root,output)],{
    cwd:root,encoding:'utf8',timeout:45000
  });
  assert.equal(run.status,0,run.stdout+'\n'+run.stderr);
  const bytes=await fs.readFile(output);
  assert.ok(bytes.length>=28);
  assert.equal(bytes.readUInt32LE(0),0x46546c67);
  const metadata=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
  assert.ok(!metadata.extensionsRequired?.includes('KHR_draco_mesh_compression'));
  assert.ok(!metadata.extensionsRequired?.includes('EXT_meshopt_compression'));
 }finally{
  await fs.rm(source,{force:true});await fs.rm(output,{force:true});
 }
});
test('offline optimizer never downloads resources or rewrites an existing model',async()=>{
 const script=await fs.readFile(path.join(root,'scripts','optimize_urban_glb.mjs'),'utf8');
 assert.match(script,/--compress','false'/);
 assert.match(script,/--texture-compress','webp'/);
 assert.match(script,/Use \.glb files inside public\/assets\/urban only/);
 assert.match(script,/Output exists; choose a different filename/);
});
