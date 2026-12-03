/* Dyrak Vector Garage.
 * Only shipped, sanitized and SHA-256 checked local artwork.
 * Neither model inference nor arbitrary user SVG is executed in the browser.
 */
const ID=/^[a-z][a-z0-9-]{1,39}$/;
const HEX=/^[0-9a-f]{64}$/;
export function validBadgeEntry(x){
 return x&&typeof x==='object'&&ID.test(x.id||'')&&
 x.path==='/assets/vector-badges/'+x.id+'.svg'&&
 HEX.test(x.sha256||'')&&typeof x.label==='string'&&
 x.label.length>0&&x.label.length<=60;
}
async function sha256(bytes){
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function initializeVectorGarage({select,preview,status,hud=null,baseUrl=import.meta.url}){
 if(!select||!preview||!status)throw Error('Missing Dyrak vector garage UI');
 select.replaceChildren(new Option('Без емблема','none'));
 preview.hidden=true;
 status.textContent='Зареждане на проверените емблеми…';
 let assets;
 try{
  const path=new URL('./assets/vector-badges/manifest.json',baseUrl);
  const response=await fetch(path,{credentials:'same-origin',cache:'default'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const manifest=await response.json();
  if(manifest.version!==1||!Array.isArray(manifest.assets)||
    manifest.assets.length>32||
    !manifest.assets.every(validBadgeEntry))
    throw Error('Непроверен каталог с векторни емблеми');
  const ids=new Set(manifest.assets.map(a=>a.id));
  if(ids.size!==manifest.assets.length)throw Error('Дублирани емблеми');
  assets=new Map(manifest.assets.map(a=>[a.id,a]));
  for(const entry of manifest.assets)
    select.append(new Option(entry.label,entry.id));
 }catch(e){
  status.textContent='Векторните емблеми не са налични. Стандартният гараж работи.';
  return {ok:false,reason:e.message};
 }
 let currentUrl=null,sequence=0;
 function release(){
  if(currentUrl){URL.revokeObjectURL(currentUrl);currentUrl=null;}
 }
 async function choose(id){
  const turn=++sequence;
  if(!assets.has(id)){
   release();preview.hidden=true;preview.removeAttribute('src');
   if(hud){hud.hidden=true;hud.removeAttribute('src');}
   status.textContent='Стандартен гараж без емблема.';
   try{localStorage.removeItem('dyrak-vector-badge')}catch{}
   return;
  }
  const asset=assets.get(id);
  status.textContent='Проверявам SVG емблемата…';
  try{
   const url=new URL('./assets/vector-badges/'+asset.id+'.svg',baseUrl);
   const response=await fetch(url,{credentials:'same-origin'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength>1024*1024||!crypto.subtle)
    throw Error('Не може да се докаже целостта на емблемата');
   if(await sha256(bytes)!==asset.sha256)throw Error('SVG SHA-256 не съвпада');
   if(turn!==sequence)return;
   release();
   currentUrl=URL.createObjectURL(new Blob([bytes],{type:'image/svg+xml'}));
   preview.src=currentUrl;
   preview.alt='Емблема: '+asset.label;
   preview.hidden=false;
   if(hud){hud.src=currentUrl;hud.alt='Емблема на водача: '+asset.label;hud.hidden=false;}
   status.textContent='Локална SVG емблема · само визуална настройка.';
   try{localStorage.setItem('dyrak-vector-badge',asset.id)}catch{}
  }catch(e){
   if(turn===sequence){
    release();preview.hidden=true;preview.removeAttribute('src');
    if(hud){hud.hidden=true;hud.removeAttribute('src');}
    status.textContent='SVG емблемата не премина проверката. '+e.message;
   }
  }
 }
 select.addEventListener('change',()=>{void choose(select.value)});
 let saved='';
 try{saved=localStorage.getItem('dyrak-vector-badge')||''}catch{}
 if(assets.has(saved)){
  select.value=saved;await choose(saved);
 }else{
  status.textContent='Избери оригинална или проверена AI SVG емблема.';
 }
 return {ok:true,count:assets.size,dispose(){sequence++;release()}};
}
