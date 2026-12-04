/* Dyrak Racing 2.0: visual-only interpolation for remote cars.
 * The 60 Hz authoritative server remains the sole physics/collision authority.
 * 15 Hz incoming state packets are buffered locally to smooth network jitter.
 * No external network calls, timers, storage or client-owned physical impulses. */
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export function createRemoteSnapshotBuffer({delayMs=105,maxSamples=12}={}){
 const window=clamp(finite(delayMs,105),60,220);
 const max=clamp(Math.round(finite(maxSamples,12)),3,24);
 const history=[];
 function push(cars,timeMs){
  if(!Array.isArray(cars)||!Number.isFinite(timeMs))return false;
  const last=history.at(-1);
  // Drop duplicates / out-of-order local arrival timestamps.
  if(last&&timeMs<=last.at)return false;
  const byId=new Map();
  for(const car of cars){
   if(typeof car?.id!=='string'||car.id.length>120||
      !Number.isFinite(car.x)||!Number.isFinite(car.z)||
      !Number.isFinite(car.yaw))continue;
   byId.set(car.id,{x:car.x,z:car.z,yaw:car.yaw,
     y:Number.isFinite(car.y)?car.y:null,speed:finite(car.speed)});
  }
  history.push({at:timeMs,byId});
  if(history.length>max)history.shift();
  return true;
 }
 function sample(id,nowMs){
  if(typeof id!=='string'||!Number.isFinite(nowMs)||history.length===0)return null;
  const target=nowMs-window;
  let before=null,after=null;
  for(const item of history){
   if(item.at<=target)before=item;
   if(item.at>=target){after=item;break;}
  }
  before=before||history[0];
  after=after||history.at(-1);
  const a=before.byId.get(id),b=after.byId.get(id);
  if(!a&&!b)return null;
  if(!a)return {...b};if(!b)return {...a};
  const t=before===after?0:clamp((target-before.at)/(after.at-before.at),0,1);
  return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,
    y:a.y!==null&&b.y!==null?a.y+(b.y-a.y)*t:(b.y??a.y),
    yaw:a.yaw+angleDelta(a.yaw,b.yaw)*t,
    speed:a.speed+(b.speed-a.speed)*t};
 }
 return {push,sample,clear(){history.length=0;},get count(){return history.length;},
   get delayMs(){return window;}};
}
/* Visual correction only, not client-side physics replay. */
export function reconcileVisualPosition(current,authoritative,{dt=1/60,
  maxBlend=14,teleportDistance=35}={}){
 const ax=finite(authoritative?.x),az=finite(authoritative?.z);
 if(!Number.isFinite(current?.x)||!Number.isFinite(current?.z))
  return {x:ax,z:az,snapped:true};
 const error=Math.hypot(ax-current.x,az-current.z);
 if(error>teleportDistance)return {x:ax,z:az,snapped:true};
 const blend=1-Math.exp(-clamp(finite(dt),0,.1)*clamp(finite(maxBlend),1,30));
 return {x:current.x+(ax-current.x)*blend,
   z:current.z+(az-current.z)*blend,snapped:false};
}
