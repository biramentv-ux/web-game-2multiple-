const trilogy='https://www.rockstargames.com/GTATrilogy';
const episodes='https://www.rockstargames.com/games/episodesfromlibertycity';
const gta4='https://store.rockstargames.com/game/buy-grand-theft-auto-iv';

export const editions=Object.freeze([
  ['gta3','Grand Theft Auto III','Доставка в пристанището','2001',trilogy,'#6a8eac','ДОСТАВКА',41,5,8,2],
  ['vicecity','GTA: Vice City','Неонов спринт','2002',trilogy,'#e56ba9','СПРИНТ',32,5,5,3],
  ['sa','GTA: San Andreas','Пустинен маршрут','2004',trilogy,'#cb8e4f','МАРШРУТ',46,7,9,5],
  ['gtav','Grand Theft Auto IV','Обиколка на мегаполиса','2008',gta4,'#598989','МЕГАПОЛИС',41,6,11,7],
  ['sa-mission-pack','The Truth and You Can Trust Dogs Mission Pack','Бърза доставка','ФЕН КОНЦЕПЦИЯ',null,'#958b59','ДОСТАВКА',33,6,8,11],
  ['sa-survival','Survival of the Fittest Pack','Слалом в пустинята','ФЕН КОНЦЕПЦИЯ',null,'#b3755a','СЛАЛОМ',42,7,12,17],
  ['gtav-lost-damned','The Lost and Damned','Спринт в индустриалната зона','ОФИЦИАЛЕН ЕПИЗОД',episodes,'#919fa8','СПРИНТ',37,7,10,19],
  ['gtav-ballad-gay-tony','The Ballad of Gay Tony','Нощна обиколка','ОФИЦИАЛЕН ЕПИЗОД',episodes,'#9b74d0','НОЩНА СМЯНА',42,8,10,23],
  ['gtav-lost-pack','The Lost Pack','Чекпойнти край канала','ФЕН КОНЦЕПЦИЯ',null,'#718f66','ЧЕКПОЙНТИ',43,8,12,31]
].map(([id,title,mission,tag,official,color,mode,seconds,goals,blocks,seed],i)=>Object.freeze({
  id,title,mission,tag,official,color,mode,seconds,goals,blocks,seed,extra:i>3
})));
export const field=Object.freeze({width:720,height:480});
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const xs=[100,230,360,490,620], ys=[84,160,240,320,398];
const cell=(x,y)=>({x:xs[x],y:ys[y]});

export function start(edition){
  const pool=Array.from({length:25},(_,i)=>i).filter(i=>i!==22);
  let seed=edition.seed;
  for(let i=pool.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const j=seed%(i+1);
    [pool[i],pool[j]]=[pool[j],pool[i]];
  }
  const position=(i)=>cell(i%5,Math.floor(i/5));
  const targets=pool.slice(0,edition.goals).map(position);
  const blocks=pool.slice(edition.goals,edition.goals+edition.blocks).map(i=>{
    const p=position(i);
    return {x:p.x-16,y:p.y-11,w:32,h:22};
  });
  return {x:360,y:398,heading:-Math.PI/2,targets,blocks,index:0,time:edition.seconds,status:'ready',lastHit:0};
}

export function advance(s,input,seconds) {
  if(s.status==='won'||s.status==='lost')return;
  const dx=Number(Boolean(input.right))-Number(Boolean(input.left));
  const dy=Number(Boolean(input.down))-Number(Boolean(input.up));
  if(s.status==='ready'&&!dx&&!dy)return;
  s.status='running';
  const dt=clamp(Number.isFinite(seconds)?seconds:0,0,.05);
  s.time=Math.max(0,s.time-dt);
  s.lastHit=Math.max(0,s.lastHit-dt);
  if(!s.time){s.status='lost';return;}
  if(dx||dy){
    const norm=Math.hypot(dx,dy), step=233*dt;
    const x=clamp(s.x+dx*step/norm,11,field.width-11);
    const y=clamp(s.y+dy*step/norm,11,field.height-11);
    const blocked=(px,py)=>s.blocks.some(b=>px>b.x-9&&px<b.x+b.w+9&&py>b.y-9&&py<b.y+b.h+9);
    s.heading=Math.atan2(dy,dx);
    if(!blocked(x,s.y))s.x=x;else if(dx)s.lastHit=.16;
    if(!blocked(s.x,y))s.y=y;else if(dy)s.lastHit=.16;
  }
  const target=s.targets[s.index];
  if(target&&Math.hypot(s.x-target.x,s.y-target.y)<23){
    s.index++;
    if(s.index===s.targets.length)s.status='won';
  }
}
