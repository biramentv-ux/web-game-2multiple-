/* Independent, multi-pointer touch controls for mobile multiplayer.
 * No global gestures, no synthetic clicks, and no server-side state changes. */
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function mergeDrivingInput({keys={},touch={},pad=null,tiltEnabled=false,tiltSteer=0}={}){
 const keyboard=(keys.right?1:0)-(keys.left?1:0);
 const direction=(touch.right?1:0)-(touch.left?1:0);
 const touchSteer=clamp(Number(touch.steer)||0,-1,1);
 const steer=Math.abs(touchSteer)>.025?touchSteer:direction||keyboard||(
   Math.abs(pad?.steer||0)>.10?pad.steer:tiltEnabled?tiltSteer:0);
 const active=name=>!!keys[name]||!!touch[name];
 const requestedForward=clamp(Math.max(active('throttle')?1:0,Number(pad?.throttle)||0),0,1);
 const brake=clamp(Math.max(active('brake')?1:0,Number(pad?.brake)||0),0,1);
 const requestedReverse=active('reverse');
 // Brake always wins; pressing forward+reverse simultaneously is neutral.
 return {
  steer:clamp(steer,-1,1),
  // Preserve existing analog gamepad gas/brake overlap; only reverse+gas is neutral.
  throttle:requestedReverse?0:requestedForward,
  brake,
  reverse:requestedReverse&&!requestedForward&&!brake,
  nitro:active('nitro')||!!pad?.nitro,handbrake:active('handbrake')||!!pad?.handbrake,
  focus:active('focus')||!!pad?.focus
 };
}
export function createTouchControls({wheel,buttons=[]}={}){
 const pointers=new Map(),held=new Map();
 let wheelPointer=null,steer=0;
 function setSteer(value){
  steer=clamp(value,-1,1);
  if(wheel){
   wheel.style.setProperty('--steer-x',Math.round(steer*49)+'px');
   wheel.setAttribute('aria-valuenow',String(Math.round(steer*100)));
  }
 }
 function updateWheel(event){
  const box=wheel.getBoundingClientRect();
  const half=Math.max(24,Math.min(72,box.width*.34));
  setSteer((event.clientX-box.left-box.width/2)/half);
 }
 function secureCapture(element,event){
  try{element.setPointerCapture?.(event.pointerId);}catch{}
 }
 if(wheel){
  wheel.addEventListener('pointerdown',event=>{
   if(wheelPointer!==null)return;
   event.preventDefault();
   wheelPointer=event.pointerId;secureCapture(wheel,event);updateWheel(event);
  });
  wheel.addEventListener('pointermove',event=>{
   if(wheelPointer===event.pointerId){event.preventDefault();updateWheel(event);}
  });
  function releaseWheel(event){
   if(wheelPointer!==event.pointerId)return;
   wheelPointer=null;setSteer(0);
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])
   wheel.addEventListener(name,releaseWheel);
 }
 for(const button of buttons){
  const name=button.dataset.control;
  if(!name)continue;
  const local=new Set();held.set(name,local);
  button.addEventListener('pointerdown',event=>{
   if(pointers.has(event.pointerId))return;
   event.preventDefault();secureCapture(button,event);
   local.add(event.pointerId);pointers.set(event.pointerId,name);
   button.classList.add('active');
  });
  const release=event=>{
   if(pointers.get(event.pointerId)!==name)return;
   pointers.delete(event.pointerId);local.delete(event.pointerId);
   if(!local.size)button.classList.remove('active');
  };
  for(const eventName of ['pointerup','pointercancel','lostpointercapture'])
   button.addEventListener(eventName,release);
 }
 function reset(){
  wheelPointer=null;setSteer(0);pointers.clear();
  for(const button of buttons)button.classList.remove('active');
  for(const set of held.values())set.clear();
 }
 return {
  read(){
   const out={steer};
   for(const [name,set] of held)out[name]=set.size>0;
   return out;
  },reset
 };
}
