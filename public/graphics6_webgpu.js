/* WebGPU 6.0 capability probe: experimental only.
 * Never switches the existing authoritative WebGL renderer. WebGPU shader
 * feature parity is not yet audited, and this exposes no private GPU strings.
 */
export function webgpuCapability({gpu=typeof navigator==='object'?navigator.gpu:null,
  secure=typeof isSecureContext==='boolean'?isSecureContext:false}={}){
 return Object.freeze({experimental:true,
  secureContext:Boolean(secure),
  browserGpuApi:Boolean(gpu&&typeof gpu.requestAdapter==='function'),
  readyForProduction:false,
  backend:'webgl2',
  reason:!secure?'requires-secure-context':!gpu?'api-unavailable':
   'needs-independent-shader-material-device-qa'});
}
export async function inspectWebgpuAdapter({gpu=typeof navigator==='object'?navigator.gpu:null,
  secure=typeof isSecureContext==='boolean'?isSecureContext:false}={}){
 const basic=webgpuCapability({gpu,secure});
 if(!basic.secureContext||!basic.browserGpuApi)return basic;
 try{
  const adapter=await gpu.requestAdapter({powerPreference:'high-performance'});
  return Object.freeze({...basic,adapterAvailable:!!adapter,
   // Deliberately do not request the device or reveal vendor/device IDs.
   readyForProduction:false,
   reason:adapter?'adapter-present-not-yet-integrated':'adapter-unavailable'});
 }catch{return Object.freeze({...basic,adapterAvailable:false,
   reason:'adapter-probe-failed'});}
}
