'use strict';
/**
 * Server-owned police AI pursuit state machine; no client-authority.
 * Heat 0..5, chase/search/escaped/busted, limited roadblock dispatch.
 */
const {nearestRoadPoint}=require('./maps');
function clamp(v,lo,hi){return Math.max(lo,Math.min(hi,v));}
function ensurePursuit(p){
  if(!Number.isFinite(p.heat))p.heat=0;
  if(!Number.isFinite(p.bustProgress))p.bustProgress=0;
  if(!Number.isFinite(p.escapeProgress))p.escapeProgress=0;
  if(!Number.isFinite(p.pursuitScore))p.pursuitScore=0;
  if(typeof p.pursuitState!=='string')p.pursuitState='clear';
  if(typeof p.escaped!=='boolean')p.escaped=false;
  if(!Number.isFinite(p.dispatchCooldown))p.dispatchCooldown=0;
}
function maybeRoadblock(p,npcs,map){
  if(p.heat<1.2||p.dispatchCooldown>0||npcs.some(n=>n.kind==='roadblock'))return;
  const directionX=Math.sin(p.yaw||0),directionZ=Math.cos(p.yaw||0);
  const future=nearestRoadPoint(map,p.x+directionX*50,p.z+directionZ*50);
  // Place the roadblock where the player will encounter it if they keep going.
  const id='roadblock-'+p.id;
  npcs.push({id,kind:'roadblock',x:future.x,z:future.z,
    yaw:(p.yaw||0)+Math.PI/2,speed:0,color:0xf19d34,life:14});
  p.dispatchCooldown=24;
}
function updatePursuit(npcs,dt,map,players){
  dt=clamp(dt,0,.07);
  for(let i=npcs.length-1;i>=0;i--){
    const npc=npcs[i];
    if(npc.kind==='roadblock'){
      npc.life=(npc.life||0)-dt;
      if(npc.life<=0)npcs.splice(i,1);
    }
  }
  const police=npcs.filter(n=>n.kind==='police');
  for(const p of players){
    ensurePursuit(p);
    p.dispatchCooldown=Math.max(0,p.dispatchCooldown-dt);
    if(p.busted){p.pursuitState='busted';continue;}
    const nearest=police.reduce((best,n)=>Math.min(best,Math.hypot(n.x-p.x,n.z-p.z)),Infinity);
    const visible=nearest<145;
    const fast=Math.abs(p.speed||0)>12;
    if(visible&&fast){
      p.pursuitState='chase';p.escaped=false;p.escapeProgress=0;
      p.heat=clamp(p.heat+.09*dt,0,5);
      p.pursuitScore+=Math.abs(p.speed||0)*dt*.045;
    }else if(p.heat>0||p.pursuitState==='search'){
      if(!visible||nearest>75){
        p.pursuitState='search';
        p.escapeProgress=clamp(p.escapeProgress+dt,0,10);
      }else{
        p.pursuitState='chase';
        p.escapeProgress=Math.max(0,p.escapeProgress-dt*2);
      }
      p.heat=clamp(p.heat-.025*dt,0,5);
      if(p.escapeProgress>=9){
        p.pursuitState='escaped';p.escaped=true;p.pursuitScore+=45;
        p.escapeProgress=0;p.heat=0;
      }
    }else if(!p.escaped){
      p.pursuitState='clear';p.escapeProgress=0;
    }
    if(nearest<8&&Math.abs(p.speed||0)<4){
      p.bustProgress=clamp(p.bustProgress+23*dt,0,100);
      if(p.bustProgress>=100){
        p.busted=true;p.vx=0;p.vz=0;p.speed=0;p.pursuitState='busted';
      }
    }else{
      p.bustProgress=clamp(p.bustProgress-18*dt,0,100);
    }
    maybeRoadblock(p,npcs,map);
  }
}
module.exports={ensurePursuit,updatePursuit};
