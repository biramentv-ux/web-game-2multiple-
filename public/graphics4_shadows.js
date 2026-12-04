/* Conservative improvement of existing sun shadow softness and bias.
 * Real CSM and GTAO not shipped until WebGL material/physical-device QA.
 * No extra shadow pass and no shadow-casting glass. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function stableShadowPolicy({quality='medium',mobile=false,p95=null}={}){
 const enabled=!mobile&&['high','ultra'].includes(quality);
 return Object.freeze({enabled,extraPasses:0,
  normalBias:quality==='ultra'?.043:.052,
  radius:quality==='ultra'?1.5:2.1,
  csm:false,gtao:false,
  qualityLimited:Number.isFinite(p95)&&p95>19.5});
}
export function tuneStableShadow({sun,renderer,quality='medium',mobile=false,p95=null}={}){
 const policy=stableShadowPolicy({quality,mobile,p95});
 if(!policy.enabled||!sun?.shadow||!renderer?.shadowMap?.enabled||!sun.castShadow)
  return false;
 // Keep existing shadow resolution/cascades unchanged; avoid recompilation.
 sun.shadow.normalBias=clamp(policy.normalBias,.02,.08);
 sun.shadow.radius=clamp(policy.radius,1,3);
 return true;
}
