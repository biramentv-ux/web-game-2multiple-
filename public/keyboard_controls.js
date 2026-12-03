/* Dyrak Racing QWERTY / hardware-keyboard controls.
 * event.code is a physical key, independent of OS input language (BG/EN).
 * All bindings remain local to the browser. No telemetry or remote writes. */
export const DEFAULT_BINDINGS=Object.freeze({
 throttle:'KeyW',reverse:'KeyS',left:'KeyA',right:'KeyD',brake:'Space',
 handbrake:'KeyB',nitro:'ShiftLeft',focus:'KeyE',
 camera:'KeyC',help:'KeyH'
});
export const ACTION_LABELS=Object.freeze({
 throttle:'НАПРЕД / ГАЗ',brake:'СПИРАЧКА',reverse:'НАЗАД / ЗАДЕН ХОД',left:'НАЛЯВО',
 right:'НАДЯСНО',handbrake:'РЪЧНА / ДРИФТ',nitro:'НИТРО',
 focus:'FOCUS',camera:'КАМЕРА',help:'ПОМОЩ'
});
export const ARROW_ALIASES=Object.freeze({
 ArrowUp:'throttle',ArrowDown:'reverse',ArrowLeft:'left',ArrowRight:'right'
});
// Explicit WASD reverse layout; new storage key prevents stale remaps overriding it.
const SLOT='dyrak-qwerty-bindings-v2';
const EDITABLE=new Set(['INPUT','SELECT','TEXTAREA']);
export function editableTarget(target){
 return !!(target&&(EDITABLE.has(target.tagName)||
   target.isContentEditable||target.closest?.('[contenteditable="true"]')));
}
export function displayCode(code){
 if(code==='Space')return 'SPACE';
 if(code==='ShiftLeft')return 'SHIFT L';
 if(code==='ShiftRight')return 'SHIFT R';
 if(code.startsWith('Key'))return code.slice(3);
 if(code.startsWith('Digit'))return code.slice(5);
 return ({ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'})[code]||code;
}
export function validCode(code){
 return typeof code==='string' && (
  /^Key[A-Z]$/.test(code)||/^Digit[0-9]$/.test(code)||
  ['Space','ShiftLeft','ShiftRight','ArrowUp','ArrowDown',
   'ArrowLeft','ArrowRight','ControlLeft','ControlRight'].includes(code));
}
export function validateBindings(obj){
 if(!obj||typeof obj!=='object'||Array.isArray(obj))return {...DEFAULT_BINDINGS};
 const out={...DEFAULT_BINDINGS};
 const used=new Set();
 for(const action of Object.keys(DEFAULT_BINDINGS)){
  const desired=obj[action];
  if(validCode(desired)&&!used.has(desired)){
   out[action]=desired;used.add(desired);
  }else if(!used.has(out[action]))used.add(out[action]);
  else return {...DEFAULT_BINDINGS};
 }
 if(new Set(Object.values(out)).size!==Object.keys(out).length)return {...DEFAULT_BINDINGS};
 return out;
}
export function resolveAction(code,bindings=DEFAULT_BINDINGS){
 const action=Object.keys(DEFAULT_BINDINGS).find(k=>bindings[k]===code);
 return action||ARROW_ALIASES[code]||null;
}
export function createKeyboardControls({
 target=globalThis,storage=null,blocked=()=>false,
 onCamera=()=>{},onHelp=()=>{}
}={}){
 let bindings={...DEFAULT_BINDINGS},capture=null;
 const keys=new Set();
 try{
  const saved=storage?.getItem(SLOT);
  if(saved)bindings=validateBindings(JSON.parse(saved));
 }catch{}
 const listeners=new Set();
 function notify(){for(const fn of listeners)fn();}
 function bindingsCopy(){return {...bindings};}
 function setBinding(action,code){
  if(!(action in DEFAULT_BINDINGS)||!validCode(code))return false;
  const previous=bindings[action];
  const occupant=Object.keys(bindings).find(k=>k!==action&&bindings[k]===code);
  if(occupant)bindings[occupant]=previous; // unique physical key, no silent conflicts
  bindings[action]=code;
  keys.clear();
  try{storage?.setItem(SLOT,JSON.stringify(bindings));}catch{}
  notify();
  return true;
 }
 function resetBindings(){
  bindings={...DEFAULT_BINDINGS};keys.clear();capture=null;
  try{storage?.removeItem(SLOT);}catch{}
  notify();
 }
 function clear(){keys.clear();}
 function read(){
  const pressed={};
  for(const name of Object.keys(DEFAULT_BINDINGS)){
   if(['camera','help'].includes(name))continue;
   pressed[name]=false;
  }
  for(const code of keys){
   const action=resolveAction(code,bindings);
   if(action in pressed)pressed[action]=true;
  }
  return pressed;
 }
 function down(e){
  if(capture){
   e.preventDefault();
   const action=capture;capture=null;
   if(e.code==='Escape'){notify();return;}
   if(validCode(e.code))setBinding(action,e.code);
   else notify();
   return;
  }
  if(e.altKey||e.metaKey||(e.ctrlKey&&!['ControlLeft','ControlRight'].includes(e.code)))return;
  if(editableTarget(e.target)||blocked()){
   return;
  }
  const action=resolveAction(e.code,bindings);
  if(!action)return;
  e.preventDefault();
  if(e.repeat||keys.has(e.code))return;
  if(action==='camera'){onCamera();return;}
  if(action==='help'){onHelp();return;}
  keys.add(e.code);
 }
 function up(e){
  if(keys.delete(e.code))e.preventDefault();
 }
 target.addEventListener('keydown',down);
 target.addEventListener('keyup',up);
 target.addEventListener('blur',clear);
 target.document?.addEventListener('visibilitychange',()=>{
  if(target.document.visibilityState==='hidden')clear();
 });
 function captureBinding(action){
  if(!(action in DEFAULT_BINDINGS))return false;
  clear();capture=action;notify();return true;
 }
 return {
  read,clear,captureBinding,resetBindings,setBinding,bindingsCopy,
  get capture(){return capture;},
  listen(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
  dispose(){
   target.removeEventListener('keydown',down);
   target.removeEventListener('keyup',up);
   target.removeEventListener('blur',clear);
   listeners.clear();
  }
 };
}
