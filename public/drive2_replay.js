/* Server-acknowledged, bounded input replay for LOCAL VISUAL pose only.
 * Replays accepted-pending controls as a lightweight 2D kinematic estimate;
 * true 6DoF tire/terrain collisions remain exclusively on the server.
 * Never writes game physics or network input from a predicted pose. */
const finite=(v,f=0)=>Number.isFinite(v)?v:f;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const MAX_SEQ=2147483647;
function wrapYaw(y){return Math.atan2(Math.sin(y),Math.cos(y));}
export function replayKinematic(p,input,{step=1/20,maxSpeed=64}={}){
 const dt=clamp(finite(step),0,.05);
 const throttle=clamp(finite(input?.throttle),0,1);
 const brake=clamp(finite(input?.brake),0,1);
 const steer=clamp(finite(input?.steer),-1,1);
 const reverse=input?.reverse===true&&throttle===0&&brake===0;
 let speed=clamp(finite(p.speed),-12,maxSpeed);
 const drag=.0027*speed*Math.abs(speed);
 const acc=(reverse?-8.5:throttle*13)-drag-brake*22*Math.sign(speed||1);
 speed=clamp(speed+clamp(acc,-20,18)*dt,-9,maxSpeed);
 if(brake&&Math.abs(speed)<.35)speed=0;
 const turnAngle=.51/(1+Math.max(0,Math.abs(speed)-8)/38);
 const yawRate=clamp(speed/2.72*Math.tan(turnAngle*steer)*.29,-1.55,1.55);
 const yaw=wrapYaw(finite(p.yaw)+yawRate*dt);
 return {x:finite(p.x)+Math.sin(yaw)*speed*dt,
  z:finite(p.z)+Math.cos(yaw)*speed*dt,
  yaw,speed,y:Number.isFinite(p.y)?p.y:null};
}
export function createLocalInputReplayer({maxPending=20,maxReplaySeconds=.35}={}){
 const max=clamp(Math.round(finite(maxPending,20)),4,32);
 const horizon=clamp(finite(maxReplaySeconds,.35),.10,.5);
 let base=null,ack=-1,serverTick=-1,lastInputSeq=-1;
 const pending=[];
 function record({seq,input,at=0}={}){
  if(!Number.isSafeInteger(seq)||seq<0||seq>MAX_SEQ||seq<=lastInputSeq)return false;
  lastInputSeq=seq;
  const command={
   seq,at:finite(at),
   input:{
    throttle:clamp(finite(input?.throttle),0,1),
    brake:clamp(finite(input?.brake),0,1),
    steer:clamp(finite(input?.steer),-1,1),
    reverse:input?.reverse===true,
    handbrake:input?.handbrake===true
   }
  };
  if(seq>ack)pending.push(command);
  while(pending.length>max)pending.shift();
  return true;
 }
 function acknowledge(pose,{inputAck=-1,tick=-1}={}){
  if(!pose||!Number.isFinite(pose.x)||!Number.isFinite(pose.z)||
     !Number.isFinite(pose.yaw)||!Number.isFinite(pose.speed)||
     !Number.isSafeInteger(inputAck)||inputAck< -1||
     !Number.isSafeInteger(tick)||tick<0)return false;
  if(tick<=serverTick)return false;
  serverTick=tick;ack=Math.max(ack,inputAck);
  base={x:pose.x,z:pose.z,yaw:wrapYaw(pose.yaw),
   speed:clamp(pose.speed,-12,64),y:Number.isFinite(pose.y)?pose.y:null};
  // Network packet loss can create gaps in input sequence; never synthesize
  // commands or replay indefinitely against an old authoritative pose.
  while(pending.length&&pending[0].seq<=ack)pending.shift();
  return true;
 }
 function visual(){
  if(!base)return null;
  let p=base;
  const replayed=Math.min(pending.length,Math.floor(horizon/.05));
  for(let i=pending.length-replayed;i<pending.length;i++)
    p=replayKinematic(p,pending[i].input);
  return {...p,replayed,ack};
 }
 function clear(){base=null;ack=-1;serverTick=-1;lastInputSeq=-1;pending.length=0;}
 return {record,acknowledge,visual,clear,
  get pending(){return pending.length;},get ack(){return ack;},get serverTick(){return serverTick;}};
}
