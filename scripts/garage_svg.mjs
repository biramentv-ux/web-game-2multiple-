// Fail-closed SVG dialect: never render or publish raw model output as HTML.
import {createHash} from 'node:crypto';
import {readFile,writeFile,readdir,mkdir,rename} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const VEHICLE_IDS=Object.freeze(['street-fox','iron-v8','aero-r']);
const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const ASSETS=join(ROOT,'public','assets','garage');
const TAGS=new Set(['svg','g','path','rect','circle','ellipse','line','polygon','polyline']);
const ATTRS=new Set(['xmlns','viewBox','width','height','x','y','x1','y1','x2','y2',
  'cx','cy','r','rx','ry','d','points','fill','stroke','stroke-width',
  'stroke-linecap','stroke-linejoin','fill-rule','opacity']);
const NUMBER=/^-?(?:\d{1,5})(?:\.\d{1,5})?$/;
const COLORS=/^(?:none|#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8})$/;
function fail(message){throw new Error('Rejected SVG: '+message);}
function validNumber(s,{positive=false}={}){
  if(!NUMBER.test(s)||Math.abs(Number(s))>4096||(positive&&Number(s)<=0))
    fail('invalid or out-of-range numeric value');
}
function validateAttr(tag,name,value){
  if(!ATTRS.has(name))fail('attribute not allowed: '+name);
  if(['xmlns','viewBox','width','height'].includes(name)&&tag!=='svg')
    fail('root-only attribute: '+name);
  if(name==='xmlns'){if(value!=='http://www.w3.org/2000/svg')fail('wrong namespace');return;}
  if(name==='viewBox'){
    const nums=value.trim().split(/[\s,]+/);
    if(nums.length!==4)fail('viewBox requires four numbers');
    nums.forEach((v,i)=>validNumber(v,{positive:i>=2}));return;
  }
  if(name==='width'||name==='height'){validNumber(value,{positive:true});if(+value>2048)fail('canvas too large');return;}
  if(['fill','stroke'].includes(name)){if(!COLORS.test(value))fail('paint must be a literal hex color or none');return;}
  if(name==='stroke-linecap'){if(!['round','butt','square'].includes(value))fail('linecap');return;}
  if(name==='stroke-linejoin'){if(!['round','bevel','miter'].includes(value))fail('linejoin');return;}
  if(name==='fill-rule'){if(!['evenodd','nonzero'].includes(value))fail('fill-rule');return;}
  if(name==='d'){
    if(value.length>18000||!/^[MmLlHhVvCcSsQqTtAaZz0-9eE,.\-+\s]+$/.test(value)||
      !/[Mm]/.test(value))fail('path data');
    return;
  }
  if(name==='points'){
    if(value.length>14000||!/^[0-9.,+\-\s]+$/.test(value))fail('polygon points');
    return;
  }
  validNumber(value,{positive:name==='r'||name==='rx'||name==='ry'});
  if(name==='opacity'&&Number(value)>1)fail('opacity');
}
export function sanitizeSvg(source){
  if(typeof source!=='string'||Buffer.byteLength(source,'utf8')>90000||source.length<40)
    fail('size budget exceeded');
  if(source.includes('&')||source.includes('\0'))fail('entities and controls forbidden');
  if(/<\s*[!?]/.test(source))fail('DTD, processing instructions and comments forbidden');
  const chunks=[],stack=[];
  let position=0,nodes=0,roots=0;
  const tags=/<([^<>]*)>/g;
  for(const match of source.matchAll(tags)){
    if(source.slice(position,match.index).trim())fail('text nodes forbidden');
    position=match.index+match[0].length;
    let body=match[1].trim();
    if(body.startsWith('/')){
      const name=body.slice(1).trim();
      if(!/^[a-z][a-z0-9-]*$/.test(name)||stack.pop()!==name)fail('unbalanced closing tag');
      chunks.push('</'+name+'>');continue;
    }
    const empty=body.endsWith('/');
    if(empty)body=body.slice(0,-1).trimEnd();
    const m=/^([a-z][a-z0-9-]*)(?:\s+([\s\S]*))?$/.exec(body);
    if(!m||!TAGS.has(m[1]))fail('element not allowlisted');
    const name=m[1];
    if(!stack.length){
      if(name!=='svg'||roots++>0)fail('one SVG root required');
    }else if(name==='svg')fail('nested svg forbidden');
    if(++nodes>320||stack.length>8)fail('complexity budget exceeded');
    const attributes=new Map();
    let tail=(m[2]||'').trim();
    while(tail){
      const attr=/^([A-Za-z][A-Za-z0-9-]*)\s*=\s*"([^"<>&]*)"\s*/.exec(tail);
      if(!attr)fail('attribute syntax (double quotes required)');
      const [,key,value]=attr;
      if(attributes.has(key))fail('duplicate attribute');
      validateAttr(name,key,value);
      attributes.set(key,value);
      tail=tail.slice(attr[0].length);
    }
    if(name==='svg'){
      for(const field of ['xmlns','viewBox','width','height'])
        if(!attributes.has(field))fail('missing '+field);
    }
    const attrText=[...attributes].sort((a,b)=>a[0].localeCompare(b[0],'en'))
      .map(([k,v])=>' '+k+'="'+v+'"').join('');
    chunks.push('<'+name+attrText+(empty?'/>' : '>'));
    if(!empty)stack.push(name);
  }
  if(source.slice(position).trim()||stack.length||roots!==1||nodes<2)
    fail('incomplete SVG document');
  return chunks.join('')+'\n';
}
export const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');
export async function verifyGarageAssets({dir=ASSETS}={}){
  const manifest=JSON.parse(await readFile(join(dir,'manifest.json'),'utf8'));
  if(manifest.version!==1||!manifest.vehicles||typeof manifest.vehicles!=='object'||
     Object.keys(manifest.vehicles).length!==VEHICLE_IDS.length)
    throw Error('Garage artwork manifest shape invalid');
  for(const id of VEHICLE_IDS){
    const entry=manifest.vehicles[id];
    if(!entry||entry.src!=='assets/garage/'+id+'.svg'||!/^[a-f0-9]{64}$/.test(entry.sha256))
      throw Error('Garage artwork manifest entry invalid: '+id);
    const raw=await readFile(join(dir,id+'.svg'),'utf8');
    if(sanitizeSvg(raw)!==raw||sha256(raw)!==entry.sha256)
      throw Error('Garage SVG canonical/hash check failed: '+id);
  }
  const names=(await readdir(dir)).filter(x=>x.endsWith('.svg')).sort();
  if(JSON.stringify(names)!==JSON.stringify(VEHICLE_IDS.map(x=>x+'.svg').sort()))
    throw Error('Unlisted SVG file in garage assets');
  return {vehicles:VEHICLE_IDS.length};
}
export async function publishGarageSvg({vehicle,source,dir=ASSETS}){
  if(!VEHICLE_IDS.includes(vehicle))throw Error('Unknown vehicle id');
  const clean=sanitizeSvg(source);
  await mkdir(dir,{recursive:true});
  const manifestFile=join(dir,'manifest.json');
  const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
  if(manifest.version!==1||!manifest.vehicles)throw Error('Missing garage manifest');
  const out=join(dir,vehicle+'.svg'),tmp=out+'.tmp';
  await writeFile(tmp,clean,{flag:'w'});
  await rename(tmp,out);
  manifest.vehicles[vehicle]={src:'assets/garage/'+vehicle+'.svg',sha256:sha256(clean)};
  const manifestTmp=manifestFile+'.tmp';
  await writeFile(manifestTmp,JSON.stringify(manifest,null,2)+'\n');
  await rename(manifestTmp,manifestFile);
  return {vehicle,bytes:Buffer.byteLength(clean),sha256:sha256(clean)};
}
export async function generateWithLocalModel({vehicle,model,endpoint='http://127.0.0.1:8080/v1/chat/completions'}){
  if(!VEHICLE_IDS.includes(vehicle))throw Error('Unknown vehicle');
  if(typeof model!=='string'||!/^[a-zA-Z0-9_.:/-]{1,120}$/.test(model))throw Error('Specify a local model id');
  const url=new URL(endpoint);
  if(url.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||
     url.username||url.password||url.search||url.hash||url.pathname!=='/v1/chat/completions')
    throw Error('Local generation endpoint must be a loopback HTTP chat-completions server');
  const response=await fetch(url,{method:'POST',signal:AbortSignal.timeout(60000),
    headers:{'content-type':'application/json'},
    body:JSON.stringify({model,stream:false,temperature:0.35,max_tokens:3000,
      messages:[{role:'system',content:'Create an ORIGINAL side-view futuristic racing car illustration. Respond ONLY with a minimal SVG. No text, scripts, CSS, image, gradients, defs, links, symbols, filters or transforms. Use svg, g, rect, path, circle, ellipse, line, polygon, polyline. SVG root xmlns http://www.w3.org/2000/svg, width=840 height=360 viewBox=0 0 840 360. Use double-quoted attributes, hex colors, plain numbers. Stay below 90KB.'},
       {role:'user',content:'Draw a '+vehicle+' original fictional racing car profile, dark backdrop, wheels, highlights, crisp silhouette. Output complete SVG only.'}]})});
  if(!response.ok)throw Error('Local model HTTP '+response.status);
  const raw=await response.text();
  if(raw.length>150000)throw Error('Local model response too large');
  const message=JSON.parse(raw).choices?.[0]?.message?.content;
  if(typeof message!=='string')throw Error('Local model returned no SVG text');
  return sanitizeSvg(message.trim());
}
async function main(args){
  if(args.includes('--check')){console.log(await verifyGarageAssets());return;}
  const value=flag=>{const i=args.indexOf(flag);return i<0?undefined:args[i+1];};
  const vehicle=value('--vehicle'),file=value('--input'),model=value('--model');
  if(!VEHICLE_IDS.includes(vehicle)||Boolean(file)===Boolean(model))
    throw Error('Usage: --check OR --vehicle <id> (--input generated.svg | --model local-name [--endpoint loopback-url])');
  const source=file?await readFile(resolve(file),'utf8'):
    await generateWithLocalModel({vehicle,model,endpoint:value('--endpoint')});
  console.log(await publishGarageSvg({vehicle,source}));
  console.log('Review the SVG and its license before merging. Changes are NOT deployed by this command.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
  main(process.argv.slice(2)).catch(err=>{console.error(err.message);process.exitCode=1;});
