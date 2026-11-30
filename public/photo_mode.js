/*
 * Dyrak Scene Studio: lightweight, first-party photo camera controls.
 * Inspired by the interactive inspection/screenshot workflow described by
 * Estella (Apache-2.0). No Estella code, assets or editor is embedded.
 *
 * This camera is client-only. It never pauses or alters authoritative races.
 */
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
export const PHOTO_PRESETS=Object.freeze(['wide','close','top']);

export function createPhotoMode(){
  let active=false,yaw=.65,pitch=.45,distance=180;
  function preset(name='wide',hasCar=false){
    if(!PHOTO_PRESETS.includes(name))return false;
    if(name==='wide'){yaw=.65;pitch=.47;distance=hasCar?48:210;}
    if(name==='close'){yaw=2.3;pitch=.28;distance=hasCar?16:90;}
    if(name==='top'){yaw=0;pitch=1.38;distance=hasCar?45:220;}
    return true;
  }
  function enter(hasCar=false){
    active=true;
    preset(hasCar?'close':'wide',hasCar);
  }
  function exit(){active=false;}
  function orbit(dx,dy){
    if(!active)return;
    yaw+=(clamp(finite(dx,0),-250,250))*.006;
    pitch=clamp(pitch+clamp(finite(dy,0),-250,250)*.005,.12,1.43);
  }
  function zoom(delta){
    if(!active)return;
    distance=clamp(distance+clamp(finite(delta,0),-600,600)*.6,10,480);
  }
  function view(anchor={}){
    const target={
      x:finite(anchor.x,0),
      y:finite(anchor.y,10),
      z:finite(anchor.z,0)
    };
    const horizontal=Math.cos(pitch)*distance;
    return {
      x:target.x+Math.sin(yaw)*horizontal,
      y:target.y+Math.sin(pitch)*distance,
      z:target.z+Math.cos(yaw)*horizontal,
      target
    };
  }
  return {enter,exit,preset,orbit,zoom,view,
    get active(){return active;},
    get distance(){return distance;},
    get pitch(){return pitch;}
  };
}
