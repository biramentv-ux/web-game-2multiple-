'use strict';
// Deliberately opt-in, OFFLINE TOOL, not invoked by server, Pages or CI.
// Official Baidu inference script uses trust_remote_code=True and downloads
// model weights. Execute ONLY after source review in isolated Linux/WSL.
const fs=require('node:fs'),path=require('node:path');
const os=require('node:os'),{spawnSync,execFileSync}=require('node:child_process');
const {importBadge}=require('./vector_badges.cjs');
const PIN='7dca319d1a34bf09476d76dbb88163508fcc9793';
function parse(args){
 const o={};
 for(let i=0;i<args.length;i++){
  if(args[i]==='--approve-remote-code'||args[i]==='--confirm-rights'){
   o[args[i].slice(2)]=true;continue;
  }
  if(!/^--[a-z-]+$/.test(args[i])||i+1>=args.length)
   throw Error('Invalid argument '+args[i]);
  o[args[i].slice(2)]=args[++i];
 }
 return o;
}
function main(){
 const a=parse(process.argv.slice(2));
 if(!a['approve-remote-code'])throw Error('Explicit --approve-remote-code required');
 if(!a['confirm-rights'])throw Error('Explicit --confirm-rights required');
 if(!a.repo||!a.input||!a.id||!a.title||!a.credit)
  throw Error('Requires --repo --input --id --title --credit');
 const repo=path.resolve(a.repo),image=path.resolve(a.input);
 if(!fs.statSync(repo).isDirectory()||!fs.statSync(image).isFile())
  throw Error('Model repository or image missing');
 if(!/\.(?:png|jpe?g|webp)$/i.test(image)||fs.statSync(image).size>25*1024*1024)
  throw Error('Requires an authorized JPG, PNG or WebP under 25 MB');
 const sha=execFileSync('git',['-C',repo,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
 if(sha!==PIN)throw Error('Baidu Unlimited-SVG unreviewed repository revision: '+sha);
 const clean=spawnSync('git',['-C',repo,'diff','--quiet','HEAD','--','infer_hf.py']);
 if(clean.status!==0)throw Error('Pinned infer_hf.py was modified or cannot be verified');
 const script=path.join(repo,'infer_hf.py');
 if(!fs.statSync(script).isFile())throw Error('Pinned Baidu inference script not found');
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'dyrak-svg-'));
 try{
  const python=a.python||'python3';
  const env={...process.env,HF_HUB_DISABLE_TELEMETRY:'1',TRANSFORMERS_NO_ADVISORY_WARNINGS:'1'};
  const result=spawnSync(python,[script,image],{
   cwd:scratch,env,stdio:'inherit',timeout:30*60*1000,shell:false
  });
  if(result.error||result.status!==0)throw Error('Local model inference failed: '+(result.error?.message||result.status));
  const resultSvg=path.join(scratch,'output.svg');
  if(!fs.existsSync(resultSvg))throw Error('Model did not produce output.svg');
  console.log(JSON.stringify(importBadge({
   file:resultSvg,id:a.id,label:a.title,credit:a.credit,
   source:'baidu-unlimited-svg',rightsConfirmed:true
  }),null,2));
 }finally{fs.rmSync(scratch,{recursive:true,force:true});}
}
if(require.main===module){
 try{main()}catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={PIN};
