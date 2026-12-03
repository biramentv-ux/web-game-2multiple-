// Static, same-origin artwork only. This module never parses or injects SVG markup.
const VEHICLES=new Set(['street-fox','iron-v8','aero-r']);
let manifestPromise,artwork;
export async function loadGarageArtwork(){
  if(!manifestPromise){
    manifestPromise=(async()=>{
      const response=await fetch(new URL('assets/garage/manifest.json',document.baseURI),{cache:'no-store'});
      if(!response.ok)throw Error('Garage artwork manifest unavailable');
      const data=await response.json();
      if(data?.version!==1||!data.vehicles||typeof data.vehicles!=='object')
        throw Error('Garage artwork manifest invalid');
      const allowed={};
      for(const id of VEHICLES){
        const item=data.vehicles[id];
        if(!item||item.src!=='assets/garage/'+id+'.svg'||!/^[a-f0-9]{64}$/.test(item.sha256))
          throw Error('Garage artwork entry invalid: '+id);
        allowed[id]=new URL(item.src,document.baseURI).href;
      }
      artwork=allowed;
      return allowed;
    })().catch(error=>{manifestPromise=null;throw error;});
  }
  return manifestPromise;
}
export function showGarageArtwork(image,vehicle){
  if(!image)return false;
  const src=VEHICLES.has(vehicle)?artwork?.[vehicle]:null;
  if(src&&image.getAttribute('src')===src)return true;
  image.hidden=true;
  image.removeAttribute('src');
  image.onload=()=>{image.hidden=false;};
  image.onerror=()=>{image.hidden=true;image.removeAttribute('src');};
  if(!src)return false;
  image.alt='Илюстрация на '+vehicle.replaceAll('-',' ').toUpperCase();
  image.src=src;
  return true;
}
