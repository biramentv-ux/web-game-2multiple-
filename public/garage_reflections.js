/* Safe physically-based showroom highlights for glTF PBR paint and metal.
 * Uses bounded direct specular lights, no scene/environment texture generation:
 * PMREM/IBL path was rejected after a real headless Chrome render regression.
 * Desktop only, lazy initialization and complete cleanup on garage close. */
import * as THREE from '/vendor/three.module.js';
export function createGarageStudioReflections(scene){
 if(!scene?.isScene)throw Error('Studio highlights require a Three.js scene');
 const lights=[];
 const dayColors=[0xfff8ea,0x91dcff,0xb7d8ff];
 const nightColors=[0x88baff,0x4abafc,0xffac72];
 const dayIntensities=[55,44,28];
 function spotlight(name,color,intensity,x,y,z,angle){
  const light=new THREE.SpotLight(color,intensity,0,angle,.82,1);
  light.name=name;light.position.set(x,y,z);
  light.target.position.set(0,.8,0);
  light.castShadow=false;scene.add(light,light.target);
  lights.push(light);
 }
 spotlight('WarmHoodSoftbox',0xfff8ea,55,-5,7,5,.75);
 spotlight('CoolShoulderSoftbox',0x91dcff,44,5,6,0,.72);
 spotlight('RearRimStrip',0xb7d8ff,28,1,6,-6,.65);
 function setMode(mode='day'){
  if(!['day','night'].includes(mode))throw Error('Unknown DYRAK studio lighting mode');
  const night=mode==='night';
  for(let i=0;i<lights.length;i++){
   lights[i].color.setHex(night?nightColors[i]:dayColors[i]);
   lights[i].intensity=dayIntensities[i]*(night?.74:1);
  }
  return mode;
 }
 return {setMode,dispose(){
  for(const light of lights){light.target.removeFromParent();light.removeFromParent();light.dispose();}
 }};
}
