/* Pure mobile/web runtime helpers, no external tracking and no automatic permissions. */
export function createNetworkMeter(){
  let rtt=null,jitter=0,samples=0;
  return {
    sample(ms){
      if(!Number.isFinite(ms)||ms<0||ms>120000)return {ping:rtt,jitter};
      if(rtt!==null)jitter+=(Math.abs(ms-rtt)-jitter)*.25;
      rtt=rtt===null?ms:rtt+(ms-rtt)*.25;
      samples++;
      return {ping:Math.round(rtt),jitter:Math.round(jitter),samples};
    },
    stats(){return {ping:rtt===null?null:Math.round(rtt),jitter:Math.round(jitter),samples};},
    reset(){rtt=null;jitter=0;samples=0;}
  };
}
export function gamepadInput(pad){
  if(!pad||!pad.connected)return null;
  const buttons=pad.buttons||[];
  const axis=Number.isFinite(pad.axes?.[0])?pad.axes[0]:0;
  const steer=Math.abs(axis)>.12?Math.max(-1,Math.min(1,axis)):0;
  const analog=i=>Math.max(0,Math.min(1,Number(buttons[i]?.value)||0));
  return {
    steer, throttle:Math.max(analog(7),buttons[0]?.pressed?1:0),
    brake:Math.max(analog(6),buttons[1]?.pressed?1:0),
    nitro:!!buttons[4]?.pressed,handbrake:!!buttons[2]?.pressed,
    focus:!!buttons[5]?.pressed
  };
}
export function readGamepad(){
  if(!navigator.getGamepads)return null;
  try{
    return Array.from(navigator.getGamepads()).map(gamepadInput).find(Boolean)||null;
  }catch{return null;}
}
export function extrapolateCar(car,elapsedMs){
  // Presentation only. Authoritative server never accepts x,z from browser.
  const t=Math.max(0,Math.min(.12,(Number(elapsedMs)||0)/1000));
  const speed=Math.max(-85,Math.min(85,Number(car?.speed)||0));
  const yaw=Number(car?.yaw)||0;
  return {x:(car?.x||0)+Math.sin(yaw)*speed*t,z:(car?.z||0)+Math.cos(yaw)*speed*t};
}
export function createAdaptiveQuality({onLower=()=>{}}={}){
  let frames=0,totalMs=0,qualityStep=0,lastSample=0;
  return {
    frame(dt,now){
      if(!Number.isFinite(dt)||dt<=0||dt>.2)return;
      totalMs+=dt;frames++;
      if(totalMs<4)return;
      const fps=frames/totalMs;
      frames=0;totalMs=0;
      if(fps<27 && now-lastSample>12000 && qualityStep<2){
        qualityStep++;lastSample=now;onLower(qualityStep,fps);
      }
    },
    get step(){return qualityStep;}
  };
}
