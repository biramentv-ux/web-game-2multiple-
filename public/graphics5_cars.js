/* DYRAK original premium appearance for the existing procedural car.
 * No cloned commercial vehicle meshes, no new GPU clearcoat shader variants,
 * no extra dynamic shadow caster and no changes to 6DoF physics/ownership.
 */
import * as THREE from '/vendor/three.module.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function premiumCarPolicy({quality='medium',mobile=false,
  localPlayer=false,tier=0}={}){
 const enabled=!mobile&&['high','ultra'].includes(quality)&&tier>=3;
 return Object.freeze({enabled,full:enabled,
  maxAdditionalMeshes:enabled?11:0,castShadow:false});
}
function mesh(root,geometry,material,name,x,y,z){
 const m=new THREE.Mesh(geometry,material);m.name='DYRAK / '+name;
 m.position.set(x,y,z);m.castShadow=false;root.add(m);return m;
}
export function attachPremiumCarAppearance(car,{quality='medium',mobile=false,
  localPlayer=false,tier=0}={}){
 const policy=premiumCarPolicy({quality,mobile,localPlayer,tier});
 if(!car?.isGroup||!policy.enabled||car.userData.premiumVisual)return null;
 const layer=new THREE.Group();
 layer.name='DYRAK original vehicle premium detail / cosmetic only';
 layer.userData.dyrakPremiumVisual=true;
 car.add(layer);
 const brushed=new THREE.MeshStandardMaterial({color:0x859ba5,metalness:.78,roughness:.33});
 const brake=new THREE.MeshStandardMaterial({color:0xb63744,metalness:.38,roughness:.31,
   emissive:0x260709,emissiveIntensity:.13});
 const clear=new THREE.MeshBasicMaterial({color:0xc2e8ff,transparent:true,opacity:.68,depthWrite:false});
 for(const side of [-1,1]){
  const x=side*1.12;
  mesh(layer,new THREE.TorusGeometry(.23,.024,6,16),brushed,
    'machined-wheel-rotor',x,.50,1.52).rotation.y=Math.PI/2;
  mesh(layer,new THREE.TorusGeometry(.23,.024,6,16),brushed,
    'rear-brake-rotor',x,.50,-1.48).rotation.y=Math.PI/2;
  mesh(layer,new THREE.BoxGeometry(.37,.08,.07),clear,
    'headlamp-lens',side*.87,.96,2.60);
  mesh(layer,new THREE.BoxGeometry(.25,.07,.07),brake,
    'tail-LED',side*.85,.96,-2.62);
  mesh(layer,new THREE.BoxGeometry(.46,.034,.14),brushed,
    'hood-aero-louvre',side*.61,1.075,1.63);
 }
 // A visible damage decal uses a simple transparent material, no geometry
 // distortion and no false dents in the server collision hull.
 const damageMaterial=new THREE.MeshBasicMaterial({color:0x11151c,
   transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
 const damage=mesh(layer,new THREE.PlaneGeometry(.72,.18),damageMaterial,
   'cosmetic-damage-scuff',-.62,1.115,1.75);
 damage.rotation.x=-Math.PI/2;
 damage.visible=false;
 car.userData.premiumVisual={layer,damage,policy};
 layer.visible=policy.enabled;
 return layer;
}
export function updatePremiumCarAppearance(car,carState,{
 quality='medium',mobile=false,tier=0}={}){
 const entry=car?.userData?.premiumVisual;
 if(!entry)return false;
 const policy=premiumCarPolicy({quality,mobile,tier});
 entry.layer.visible=policy.enabled;
 const severity=clamp(Number(carState?.damage)||0,0,100);
 entry.damage.visible=policy.enabled&&severity>15;
 entry.damage.material.opacity=entry.damage.visible?
   clamp((severity-15)/100,.04,.5):0;
 return entry.layer.visible;
}
