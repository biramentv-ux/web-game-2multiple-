/* DYRAK original analytic day/night skydome, sun, moon and stars.
 * Camera-relative celestial visuals only; NOT real ephemerides, satellite
 * data, astronomy, cloud raymarching or gameplay light/physics changes.
 * Four draw calls on medium/high/ultra desktop. Low and coarse touch
 * keep existing inexpensive scene.background with ZERO new sky GPU work.
 * No downloaded textures, external models, shaders or network requests. */
import * as THREE from '/vendor/three.module.js';

const TAU=Math.PI*2;
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
const safeHour=h=>((Number.isFinite(h)?h:12)%24+24)%24;
function hash(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}

export function celestialPolicy({quality='medium',mobile=false}={}){
 const tier=!mobile&&['medium','high','ultra'].includes(quality)?quality:'fallback';
 return Object.freeze({
  enabled:tier!=='fallback',tier,
  radialSegments:tier==='ultra'?40:tier==='high'?32:tier==='medium'?24:0,
  heightSegments:tier==='ultra'?22:tier==='high'?18:tier==='medium'?12:0,
  stars:tier==='ultra'?360:tier==='high'?200:tier==='medium'?96:0,
  maxDrawCalls:tier==='fallback'?0:4,
  domeRadius:1060
 });
}
export function solarDirection(hour=12){
 const angle=(safeHour(hour)-6)/24*TAU;
 return new THREE.Vector3(Math.cos(angle),Math.sin(angle)*1.16,-.33).normalize();
}
export function celestialBrightness(hour=12,weather='clear'){
 const h=safeHour(hour);
 const solar=Math.sin((h-6)/24*TAU);
 const day=clip(solar*1.6+.1,0,1);
 const night=Math.max(clip((7-h)/1.5,0,1),clip((h-18.7)/1.4,0,1));
 const overcast=weather==='rain'?.48:weather==='fog'?.67:
  weather==='snow'?.35:0;
 return {
  sun:clip(day*1.5,0,1),
  moon:clip(night*(1-overcast*.65),0,1),
  stars:Math.pow(clip(night,0,1),1.25)*(1-overcast),
  haze:overcast
 };
}

const VERTEX=[
 'varying vec3 vSkyDirection;',
 'void main(){',
 ' vSkyDirection=position;',
 ' gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);',
 '}'
].join('\n');
const FRAGMENT=[
 'uniform vec3 uZenith;',
 'uniform vec3 uHorizon;',
 'uniform vec3 uUnder;',
 'uniform vec3 uSunDirection;',
 'uniform float uSunGlow;',
 'varying vec3 vSkyDirection;',
 'void main(){',
 ' vec3 ray=normalize(vSkyDirection);',
 ' float horizon=smoothstep(-0.035,0.72,ray.y);',
 ' vec3 color=mix(uHorizon,uZenith,horizon);',
 ' float below=1.0-smoothstep(-0.50,-0.01,ray.y);',
 ' color=mix(color,uUnder,below);',
 ' float alignment=max(dot(ray,normalize(uSunDirection)),0.0);',
 ' float scattering=pow(alignment,24.0)*uSunGlow;',
 ' float smallHalo=pow(alignment,200.0)*uSunGlow;',
 ' color+=vec3(0.94,0.48,0.21)*(scattering*.34+smallHalo*.15);',
 ' gl_FragColor=vec4(color,1.0);',
 ' #include <tonemapping_fragment>',
 ' #include <colorspace_fragment>',
 '}'
].join('\n');

export function createCelestialSky(scene,{quality='medium',mobile=false}={}){
 if(!scene?.isScene)throw Error('DYRAK celestial scene missing');
 const policy=celestialPolicy({quality,mobile});
 if(!policy.enabled)return {
  enabled:false,policy,
  update:()=>false,syncCamera:()=>false,dispose:()=>{},stats:()=>({enabled:false,drawCalls:0,stars:0})
 };
 const uniforms={
  uZenith:{value:new THREE.Color(0x35668c)},
  uHorizon:{value:new THREE.Color(0xa6c8d7)},
  uUnder:{value:new THREE.Color(0x253448)},
  uSunDirection:{value:solarDirection()},
  uSunGlow:{value:.3}
 };
 const root=new THREE.Group();
 root.name='DYRAK / analytic camera-relative celestial sky';
 const dome=new THREE.Mesh(
  new THREE.SphereGeometry(policy.domeRadius,policy.radialSegments,policy.heightSegments),
  new THREE.ShaderMaterial({
   uniforms,vertexShader:VERTEX,fragmentShader:FRAGMENT,
   side:THREE.BackSide,depthWrite:false,depthTest:true,
   fog:false,transparent:false
  })
 );
 dome.name='DYRAK / sky gradient and atmospheric sunlight';
 dome.renderOrder=-200;
 root.add(dome);

 const sun=new THREE.Mesh(new THREE.SphereGeometry(15,18,12),
  new THREE.MeshBasicMaterial({color:0xffe6be,transparent:true,
   opacity:1,depthWrite:false,fog:false,toneMapped:false}));
 sun.name='DYRAK / stylized sun';
 sun.renderOrder=-190;
 root.add(sun);

 const moon=new THREE.Mesh(new THREE.SphereGeometry(11,18,12),
  new THREE.MeshBasicMaterial({color:0xcddff0,transparent:true,
   opacity:0,depthWrite:false,fog:false,toneMapped:false}));
 moon.name='DYRAK / stylized moon';
 moon.renderOrder=-190;
 root.add(moon);

 const rng=hash(0xD4A45EED);
 const coords=new Float32Array(policy.stars*3),colors=new Float32Array(policy.stars*3);
 for(let i=0;i<policy.stars;i++){
  const elevation=.055+rng()*.91;
  const az=rng()*TAU,r=Math.sqrt(1-elevation*elevation)*965;
  coords[i*3]=Math.sin(az)*r;
  coords[i*3+1]=elevation*965;
  coords[i*3+2]=Math.cos(az)*r;
  const tint=.72+rng()*.28;
  colors[i*3]=tint;colors[i*3+1]=tint*(.94+rng()*.06);
  colors[i*3+2]=1;
 }
 const starsGeometry=new THREE.BufferGeometry();
 starsGeometry.setAttribute('position',new THREE.BufferAttribute(coords,3));
 starsGeometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
 const stars=new THREE.Points(starsGeometry,new THREE.PointsMaterial({
  vertexColors:true,color:0xffffff,
  size:policy.tier==='ultra'?2.4:2.0,sizeAttenuation:false,
  transparent:true,opacity:0,depthWrite:false,depthTest:true,fog:false
 }));
 stars.name='DYRAK / deterministic star field';
 stars.renderOrder=-185;
 root.add(stars);
 scene.add(root);
 let disposed=false,lastHour=null,lastVisible=0;
 let direction=null,directionHour=null,brightness=null,brightnessHour=null,brightnessWeather=null;
 const fallbackBackground=new THREE.Color(0x6da2c7),horizonTint=new THREE.Color(0xffbd83);
 function syncCamera(camera){
  if(disposed||!camera?.position?.isVector3)return false;
  root.position.copy(camera.position);
  return true;
 }
 function update({hour=12,weather='clear',camera=null,palette=null}={}){
  if(disposed)return false;
  const h=safeHour(hour);
  // No quantization: even the smallest change in a cycling hour is evaluated.
  // The caller's mutable palette and camera are still consumed every frame.
  if(direction===null||directionHour!==h){direction=solarDirection(h);directionHour=h;}
  if(brightness===null||brightnessHour!==h||brightnessWeather!==weather){
   brightness=celestialBrightness(h,weather);brightnessHour=h;brightnessWeather=weather;
  }
  uniforms.uSunDirection.value.copy(direction);
  uniforms.uSunGlow.value=brightness.sun;
  // Only game-provided sky colors; no actual observations of Sofia weather.
  const background=palette?.sky?.isColor?palette.sky:fallbackBackground;
  const twilight=Number.isFinite(palette?.twilight)?clip(palette.twilight,0,1):0;
  uniforms.uZenith.value.copy(background).multiplyScalar(.74+brightness.sun*.18);
  uniforms.uHorizon.value.copy(background)
   .lerp(horizonTint,twilight*.32).multiplyScalar(1.05);
  uniforms.uUnder.value.copy(background).multiplyScalar(.58);
  sun.visible=brightness.sun>.005;
  if(sun.visible){
   sun.position.copy(direction).multiplyScalar(930);
   sun.material.opacity=brightness.sun;
  }
  moon.visible=brightness.moon>.04;
  if(moon.visible){
   moon.position.copy(direction).multiplyScalar(-930);
   moon.material.opacity=brightness.moon*.88;
  }
  stars.visible=brightness.stars>.02;
  stars.material.opacity=brightness.stars*.86;
  stars.rotation.y=(h/24)*TAU*.12;
  syncCamera(camera);
  lastHour=h;lastVisible=brightness.stars;
  return true;
 }
 function dispose(){
  if(disposed)return;
  disposed=true;
  root.removeFromParent();
  dome.geometry.dispose();dome.material.dispose();
  sun.geometry.dispose();sun.material.dispose();
  moon.geometry.dispose();moon.material.dispose();
  stars.geometry.dispose();stars.material.dispose();
 }
 return {enabled:true,policy,update,syncCamera,dispose,
  stats:()=>({enabled:!disposed,drawCalls:disposed?0:4,stars:policy.stars,
   lastHour,starVisibility:lastVisible})};
}
