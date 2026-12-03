// Local-only bridge to the llama.cpp runner already managed by Unsloth Studio.
// Never stores or prints the Studio-managed API token.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,mkdtemp,cp,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {VEHICLE_IDS,sanitizeSvg,publishGarageSvg,verifyGarageAssets} from './garage_svg.mjs';
const exec=promisify(execFile);
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const artworkDir=join(root,'public','assets','garage');
const profile=Object.freeze({
  'street-fox':'Compact agile futuristic street tuner, sharp cyan body, dark-blue glass, low angular silhouette',
  'iron-v8':'Long-hood muscular muscle car, fiery copper body, graphite glass, bold boxy hood and spoiler',
  'aero-r':'Low futuristic hypercar, deep-violet body, indigo glass, thin aerodynamic wedge and rear wing'
});
export function parseStudioRunner(cmd){
  if(typeof cmd!=='string'||!/[\\/]\.unsloth[\\/]llama\.cpp[\\/]/i.test(cmd))
    throw Error('Not an Unsloth Studio managed llama.cpp process');
  const port=/(?:^|\s)--port\s+(\d+)(?:\s|$)/.exec(cmd)?.[1];
  const keyfile=/(?:^|\s)--api-key-file\s+("[^"]+"|\S+)(?:\s|$)/.exec(cmd)?.[1]?.replace(/^"|"$/g,'');
  if(!port||Number(port)<1024||Number(port)>65535||!keyfile||
      !/[\\/]\.unsloth[\\/]studio[\\/]auth[\\/]llama_api_key_[a-z0-9_-]+$/i.test(keyfile))
    throw Error('Studio runner must expose a local TCP port and Studio-managed API key file');
  return {port:Number(port),keyfile};
}
export function promptFor(id){
  if(!VEHICLE_IDS.includes(id))throw Error('Unknown vehicle');
  return [
    'Create ORIGINAL SIDE-VIEW vector art for a racing game. Respond ONLY with complete SVG XML, no markdown or explanation.',
    'Begin with <svg xmlns="http://www.w3.org/2000/svg" width="840" height="360" viewBox="0 0 840 360"> and end with </svg>.',
    'Use exactly 17 self-closing shapes: background rect, ground line, shadow ellipse, whole car body polygon,',
    'cabin polygon, side trim line, 2 light rects, 2 outer wheel circles, 2 inner wheel circles,',
    '2 wheel hub circles, front bumper rect, rear bumper rect, spoiler polygon. STOP after the 17th shape.',
    'Allowed tags: svg,g,path,rect,circle,ellipse,line,polygon,polyline.',
    'Allowed attributes: xmlns,width,height,viewBox,x,y,x1,y1,x2,y2,cx,cy,r,rx,ry,d,points,fill,stroke,stroke-width,stroke-linecap,stroke-linejoin,fill-rule,opacity.',
    'Use only double quotes, finite plain numeric coordinates, hex colors or none.',
    'No CSS, id, class, title, defs, masks, gradients, images, text, animations, HTML, external references, links, scripts, onload or comments.',
    'No real car brands or logos. Keep under 2600 characters. Style: '+profile[id]+'.'
  ].join(' ');
}
async function studioRunner(){
  if(process.platform!=='win32')throw Error('Auto-discovery supports Unsloth Studio on Windows');
  const {stdout}=await exec('powershell.exe',['-NoProfile','-Command',
    'Get-CimInstance Win32_Process -Filter "Name = \'llama-server.exe\'" | Select-Object -ExpandProperty CommandLine'],{
    windowsHide:true,timeout:12000,maxBuffer:64000
  });
  const commands=stdout.split(/\r?\n/).map(x=>x.trim()).filter(x=>x.includes('.unsloth')&&x.includes('llama-server'));
  if(commands.length!==1)throw Error('Expected exactly one Unsloth Studio-managed llama server');
  const {port,keyfile}=parseStudioRunner(commands[0]);
  const key=(await readFile(keyfile,'utf8')).trim();
  if(!key||key.length>1000)throw Error('Invalid Studio-managed API key');
  const base='http://127.0.0.1:'+port;
  const headers={'authorization':'Bearer '+key};
  const response=await fetch(base+'/v1/models',{headers,signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('Unsloth model server authentication failed: '+response.status);
  const model=(await response.json()).data?.[0]?.id;
  if(typeof model!=='string'||!model)throw Error('No loaded Unsloth model');
  return {base,model,headers:{...headers,'content-type':'application/json'}};
}
async function generate(backend,id){
  const payload={
    model:backend.model,stream:false,temperature:0.25,top_p:0.85,max_tokens:3900,
    chat_template_kwargs:{enable_thinking:false,preserve_thinking:false},
    messages:[{role:'system',content:promptFor(id)},{role:'user',content:'Create the '+id+' car illustration. Precisely 17 shapes, finish with </svg>.'}]
  };
  const response=await fetch(backend.base+'/v1/chat/completions',{
    method:'POST',headers:backend.headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(210000)
  });
  if(!response.ok)throw Error('Unsloth inference error: HTTP '+response.status);
  const result=await response.json();
  if(result.choices?.[0]?.finish_reason!=='stop')throw Error('Model response is incomplete');
  const output=result.choices?.[0]?.message?.content;
  // Strict validator rejects any malformed XML, unsafe attributes, nested SVG, or non-XML text.
  return sanitizeSvg(output);
}
export async function generateGarageInStudio({vehicles=VEHICLE_IDS,attempts=3}={}){
  const selected=[...new Set(vehicles)];
  if(selected.length===0||selected.some(x=>!VEHICLE_IDS.includes(x)))throw Error('Unknown vehicle');
  if(!Number.isInteger(attempts)||attempts<1||attempts>3)throw Error('Attempt budget must be 1..3');
  await verifyGarageAssets();
  const backend=await studioRunner();
  const temp=await mkdtemp(join(tmpdir(),'dyrak-ai-studio-'));
  console.log('Local Unsloth Studio model: '+backend.model);
  try{
    await cp(artworkDir,temp,{recursive:true});
    const results=[];
    for(const id of selected){
      let lastFailure;
      for(let attempt=1;attempt<=attempts;attempt++){
        try{
          const source=await generate(backend,id);
          const result=await publishGarageSvg({vehicle:id,source,dir:temp});
          results.push(result);
          console.log('Validated '+id+' SHA-256 '+result.sha256);
          lastFailure=null;break;
        }catch(error){
          lastFailure=error;
          console.warn('Attempt '+attempt+' rejected for '+id+': '+error.message);
        }
      }
      if(lastFailure)throw Error('Could not generate validated '+id+': '+lastFailure.message);
    }
    await verifyGarageAssets({dir:temp});
    // Only copy verified results after all models have produced complete, safe SVG.
    for(const id of selected)await copyFile(join(temp,id+'.svg'),join(artworkDir,id+'.svg'));
    await copyFile(join(temp,'manifest.json'),join(artworkDir,'manifest.json'));
    await verifyGarageAssets();
    console.log('Offline artwork complete. Review visual quality before any Git push.');
    return results;
  }finally{await rm(temp,{recursive:true,force:true});}
}
function cli(){
  const args=process.argv.slice(2);
  if(args.length===1&&args[0]==='--all')return {vehicles:VEHICLE_IDS};
  if(args.length===2&&args[0]==='--vehicle'&&VEHICLE_IDS.includes(args[1]))
    return {vehicles:[args[1]]};
  throw Error('Usage: npm run assets:garage:unsloth -- --all | --vehicle street-fox');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  generateGarageInStudio(cli()).catch(error=>{console.error(error.message);process.exitCode=1;});
