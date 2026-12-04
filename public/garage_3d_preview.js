/* On-demand 3D garage viewer. Never creates a WebGL context before user click. */
import * as THREE from '/vendor/three.module.js';
import {loadNativeGarageCar,choose3DQuality} from '/garage_3d.js';
import {createGarageStudioReflections} from '/garage_reflections.js';
export function createGarage3DPreview({
 button=document.getElementById('garage-3d-toggle'),
 canvas=document.getElementById('garage-3d-canvas'),
 stage=document.getElementById('garage-3d-stage'),
 vehicle=document.getElementById('vehicle'),
 status=document.getElementById('garage-3d-status'),
 nightButton=document.getElementById('garage-light-mode')
}={}){
 if(!button||!canvas||!stage||!vehicle||!status)return {dispose(){}};
 let renderer,scene,camera,rotor,root,studioEnv,studioSun,studioBack,studioHemi,
  nightMode=false,active=false,frame=0,previousFrame=0,lastX=0,dragging=false,token=0;
 function setStudioLighting(){
  if(studioSun){studioSun.intensity=nightMode?.30:3.3;
   studioSun.color.setHex(nightMode?0x9cb6e9:0xffffff);}
  if(studioBack){studioBack.intensity=nightMode?.72:1.5;
   studioBack.color.setHex(nightMode?0xffba8b:0x56aaff);}
  if(studioHemi)studioHemi.intensity=nightMode?.90:2.4;
  studioEnv?.setMode(nightMode?'night':'day');
  if(renderer)renderer.toneMappingExposure=nightMode?.95:1;
  if(nightButton){
   nightButton.setAttribute('aria-pressed',String(nightMode));
   nightButton.textContent=nightMode?'☀ ДНЕВНО ОСВЕТЛЕНИЕ':'☾ НОЩНО ОСВЕТЛЕНИЕ';
  }
 }
 function cleanupMesh(group){
  const textures=new Set(),materials=new Set();
  group?.traverse(obj=>{
   if(!obj.isMesh)return;
   obj.geometry?.dispose();
   for(const material of (Array.isArray(obj.material)?obj.material:[obj.material])){
    if(!material||materials.has(material))continue;
    materials.add(material);
    for(const key of ['map','normalMap','metalnessMap','roughnessMap','aoMap','emissiveMap'])
      if(material[key]&&!textures.has(material[key]))textures.add(material[key]);
   }
  });
  for(const material of materials)material.dispose();
  for(const texture of textures)texture.dispose();
  group?.removeFromParent();
 }
 function loop(now){
  if(!active)return;
  frame=requestAnimationFrame(loop);
  if(document.hidden||now-previousFrame<32)return;previousFrame=now;
  const w=Math.min(640,Math.max(1,stage.clientWidth||320));
  const h=Math.round(Math.max(180,w*.54));
  if(canvas.width!==Math.round(w*renderer.getPixelRatio())||
     canvas.height!==Math.round(h*renderer.getPixelRatio())){
    renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  }
  if(!dragging&&rotor)rotor.rotation.y+=.0035;
  renderer.render(scene,camera);
 }
 function prepare(){
  renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:false,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  scene=new THREE.Scene();
  // Three desktop spotlights produce stable PBR highlights without PMREM fallback issues.
  // Lower-end mobile devices keep the lightweight standard lighting only.
  if(!matchMedia('(pointer:coarse)').matches){
    try{
      studioEnv=createGarageStudioReflections(scene);
    }catch(error){console.warn('DYRAK studio IBL fallback',String(error?.message||error));}
  }
  studioHemi=new THREE.HemisphereLight(0xbde9ff,0x243245,2.4);
  scene.add(studioHemi);
  studioSun=new THREE.DirectionalLight(0xffffff,3.3);
  studioSun.position.set(-5,9,7);scene.add(studioSun);
  studioBack=new THREE.DirectionalLight(0x56aaff,1.5);
  studioBack.position.set(6,5,-4);scene.add(studioBack);
  setStudioLighting();
  camera=new THREE.PerspectiveCamera(42,1,.1,100);
  camera.position.set(5.5,3.1,6.4);camera.lookAt(0,.85,0);
  rotor=new THREE.Group();rotor.rotation.y=.35;scene.add(rotor);
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(2.6,32),
    new THREE.MeshBasicMaterial({color:0x0b1720,transparent:true,opacity:.66}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=.07;
  rotor.add(shadow);
 }
 async function refresh(){
  if(!active)return;
  const now=++token;
  status.textContent='Проверка и зареждане на 3D модел…';
  const id=vehicle.value;
  try{
   const mobile=matchMedia('(pointer:coarse)').matches;
   const quality=document.getElementById('graphics')?.value||'auto';
   const model=await loadNativeGarageCar(id,{mobile,quality,
    preferMeshopt:!mobile&&['high','ultra'].includes(quality)});
   if(!active||now!==token){cleanupMesh(model);return;}
   cleanupMesh(root);root=model;rotor.add(root);
   const selectedLod=choose3DQuality({mobile,quality});
   const resolution=selectedLod==='ultra'?'2K':selectedLod==='high'?'1K':'128px';
   status.textContent='3D '+id.toUpperCase()+' · '+selectedLod.toUpperCase()+' · '+resolution+
     ' PBR · SHA-256 проверен · завърти с пръст или мишка';
  }catch(error){
   if(now!==token||!active)return;
   cleanupMesh(root);root=null;
   status.textContent='3D прегледът не е достъпен. SVG изображението остава активно.';
   console.warn('DYRAK 3D garage preview fallback',String(error?.message||error));
  }
 }
 function close(){
  active=false;token++;
  cancelAnimationFrame(frame);
  cleanupMesh(root);root=null;
  stage.hidden=true;button.textContent='◈ ОТВОРИ 3D ПРЕГЛЕД';
  button.setAttribute('aria-pressed','false');
  if(studioEnv){studioEnv.dispose();studioEnv=null;}
  if(renderer){renderer.dispose();renderer.forceContextLoss();renderer=null;scene=null;camera=null;rotor=null;
   studioSun=null;studioBack=null;studioHemi=null;}
  status.textContent='3D прегледът е изключен. SVG остава достъпен.';
 }
 function open(){
  if(active){close();return;}
  active=true;stage.hidden=false;button.textContent='✕ ЗАТВОРИ 3D ПРЕГЛЕД';
  button.setAttribute('aria-pressed','true');
  try{prepare();frame=requestAnimationFrame(loop);void refresh();}
  catch(error){
   close();status.textContent='WebGL не е наличен. Продължаваме със SVG.';
   console.warn('3D preview unavailable',error);
  }
 }
 function pointerStart(e){if(!active)return;dragging=true;lastX=e.clientX;canvas.setPointerCapture?.(e.pointerId);}
 function pointerMove(e){if(!dragging||!rotor)return;rotor.rotation.y+=(e.clientX-lastX)*.009;lastX=e.clientX;}
 function pointerEnd(){dragging=false;}
 function key(e){
  if(!active||!rotor)return;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   rotor.rotation.y+=(e.key==='ArrowLeft'?.17:-.17);e.preventDefault();
  }
 }
 button.addEventListener('click',open);
 nightButton?.addEventListener('click',()=>{nightMode=!nightMode;setStudioLighting();});
 vehicle.addEventListener('change',()=>{if(active)void refresh();});
 document.getElementById('graphics')?.addEventListener('change',()=>{if(active)void refresh();});
 canvas.addEventListener('pointerdown',pointerStart);
 canvas.addEventListener('pointermove',pointerMove);
 canvas.addEventListener('pointerup',pointerEnd);
 canvas.addEventListener('pointercancel',pointerEnd);
 canvas.addEventListener('keydown',key);
 window.addEventListener('pagehide',close);
 return {dispose:close};
}
