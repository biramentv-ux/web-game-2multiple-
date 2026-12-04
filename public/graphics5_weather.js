/* Visual-only tyre spray and dust for an original city racing scene.
 * Entirely client-side, pooled and opt-in for High/Ultra desktop.
 * Eight simple billboards, no volumetric raymarch, no collision forces. */
import * as THREE from '/vendor/three.module.js';
import {graphicsStagePolicy} from '/graphics4_policy.js';
export function weatherVisualPolicy({quality='medium',mobile=false,
  weather='clear',p95=null}={}){
 const p=graphicsStagePolicy({quality,mobile,p95});
 return Object.freeze({enabled:p.dynamicSpray&&['rain','snow'].includes(weather),
  mode:weather==='rain'?'spray':weather==='snow'?'snow':'off',
  maxParticles:p.dynamicSpray?8:0});
}
export function attachWeatherVisual(car,{quality='medium',mobile=false}={}){
 if(!car?.isGroup||mobile||!['high','ultra'].includes(quality)||car.userData.weatherVisual)
  return null;
 const geometry=new THREE.PlaneGeometry(.21,.56);
 const material=new THREE.MeshBasicMaterial({color:0xb6dae6,transparent:true,
  opacity:.18,depthWrite:false,side:THREE.DoubleSide});
 const pool=new THREE.InstancedMesh(geometry,material,8);
 pool.name='DYRAK bounded wheel splash / visual only';
 pool.frustumCulled=false;
 pool.visible=false;pool.count=0;
 pool.userData.dyrakOwnedGeometry=true;
 car.add(pool);
 car.userData.weatherVisual=pool;
 return pool;
}
export function updateWeatherVisual(car,carState,{quality='medium',
  mobile=false,weather='clear',p95=null,time=0}={}){
 const mesh=car?.userData?.weatherVisual;
 if(!mesh)return false;
 const policy=weatherVisualPolicy({quality,mobile,weather,p95});
 const speed=Math.abs(Number(carState?.speed)||0);
 mesh.visible=policy.enabled&&speed>7;
 mesh.count=mesh.visible?Math.min(8,Math.max(2,Math.round(speed/5))):0;
 if(!mesh.visible)return false;
 const dummy=new THREE.Object3D();
 for(let i=0;i<mesh.count;i++){
  const side=i%2?-1:1;
  const phase=((time*3+i*.37)%1+1)%1;
  dummy.position.set(side*(.89+phase*.14),.12+phase*.17,
    -1.7-phase*(.8+Math.min(3,speed/15)));
  dummy.rotation.set(0,i*.73,phase*.24);
  dummy.scale.set(.5+phase*.65,.6+phase*1.6,1);
  dummy.updateMatrix();
  mesh.setMatrixAt(i,dummy.matrix);
 }
 mesh.instanceMatrix.needsUpdate=true;
 return true;
}
