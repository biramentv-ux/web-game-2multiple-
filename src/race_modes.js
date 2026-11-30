'use strict';

const MODES=Object.freeze({
  circuit:Object.freeze({id:'circuit',name:'CIRCUIT',laps:2,kind:'checkpoints'}),
  sprint:Object.freeze({id:'sprint',name:'SPRINT',laps:1,kind:'checkpoints'}),
  'time-attack':Object.freeze({id:'time-attack',name:'TIME ATTACK',laps:1,kind:'checkpoints',timeLimitMs:180000}),
  drag:Object.freeze({id:'drag',name:'DISTANCE DRAG',kind:'distance',distanceM:500}),
  pursuit:Object.freeze({id:'pursuit',name:'POLICE PURSUIT',laps:2,kind:'pursuit'}),
  explore:Object.freeze({id:'explore',name:'FREE ROAM',kind:'free'})
});
function safeMode(value){return Object.hasOwn(MODES,value)?value:'circuit';}
function modeInfo(value){return MODES[safeMode(value)];}
function checkpointGoal(map,mode){
  const info=modeInfo(mode);
  return info.kind==='checkpoints'||info.kind==='pursuit'
    ?4*(info.laps||map.laps):0;
}
function raceProgress(p,map,mode){
  const info=modeInfo(mode);
  return info.kind==='distance' ? Math.min(1,(p.distanceM||0)/info.distanceM)
    : info.kind==='free' ? 0 : Math.min(1,(p.checkpoint||0)/checkpointGoal(map,mode));
}
function advanceRace(p,map,mode,dt,now,startedAt){
  const info=modeInfo(mode);
  if(p.finishedAt!==null||p.busted)return false;
  if(info.kind==='free')return false;
  if(info.kind==='distance'){
    p.distanceM=(p.distanceM||0)+Math.max(0,p.speed||0)*Math.max(0,dt);
    if(p.distanceM<info.distanceM)return false;
  }else{
    const goal=checkpointGoal(map,mode);
    if(p.checkpoint<goal){
      const {checkpointPosition}=require('./maps');
      const point=checkpointPosition(map,p.checkpoint);
      if(Math.hypot(p.x-point.x,p.z-point.z)<Math.max(22,map.width*.74))p.checkpoint++;
    }
    if(p.checkpoint<goal)return false;
  }
  p.finishedAt=now;
  p.raceTimeMs=Math.max(0,now-(startedAt||now));
  return true;
}
function resultOrder(players,mode){
  return [...players].sort((a,b)=>{
    const completed=a.finishedAt!==null&&!a.busted, doneB=b.finishedAt!==null&&!b.busted;
    if(completed!==doneB)return completed?-1:1;
    if(completed && doneB)return (a.raceTimeMs||0)-(b.raceTimeMs||0);
    return (b.distanceM||b.checkpoint||0)-(a.distanceM||a.checkpoint||0);
  });
}
module.exports={MODES,safeMode,modeInfo,checkpointGoal,raceProgress,advanceRace,resultOrder};
