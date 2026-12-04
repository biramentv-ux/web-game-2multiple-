/* Conservative GPU gate. Optional post processing is NEVER a gameplay feature. */
export function postfxAllowed({quality='medium',mobile=false,p95=null,enabled=true}={}){
 return Boolean(enabled)&&!mobile&&['high','ultra'].includes(quality)&&
   !(Number.isFinite(p95)&&p95>19.5);
}
export function edgeSmoothingPolicy({quality='medium',mobile=false}={}){
 const enabled=postfxAllowed({quality,mobile});
 return Object.freeze({enabled,mode:enabled?'fxaa':'native',
  additionalPostFxPasses:0, // share the existing Bloom EffectPass
  lowGpuCost:!enabled});
}
export function bloomSettings(hour=12,weather='clear',quality='high'){
 const h=Number.isFinite(hour)?((hour%24)+24)%24:12;
 const night=h<6||h>=19;
 const wet=['rain','storm','snow'].includes(weather);
 return {luminanceThreshold:night ? 0.82 : 1.04,
   intensity:(quality==='ultra' ? 0.54 : 0.38)*(night?1:.7)*(wet?1.12:1),
   mipmapBlur:true};
}
/**
 * Deterministic GPU budget with hysteresis. Slow frames cut expensive bloom
 * immediately. Recover only after sustained healthy frames and cooldown.
 * Frame P95 comes from local requestAnimationFrame, not a GPU hardware timer.
 */
export function createPostfxBudget({slowMs=19.5,recoverMs=16.5,
  cooldownSeconds=8,recoverSeconds=2}={}){
 let blocked=false,remaining=0,healthy=0,throttles=0,recoveries=0;
 const dtSafe=dt=>Number.isFinite(dt)?Math.max(0,Math.min(.05,dt)):0;
 function allow({quality='medium',mobile=false,p95=null,dt=1/60}={}){
  if(!postfxAllowed({quality,mobile,p95:null}))return false;
  if(Number.isFinite(p95)&&p95>slowMs){
   if(!blocked)throttles++;
   blocked=true;remaining=cooldownSeconds;healthy=0;
   return false;
  }
  if(!blocked)return true;
  const step=dtSafe(dt);
  remaining=Math.max(0,remaining-step);
  healthy=Number.isFinite(p95)&&p95<=recoverMs?healthy+step:0;
  if(remaining<=0&&healthy>=recoverSeconds){
   blocked=false;recoveries++;healthy=0;
   return true;
  }
  return false;
 }
 function reset(){blocked=false;remaining=0;healthy=0;}
 return {allow,reset,stats:()=>({blocked,
  cooldownRemaining:+remaining.toFixed(2),healthySeconds:+healthy.toFixed(2),
  throttles,recoveries})};
}
