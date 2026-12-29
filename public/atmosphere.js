import * as THREE from '/vendor/three.module.js';
import {createCelestialSky} from '/celestial_sky.js';

/**
 * Dyrak Atmosphere / original lightweight Three.js renderer.
 * Inspired by the weather, sky and time-of-day feature categories documented
 * by Estella (Apache-2.0), but no Estella source or assets are copied.
 * One Points draw call per weather field. Instanced static world remains intact.
 */
const WEATHER=new Set(['clear','rain','fog','snow']);
const HOURS={dawn:6.25,day:12.5,dusk:18.4,night:23};
const PERIOD_MS=30*60*1000;
const TAU=Math.PI*2;
function limit(value,a,b){return Math.max(a,Math.min(b,value));}
function pseudo(n){const k=Math.sin(n*127.1+19.3)*43758.5453;return k-Math.floor(k);}
export function readAtmosphere(value){
  const a=value&&typeof value==='object'?value:{};
  const timeOfDay=Object.hasOwn(HOURS,a.timeOfDay)?a.timeOfDay:'dusk';
  const weather=WEATHER.has(a.weather)?a.weather:'clear';
  const hour=Number.isFinite(a.hour)?((a.hour%24)+24)%24:HOURS[timeOfDay];
  return {weather,timeOfDay,cycle:a.cycle===true,hour};
}
export function skyPalette(hour,weather){
  const solar=Math.sin(((hour-6)/24)*TAU);
  const day=limit(solar*1.6+.1,0,1);
  const twilight=Math.max(
    Math.exp(-Math.pow((hour-6.15)/1.5,2)),
    Math.exp(-Math.pow((hour-18.15)/1.5,2))
  );
  const sky=new THREE.Color(0x061124).lerp(new THREE.Color(0x82bedf),day);
  sky.lerp(new THREE.Color(0xfaa06a),twilight*.30);
  const overcast=weather==='rain'?.39:weather==='snow'?.29:weather==='fog'?.24:0;
  sky.lerp(new THREE.Color(0x263344),overcast);
  return {sky,solar,day,twilight,overcast};
}
export function createAtmosphere(scene,hemisphere,sun,quality='medium',{realCity=false,mobile=false}={}){
  const celestial=createCelestialSky(scene,{quality,mobile});
  const count=quality==='low'?80:quality==='medium'?180:320;
  const positions=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    positions[i*3]=(pseudo(i*3+12)-.5)*110;
    positions[i*3+1]=pseudo(i*3+13)*55+2;
    positions[i*3+2]=(pseudo(i*3+14)-.5)*110;
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const material=new THREE.PointsMaterial({
    color:0xb8dffa,size:.34,transparent:true,opacity:.7,
    depthWrite:false,sizeAttenuation:true
  });
  const drops=new THREE.Points(geometry,material);
  drops.frustumCulled=false;
  drops.visible=false;
  drops.name='DYRAK / Dynamic precipitation';
  scene.add(drops);
  let current='clear';
  let lastWeather='';
  // Reuse the exact palette for a fixed hour/weather. Never skip per-frame
  // camera, fog/lighting assignments or precipitation movement.
  let palette=null,paletteHour=null,paletteWeather=null;
  const warmSunTint=new THREE.Color(0xffab77);
  function update(raw,dt,camera){
    const env=readAtmosphere(raw);
    if(palette===null||paletteHour!==env.hour||paletteWeather!==env.weather){
      palette=skyPalette(env.hour,env.weather);paletteHour=env.hour;paletteWeather=env.weather;
    }
    scene.background.copy(palette.sky);
    celestial.update({hour:env.hour,weather:env.weather,camera,palette});
    if(scene.fog){
      scene.fog.color.copy(palette.sky);
      // Sofia is measured in world meters: avoid 100 m arcade visibility cutoff.
      scene.fog.density=realCity?
        (env.weather==='fog'?.0018:env.weather==='rain'?.00052:
         env.weather==='snow'?.00075:.00014):
        (env.weather==='fog'?.008:env.weather==='rain'?.0038:
         env.weather==='snow'?.0045:.0018);
    }
    const a=((env.hour-6)/24)*TAU;
    sun.position.set(Math.cos(a)*200,Math.max(-80,palette.solar*260),-80);
    sun.intensity=limit(.12+palette.day*2.15-palette.overcast*.6,.08,2.4);
    sun.color.set(0xd0e9ff).lerp(warmSunTint,palette.twilight*.65);
    hemisphere.intensity=.48+palette.day*1.3;
    const weather=env.weather;
    drops.visible=weather==='rain'||weather==='snow';
    if(lastWeather!==weather){
      material.color.set(weather==='snow'?0xffffff:0x9bdcff);
      material.size=weather==='snow'?.96:.34;
      material.opacity=weather==='snow'?.9:.7;
      lastWeather=weather;
    }
    if(drops.visible){
      drops.position.set(camera?.position.x||0,0,camera?.position.z||0);
      const speed=weather==='snow'?5:39;
      const wind=weather==='snow'?2.5:9;
      const step=limit(Number(dt)||0,0,.06);
      for(let i=0;i<count;i++){
        positions[i*3+1]-=speed*step;
        positions[i*3]+=wind*step;
        if(positions[i*3+1]<1){
          positions[i*3+1]=55;
          positions[i*3]=(pseudo(i*5+Math.floor(env.hour*71))-.5)*110;
        }
        if(positions[i*3]>55)positions[i*3]=-55;
      }
      geometry.attributes.position.needsUpdate=true;
    }
    current=weather;
    return env;
  }
  return {update,
    syncCamera:camera=>celestial.syncCamera(camera),
    celestialStats:()=>celestial.stats(),
    dispose(){celestial.dispose();drops.removeFromParent();geometry.dispose();material.dispose();},
    get weather(){return current;},get hour(){return lastHour;}};
}
export function progressedHour(atmosphere,elapsedMs){
  const state=readAtmosphere(atmosphere);
  if(!state.cycle)return state.hour;
  return (state.hour+Math.max(0,Number(elapsedMs)||0)/PERIOD_MS*24)%24;
}
