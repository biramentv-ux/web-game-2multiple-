/* Fetch only three preselected Poly Haven CC0 PBR assets with explicit
 * source API metadata, SHA-256 checks and a deterministic manifest.
 * No accounts, scraping of building photographs, or proprietary assets.
 * node unreal/tools/fetch_plovdiv_cc0.cjs [--check]
 */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const output=path.join(root,'SourceAssets','CC0');
const sources=[
 {id:'beige_wall_001',use:'historic_plaster_preview'},
 {id:'brick_wall_001',use:'industrial_brick_preview'},
 {id:'roof_tiles',use:'terracotta_roof_preview'}
];
const maps={Diffuse:'diff',Rough:'rough',nor_dx:'nor_dx'};
const sha=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
async function load(url) {
 const response=await fetch(url,{headers:{'User-Agent':'DyrakRacing-CC0-Provenance/1.0'},signal:AbortSignal.timeout(60000)});
 if(!response.ok)throw Error('HTTP '+response.status+': '+url);
 return response;
}
async function run(){
 const check=process.argv.includes('--check');
 const manifestPath=path.join(output,'manifest.json');
 if(check){
  const manifest=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
  if(manifest.license!=='CC0-1.0'||manifest.source!=='Poly Haven'||manifest.files.length!==9)
    throw Error('License/metadata drift');
  for(const entry of manifest.files){
   const buffer=fs.readFileSync(path.join(output,entry.file));
   if(buffer.length!==entry.bytes||sha(buffer)!==entry.sha256)throw Error('File changed: '+entry.file);
   if(buffer[0]!==0xff||buffer[1]!==0xd8)throw Error('Invalid JPEG: '+entry.file);
  }
  console.log('CC0_PROVENANCE_QA_PASS',manifest.files.length);
  return;
 }
 if(fs.existsSync(manifestPath))throw Error('Refusing to overwrite an existing CC0 source manifest');
 fs.mkdirSync(output,{recursive:true});
 const manifest={schema:'dyrak-cc0-pbr-v1',source:'Poly Haven',license:'CC0-1.0',licenseUrl:'https://polyhaven.com/license',assetLinks:sources.map(x=>'https://polyhaven.com/a/'+x.id),resolution:'1k',use:'Unreal QA visual-only, not real building facade identification',files:[]};
 for(const asset of sources){
  const data=await (await load('https://api.polyhaven.com/files/'+asset.id)).json();
  for(const [key,suffix] of Object.entries(maps)){
   const info=data?.[key]?.['1k']?.jpg;
   if(!info||!info.url||!info.url.startsWith('https://dl.polyhaven.org/file/ph-assets/Textures/'))
    throw Error('Unapproved CDN URL or missing texture '+asset.id+' '+key);
   if(info.size>4000000)throw Error('1k map too large');
   const bytes=Buffer.from(await (await load(info.url)).arrayBuffer());
   if(bytes.length<8000||bytes.length>4000000||bytes[0]!==0xff||bytes[1]!==0xd8)
    throw Error('Not expected JPEG: '+asset.id+' '+key);
   const name=asset.id+'_'+suffix+'_1k.jpg';
   fs.writeFileSync(path.join(output,name),bytes,{flag:'wx'});
   manifest.files.push({file:name,asset:asset.id,use:asset.use,map:key,sourceUrl:info.url,bytes:bytes.length,sha256:sha(bytes)});
   console.log('VERIFIED_CC0',name,bytes.length,sha(bytes).slice(0,12));
  }
 }
 fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
 console.log('CC0_DOWNLOAD_COMPLETE',manifest.files.length);
}
run().catch(e=>{console.error('CC0_FETCH_FAILED',e.message);process.exitCode=1;});
