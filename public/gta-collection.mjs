import {editions,field,start,advance} from './gta-arcade-engine.mjs';
const $=id=>document.getElementById(id);
const create=(tag,cls,label)=>{
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(label)el.textContent=label;
  return el;
};

for(const edition of editions){
  const card=create('article','card');
  const cover=create('div','cover',edition.mode);
  cover.style.setProperty('--art',edition.color);
  const body=create('div','body');
  body.append(create('h3','',edition.title),create('p','',edition.tag+' / '+edition.mission));
  const actions=create('div','actions');
  const link=create('a','play','Играй демото');
  link.href='#'+edition.id;
  link.setAttribute('aria-label','Играй демото: '+edition.title);
  actions.append(link);
  if(edition.official){
    const official=create('a','rockstar','Официално издание ↗');
    official.href=edition.official;
    official.target='_blank';
    official.rel='noopener noreferrer';
    actions.append(official);
  }
  body.append(actions);
  card.append(cover,body);
  $(edition.extra?'extras':'base').append(card);
}

const ctx=$('scene').getContext('2d');
const keys=new Set(), pointers=new Map();
const keymap=new Map(Object.entries({
  ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down',
  KeyA:'left',KeyD:'right',KeyW:'up',KeyS:'down'
}));
let edition, state, previous, frame=0, renderedStatus='', best=null;

function getBest(){
  try{
    const value=localStorage.getItem('dyrak-arcade-best:'+edition.id);
    return value===null?null:Number(value);
  }catch{return null;}
}

function clearInput(){keys.clear();pointers.clear();previous=undefined;}
function stop(){
  cancelAnimationFrame(frame);
  frame=0;state=undefined;clearInput();
}
function reset(){
  stop();
  state=start(edition);
  best=getBest();
  renderedStatus='';
  frame=requestAnimationFrame(loop);
}
function route(){
  const requested=editions.find(item=>'#'+item.id===location.hash);
  $('catalog').hidden=Boolean(requested);
  $('player').hidden=!requested;
  if(!requested){stop();document.title='GTA Collection | Dyrak Games';return;}
  edition=requested;
  document.title=edition.mission+' | GTA Collection';
  $('mission-title').textContent=edition.mission;
  $('edition').textContent='ФЕН ДЕМО / '+edition.title;
  $('objective').textContent='Събери '+edition.goals+' маркера по ред за '+edition.seconds+' секунди. Заобикаляй преградите.';
  $('mission-title').focus();
  if(ctx)reset();else $('message').textContent='Този браузър не поддържа игралното поле.';
}
function draw(){
  const {width:w,height:h}=field;
  ctx.fillStyle='#18202a';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle=edition.color;ctx.globalAlpha=.21;ctx.lineWidth=2;
  for(let x=35;x<w;x+=65){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
  for(let y=44;y<h;y+=74){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
  ctx.globalAlpha=1;
  for(const b of state.blocks){
    ctx.fillStyle='#f0bd6c';ctx.fillRect(b.x,b.y,b.w,b.h);
    ctx.strokeStyle='#553d25';ctx.lineWidth=3;
    for(let i=5;i<b.w;i+=8){
      ctx.beginPath();ctx.moveTo(b.x+i,b.y+2);ctx.lineTo(b.x+i-3,b.y+b.h-2);ctx.stroke();
    }
  }
  const t=state.targets[state.index];
  if(t){
    ctx.beginPath();ctx.arc(t.x,t.y,17,0,Math.PI*2);
    ctx.fillStyle='#8ff0dc';ctx.fill();
    ctx.fillStyle='#082720';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold 14px system-ui';ctx.fillText(String(state.index+1),t.x,t.y);
  }
  ctx.save();ctx.translate(state.x,state.y);ctx.rotate(state.heading);
  ctx.fillStyle=state.lastHit?'#faa37e':'#f3f4fd';ctx.fillRect(-13,-7,26,14);
  ctx.fillStyle='#283957';ctx.fillRect(-3,-5,9,10);
  ctx.fillStyle='#85ecdf';ctx.fillRect(10,-5,3,3);ctx.fillRect(10,2,3,3);
  ctx.restore();
}
function loop(t){
  if(!state)return;
  if(document.hidden){previous=undefined;frame=requestAnimationFrame(loop);return;}
  const active=new Set([...keys,...pointers.values()]);
  advance(state,{left:active.has('left'),right:active.has('right'),up:active.has('up'),down:active.has('down')},
    previous===undefined?0:(t-previous)/1000);
  previous=t;
  draw();
  const elapsed=edition.seconds-state.time;
  if(state.status!==renderedStatus){
    if(state.status==='won'&&(best===null||elapsed<best)){
      best=elapsed;
      try{localStorage.setItem('dyrak-arcade-best:'+edition.id,String(best));}catch{}
    }
    $('message').textContent={
      ready:'Таймерът започва, когато потеглиш.',running:'Следвай номерирания маркер.',
      lost:'Времето изтече. Натисни „Отначало“ за нов опит.',
      won:'Успя! Време: '+elapsed.toFixed(1)+' сек.'
    }[state.status];
    renderedStatus=state.status;
  }
  $('score').textContent='Цели '+state.index+' / '+edition.goals;
  $('time').textContent=Math.ceil(state.time)+' сек.';
  $('best').textContent=best===null?'Без рекорд':'Рекорд '+best.toFixed(1)+' сек.';
  if(state.status==='ready'||state.status==='running')frame=requestAnimationFrame(loop);
}

window.addEventListener('keydown',e=>{
  if(!state||!keymap.has(e.code)||e.altKey||e.ctrlKey||e.metaKey)return;
  e.preventDefault();keys.add(keymap.get(e.code));
});
window.addEventListener('keyup',e=>keys.delete(keymap.get(e.code)));
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',clearInput);
for(const button of document.querySelectorAll('[data-drive]')){
  button.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();button.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,button.dataset.drive);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    button.addEventListener(type,e=>pointers.delete(e.pointerId));
  }
}
$('restart').addEventListener('click',()=>{if(ctx&&edition)reset();});
$('back').addEventListener('click',e=>{
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  e.preventDefault();history.replaceState(null,'',location.pathname+location.search);route();
  $('catalog').querySelector('.play')?.focus();
});
window.addEventListener('hashchange',route);
route();
