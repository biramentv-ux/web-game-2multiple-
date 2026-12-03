/* Dyrak Racing: bounded car-detail selection, no device fingerprinting.
 * Hysteresis prevents aggressive model rebuilds around a camera threshold.
 * Original player stays detailed. Other cars can switch to cheap procedural
 * geometry on mobile without changing server physics or collision bounds.
 */
export function carDetailPolicy({mobile=false,quality='medium',distance=0,
  localPlayer=false,previous='full'}={}){
 if(localPlayer)return 'full';
 if(mobile||quality==='low')return 'lite';
 const d=Number.isFinite(distance)?Math.max(0,distance):Infinity;
 // High/Ultra machines keep nearby rivals detailed; distant cars use ~12
 // meshes with small wheel tessellation. Old meshes are disposed on swap.
 const threshold=quality==='ultra'?110:quality==='high'?85:65;
 return previous==='lite'?(d<threshold*.72?'full':'lite')
   :(d>threshold?'lite':'full');
}
