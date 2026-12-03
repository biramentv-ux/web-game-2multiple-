'use strict';
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),{sanitizeSvg}=require('./svg_safety.cjs');
const ROOT=path.join(__dirname,'..');
const DIR=path.join(ROOT,'public','assets','vector-badges');
const MANIFEST=path.join(DIR,'manifest.json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const VALID_ID=/^[a-z][a-z0-9-]{1,39}$/;
function loadManifest(){
 if(!fs.existsSync(MANIFEST))return {version:1,assets:[]};
 const m=JSON.parse(fs.readFileSync(MANIFEST,'utf8'));
 if(m.version!==1||!Array.isArray(m.assets)||m.assets.length>32)
  throw Error('Invalid vector badge manifest');
 return m;
}
function validateManifest(){
 const m=loadManifest(),seen=new Set();
 for(const badge of m.assets){
  if(!VALID_ID.test(badge.id)||seen.has(badge.id)||
   badge.path!=='/assets/vector-badges/'+badge.id+'.svg'||
   typeof badge.label!=='string'||badge.label.length>60||
   typeof badge.credit!=='string'||badge.credit.length>160||
   !['original-art','baidu-unlimited-svg'].includes(badge.source)||
   !/^[0-9a-f]{64}$/.test(badge.sha256))
    throw Error('Invalid vector badge metadata '+badge.id);
  seen.add(badge.id);
  const bytes=fs.readFileSync(path.join(DIR,badge.id+'.svg'));
  if(sha(bytes)!==badge.sha256)throw Error('Vector badge checksum mismatch '+badge.id);
  const normalized=sanitizeSvg(bytes);
  if(normalized.svg!==bytes.toString('utf8'))throw Error('SVG not canonical '+badge.id);
 }
 return m;
}
function importBadge({file,id,label,credit,source='baidu-unlimited-svg',rightsConfirmed=false}){
 if(!VALID_ID.test(id||''))throw Error('Badge id must be safe kebab-case');
 if(typeof label!=='string'||!label.trim()||label.length>60)
  throw Error('Badge title required, 60 characters max');
 if(typeof credit!=='string'||!credit.trim()||credit.length>160)
  throw Error('Source image author/credit required');
 if(!rightsConfirmed)throw Error('You must confirm rights to source image before publishing');
 if(!['original-art','baidu-unlimited-svg'].includes(source))
  throw Error('Unrecognized badge source');
 const m=validateManifest();
 if(m.assets.some(x=>x.id===id)||m.assets.length>=32)
  throw Error('Badge name exists or asset limit reached');
 const payload=sanitizeSvg(fs.readFileSync(path.resolve(file))).svg;
 const bytes=Buffer.from(payload,'utf8');
 const badge={id,label:label.trim(),path:'/assets/vector-badges/'+id+'.svg',
  sha256:sha(bytes),credit:credit.trim(),source};
 const target=path.join(DIR,id+'.svg');
 fs.mkdirSync(DIR,{recursive:true});
 fs.writeFileSync(target,bytes,{flag:'wx'});
 try{
  m.assets.push(badge);
  m.assets.sort((a,b)=>a.id.localeCompare(b.id));
  const tmp=MANIFEST+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(m,null,2)+'\n',{flag:'wx'});
  fs.renameSync(tmp,MANIFEST);
 }catch(e){try{fs.unlinkSync(target)}catch{}throw e;}
 return badge;
}
function parseArgs(args){
 const result={};
 for(let i=0;i<args.length;i++){
  const arg=args[i];
  if(arg==='--confirm-rights'){result.rightsConfirmed=true;continue;}
  if(!/^--[a-z-]+$/.test(arg)||i+1>=args.length)throw Error('Invalid argument '+arg);
  result[arg.slice(2)]=args[++i];
 }
 return result;
}
if(require.main===module){
 try{
  const args=parseArgs(process.argv.slice(2));
  if(args.verify==='true')console.log(JSON.stringify({ok:true,...{
   assets:validateManifest().assets.length}},null,2));
  else if(args.input)console.log(JSON.stringify(importBadge({
   file:args.input,id:args.id,label:args.title,
   credit:args.credit,source:args.source||'baidu-unlimited-svg',
   rightsConfirmed:args.rightsConfirmed}),null,2));
  else throw Error('Usage: npm run svg:import -- --input image.svg --id ... --title ... --credit ... --confirm-rights  | npm run svg:verify');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={importBadge,validateManifest,loadManifest};
