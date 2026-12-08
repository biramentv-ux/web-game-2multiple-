#!/usr/bin/env node
'use strict';
// Deterministic, license-aware glTF hierarchy -> UE local-transforms manifest.
// Converter is ONLY for visual components. It cannot modify OSM, server or physics.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..','..');
const carDir=path.join(root,'public','assets','cars');
const glbPath=path.join(carDir,'CarConcept_LOD1.glb');
const manifest=JSON.parse(fs.readFileSync(path.join(carDir,'carconcept-manifest.json'),'utf8'));
const legal=JSON.parse(fs.readFileSync(path.join(carDir,'KHRONOS-CARCONCEPT-METADATA.json'),'utf8'));
const src=fs.readFileSync(glbPath);
if(src.length!==manifest.lod.bytes ||
  crypto.createHash('sha256').update(src).digest('hex')!==manifest.lod.sha256)
  throw new Error('Pinned glTF LOD1 source hash or size mismatch');
if(manifest.license!=='CC-BY-4.0' ||
  !legal.legal.some(x=>x.license==='CC-BY-4.0')) throw new Error('Attribution missing');
if(src.toString('utf8',0,4)!=='glTF')throw new Error('Not glTF 2 binary');
const version=src.readUInt32LE(4),jsonLength=src.readUInt32LE(12);
if(version!==2||src.readUInt32LE(8)!==src.length||
  src.readUInt32LE(16)!==0x4e4f534a)throw new Error('Corrupt GLB');
const gltf=JSON.parse(src.subarray(20,20+jsonLength).toString('utf8'));
if(gltf.scenes.length!==1||gltf.scenes[0].nodes.length!==1)throw new Error('Unexpected root');
if(gltf.nodes.length!==101||gltf.meshes.length!==97)throw new Error('Unexpected node mesh counts');
const parents=Array(gltf.nodes.length).fill(-1);
for(let i=0;i<gltf.nodes.length;i++){
 const node=gltf.nodes[i];
 if(node.matrix)throw new Error('Matrix-valued node requires explicit conversion');
 for(const child of node.children||[]){
  if(!Number.isInteger(child)||child<0||child>=gltf.nodes.length||parents[child]!==-1)
   throw new Error('Invalid glTF hierarchy');
  parents[child]=i;
 }
}
const rootNode=gltf.scenes[0].nodes[0];
if(parents[rootNode]!==-1)throw new Error('Scene root has a parent');
const visited=new Set();
(function dfs(i){
 if(visited.has(i))throw new Error('Cycle in glTF hierarchy');
 visited.add(i);
 for(const child of gltf.nodes[i].children||[])dfs(child);
})(rootNode);
if(visited.size!==gltf.nodes.length)throw new Error('Unreachable GLTF nodes');
const meshDir=path.join(root,'unreal','DyrakRacingUE','Content','Vehicles',
 'CarConcept','CarConcept_LOD1','StaticMeshes');
const assets=new Set();
const nodes=gltf.nodes.map((node,i)=>{
 const t=node.translation||[0,0,0],q=node.rotation||[0,0,0,1],s=node.scale||[1,1,1];
 if(t.length!==3||s.length!==3||q.length!==4||[...t,...q,...s].some(x=>!Number.isFinite(x)))
  throw new Error('Nonfinite transform in glTF node '+i);
 const qq=[-q[0],-q[2],-q[1],q[3]];
 const norm=Math.hypot(...qq);
 if(Math.abs(norm-1)>0.0001)throw new Error('Invalid glTF quaternion at '+i);
 const meshName=node.mesh==null?null:(node.name||('CarConcept_LOD1_node_'+i))
  .replace(/[^a-zA-Z0-9_]/g,'_');
 if(meshName){
  const filename=path.join(meshDir,meshName+'.uasset');
  if(!fs.existsSync(filename))throw new Error('Missing imported UE mesh '+meshName);
  if(assets.has(meshName))throw new Error('Duplicate imported UE mesh '+meshName);
  assets.add(meshName);
 }
 return {
  index:i,parent:parents[i],name:node.name||('GLTF_Node_'+i),
  asset:meshName?('/Game/Vehicles/CarConcept/CarConcept_LOD1/StaticMeshes/'+meshName+'.'+meshName):null,
  translation_cm:[t[0]*100,t[2]*100,t[1]*100],
  rotation_ue_xyzw:qq.map(x=>x/norm),
  scale_ue:[s[0],s[2],s[1]]
 };
});
if(assets.size!==97)throw new Error('Mesh mapping not one-to-one '+assets.size);
const output={
 format:'DyrakCarConceptVisualHierarchy/v1',
 source:'public/assets/cars/CarConcept_LOD1.glb',
 source_sha256:manifest.lod.sha256,
 license:'CC-BY-4.0',original_mesh_nodes:97,
 node_count:101,root_index:rootNode,
 conversion:'gltf(X right,Y up,Z back)->Unreal Interchange UE(X=X,Y=Z,Z=Y), metres-to-cm, quaternion [-X,-Z,-Y,W]. Importer meshes have baked global positions; mesh components receive inverse accumulated node transforms.',
 nodes
};
const dest=path.join(root,'unreal','DyrakRacingUE','Content','Vehicles','CarConcept',
 'carconcept_hierarchy.json');
const content=JSON.stringify(output,null,2)+'\n';
if(process.argv.includes('--check')){
 if(!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==content)throw new Error('Stale hierarchy manifest');
}else{
 fs.writeFileSync(dest,content,{encoding:'utf8',flag:'w'});
}
console.log('CARCONCEPT_HIERARCHY_VALID: nodes='+nodes.length+
 ' meshes='+assets.size+' root='+rootNode+' source_sha256='+manifest.lod.sha256);
