'use strict';
// A deny-by-default SVG converter for *untrusted* outputs from AI generators.
// Deliberately never ships a DOM parser or model inference engine to clients.
const {SaxesParser}=require('saxes');
const MAX_SOURCE=1024*1024,MAX_OUTPUT=1024*1024,MAX_NODES=4000;
const elements=new Set(['svg','g','defs','path','rect','circle','ellipse',
 'line','polyline','polygon','linearGradient','radialGradient','stop',
 'clipPath','text','tspan','title','desc']);
const attrSet=new Set([
 'xmlns','width','height','viewBox','preserveAspectRatio','version',
 'id','opacity','transform','fill','fill-opacity','fill-rule',
 'stroke','stroke-width','stroke-linecap','stroke-linejoin','stroke-opacity',
 'stroke-dasharray','stroke-dashoffset','stroke-miterlimit','clip-path',
 'd','x','y','cx','cy','r','rx','ry','points','x1','y1','x2','y2',
 'offset','gradientUnits','spreadMethod','stop-color','stop-opacity',
 'font-size','font-weight','font-family','text-anchor',
 'style']);
const styleKeys=new Set(['fill','fill-opacity','fill-rule','stroke','stroke-width',
 'stroke-linecap','stroke-linejoin','stroke-opacity','stroke-dasharray',
 'stroke-dashoffset','opacity','stop-color','stop-opacity','font-size',
 'font-weight','font-family','text-anchor']);
const nums=new Set(['x','y','cx','cy','r','rx','ry','x1','y1','x2','y2','width',
 'height','opacity','fill-opacity','stroke-opacity','stop-opacity',
 'stroke-width','stroke-dashoffset','stroke-miterlimit','font-size']);
const escapeText=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;')
 .replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const validNumber=s=>/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?%?$/.test(s) &&
 Number.isFinite(Number(s.replace('%',''))) &&
 Math.abs(Number(s.replace('%','')))<=100000;
function color(s){
 if(['none','inherit','currentColor','transparent'].includes(s))return true;
 if(/^#[0-9a-fA-F]{3,8}$/.test(s))return [4,5,7,9].includes(s.length);
 if(/^[a-zA-Z]{1,24}$/.test(s))return true; // CSS named color; no URLs/scripts
 if(/^(?:rgba?|hsla?)\([0-9.,% +\-]{3,80}\)$/.test(s))return true;
 return /^url\(#[A-Za-z][A-Za-z0-9_-]{0,40}\)$/.test(s);
}
function validateAttr(name,value){
 if(!attrSet.has(name)||value.length>90000||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value))
  throw Error('Forbidden SVG attribute '+name);
 if(name==='xmlns')return value==='http://www.w3.org/2000/svg';
 if(name==='version')return /^1\.[01]$/.test(value);
 if(name==='id')return /^[A-Za-z][A-Za-z0-9_-]{0,40}$/.test(value);
 if(nums.has(name))return validNumber(value);
 if(['fill','stroke','stop-color'].includes(name))return color(value);
 if(name==='clip-path')return /^url\(#[A-Za-z][A-Za-z0-9_-]{0,40}\)$/.test(value);
 if(name==='viewBox'){
  const v=value.trim().split(/[ ,]+/).map(Number);
  return v.length===4&&v.every(Number.isFinite)&&v.every(n=>Math.abs(n)<100000)&&
   v[2]>0&&v[2]<=2048&&v[3]>0&&v[3]<=2048;
 }
 if(name==='preserveAspectRatio')return /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max)(?: (?:meet|slice))?)$/.test(value);
 if(name==='d')return value.length<=90000&&/^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\-\s]*$/.test(value);
 if(name==='points'||name==='stroke-dasharray')return value.length<=18000&&/^[0-9eE+.,\-\s]*$/.test(value);
 if(name==='transform')return value.length<=350&&/^(?:(?:matrix|translate|scale|rotate|skewX|skewY)\([0-9eE+.,\-\s]+\)\s*)+$/.test(value);
 if(['fill-rule'].includes(name))return ['nonzero','evenodd'].includes(value);
 if(['stroke-linecap'].includes(name))return ['butt','round','square'].includes(value);
 if(['stroke-linejoin'].includes(name))return ['miter','round','bevel'].includes(value);
 if(name==='offset')return validNumber(value);
 if(name==='gradientUnits')return ['objectBoundingBox','userSpaceOnUse'].includes(value);
 if(name==='spreadMethod')return ['pad','reflect','repeat'].includes(value);
 if(name==='text-anchor')return ['start','middle','end'].includes(value);
 if(name==='font-weight')return /^(?:normal|bold|[1-9]00)$/.test(value);
 if(name==='font-family')return value.length<=80&&/^[A-Za-z0-9 ,._-]+$/.test(value);
 return false;
}
function normalizeStyle(s){
 if(s.length>2048)throw Error('SVG inline style too long');
 const ret={};
 for(const part of s.split(';').map(x=>x.trim()).filter(Boolean)){
  const i=part.indexOf(':');
  if(i<1)throw Error('Malformed SVG style');
  const name=part.slice(0,i).trim(),value=part.slice(i+1).trim();
  if(!styleKeys.has(name)||!validateAttr(name,value))
   throw Error('Unsafe SVG style '+name);
  if(name in ret)throw Error('Duplicate SVG style '+name);
  ret[name]=value;
 }
 return ret;
}
function sanitizeSvg(raw){
 if(!Buffer.isBuffer(raw))raw=Buffer.from(String(raw),'utf8');
 if(raw.length<25||raw.length>MAX_SOURCE)throw Error('SVG input size outside safe bounds');
 let count=0,root=false,depth=0,errors=null,textBytes=0,xmlRootAttrs=null;
 const parts=[],idSet=new Set(),references=new Set(),stack=[];
 const parser=new SaxesParser({xmlns:false,fragment:false,additionalNamespaces:{}});
 function fail(message){throw Error(message);}
 parser.on('doctype',()=>fail('SVG DOCTYPE/entities forbidden'));
 parser.on('processinginstruction',({target})=>{
  if(target!=='xml')fail('SVG processing instructions forbidden');
 });
 parser.on('cdata',()=>fail('SVG CDATA forbidden'));
 parser.on('opentag',tag=>{
  const name=tag.name;
  if(!elements.has(name)||name.includes(':'))fail('SVG element rejected: '+name);
  if(count++>=MAX_NODES||depth>=48)fail('SVG geometry complexity exceeded');
  if(depth===0){if(root||name!=='svg')fail('Expected one SVG root');root=true;}
  else if(name==='svg')fail('Nested SVG forbidden');
  if(name==='defs'&&depth!==1)fail('Nested defs not allowed');
  const attrs={},seen=new Set();
  for(const [key,val] of Object.entries(tag.attributes)){
   if(key==='xmlns'&&depth!==0)fail('Nested SVG namespace not allowed');
   const rawValue=String(val).trim();
   if(key==='style'){
    for(const [styleName,styleVal] of Object.entries(normalizeStyle(rawValue))){
     if(styleName in attrs||seen.has(styleName))fail('Duplicate SVG presentation style');
     attrs[styleName]=styleVal;
    }
   }else{
    if(seen.has(key)||key in attrs)fail('Duplicate SVG attribute '+key);
    seen.add(key);
    if(!validateAttr(key,rawValue))fail('Unsafe SVG attribute value '+key);
    attrs[key]=rawValue;
   }
  }
  if(attrs.id){if(idSet.has(attrs.id))fail('Duplicate SVG id');idSet.add(attrs.id);}
  if(attrs.fill?.startsWith('url('))references.add(attrs.fill.slice(5,-1));
  if(attrs.stroke?.startsWith('url('))references.add(attrs.stroke.slice(5,-1));
  if(attrs['clip-path'])references.add(attrs['clip-path'].slice(5,-1));
  if(depth===0){
   if(attrs.xmlns&&attrs.xmlns!=='http://www.w3.org/2000/svg')fail('Invalid SVG namespace');
   const width=Number(attrs.width),height=Number(attrs.height);
   if(attrs.width&&(!Number.isFinite(width)||width<16||width>2048))fail('Bad width');
   if(attrs.height&&(!Number.isFinite(height)||height<16||height>2048))fail('Bad height');
   const bounds=attrs.viewBox?.split(/[ ,]+/).map(Number);
   if(!bounds){
    if(!attrs.width||!attrs.height)fail('SVG requires viewBox or dimensions');
    attrs.viewBox='0 0 '+width+' '+height;
   }
   attrs.width=String(Math.min(width||512,2048));
   attrs.height=String(Math.min(height||512,2048));
   attrs.xmlns='http://www.w3.org/2000/svg';
   delete attrs.version;
   xmlRootAttrs=attrs;
  }else if('xmlns' in attrs||'viewBox' in attrs)fail('SVG child has root-only attributes');
  parts.push('<'+name+Object.entries(attrs).map(([k,v])=>' '+k+'="'+escapeText(v)+'"').join('')+'>');
  stack.push(name);depth++;
 });
 parser.on('closetag',tag=>{
  const name=typeof tag==='string'?tag:tag.name;
  if(stack.pop()!==name)fail('Mismatched SVG close tag');
  depth--;parts.push('</'+name+'>');
 });
 parser.on('text',data=>{
  if(!data.trim())return;
  const parent=stack.at(-1);
  if(!['text','tspan','title','desc'].includes(parent))fail('Unexpected SVG text in '+parent);
  textBytes+=Buffer.byteLength(data,'utf8');
  if(textBytes>6000)fail('SVG text too long');
  parts.push(escapeText(data));
 });
 parser.on('error',err=>{errors=err;});
 try{parser.write(raw.toString('utf8')).close();}
 catch(err){errors=err;}
 if(errors)throw Error('SVG rejected: '+errors.message);
 if(!root||depth!==0||!xmlRootAttrs)throw Error('Incomplete SVG root');
 for(const id of references)if(!idSet.has(id))throw Error('Unresolved SVG local reference '+id);
 const output=parts.join('');
 if(Buffer.byteLength(output,'utf8')>MAX_OUTPUT)throw Error('Sanitized SVG exceeds max bytes');
 return {svg:output,nodes:count,bytes:Buffer.byteLength(output),viewBox:xmlRootAttrs.viewBox};
}
module.exports={sanitizeSvg};
