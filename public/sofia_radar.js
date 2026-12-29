/* Exact OSM road segment mini-map for real Sofia. Never constructs links. */
export function radarPosition(x,z,center,heading=0,scale=1){
 const dx=x-center.x,dz=z-center.z;
 const s=Math.sin(heading),c=Math.cos(heading);
 return [dx*c-dz*s,-(dx*s+dz*c)].map(v=>v===0?0:v*scale);
}
export function drawSofiaRadar(canvas,cars,myId,roads=[],city='Sofia'){
 if(!canvas)return;
 const ctx=canvas.getContext('2d');
 if(!ctx)return;
 const w=canvas.width,h=canvas.height;
 ctx.clearRect(0,0,w,h);
 ctx.fillStyle='#061521';ctx.fillRect(0,0,w,h);
 const self=cars.find(c=>c.id===myId);
 if(!self||!Number.isFinite(self.x)||!Number.isFinite(self.z)){
  ctx.fillStyle='#6791a6';ctx.font='12px system-ui';ctx.textAlign='center';
  ctx.fillText(city==='Plovdiv'?'ПЛОВДИВ • OSM':'СОФИЯ • OSM',w/2,h/2);return;
 }
 const scale=Math.min(w,h)/320,heading=Number(self.yaw)||0;
 // Every point uses the same heading during this draw. Hoist rotation
 // without quantizing position or caching across frames.
 const s=Math.sin(heading),c=Math.cos(heading);
 const xy=(x,z)=>{
  const dx=x-self.x,dz=z-self.z;
  const u=dx*c-dz*s,v=-(dx*s+dz*c);
  return [w/2+(u===0?0:u*scale),h/2+(v===0?0:v*scale)];
 };
 ctx.save();ctx.beginPath();ctx.rect(5,5,w-10,h-10);ctx.clip();
 ctx.lineCap='round';
 for(const [ax,az,bx,bz,width,flag] of roads){
  if(![ax,az,bx,bz].every(Number.isFinite))continue;
  const [x0,z0]=xy(ax,az),[x1,z1]=xy(bx,bz);
  if(Math.max(x0,x1)<-20||Math.min(x0,x1)>w+20||
    Math.max(z0,z1)<-20||Math.min(z0,z1)>h+20)continue;
  ctx.lineWidth=Math.max(1.2,Math.min(7,(width||6)*scale));
  // Explicit OSM bridge/tunnel flags, not invented deck elevations.
  ctx.strokeStyle=flag===1?'#b9a371':flag===2?'#8a85bc':flag?'#52616a':'#34576b';
  ctx.setLineDash?.(flag===2?[4,4]:[]);
  ctx.beginPath();ctx.moveTo(x0,z0);ctx.lineTo(x1,z1);ctx.stroke();
  ctx.setLineDash?.([]);
 }
 for(const car of cars){
  if(car.id===myId||!Number.isFinite(car.x)||!Number.isFinite(car.z))continue;
  const [x,z]=xy(car.x,car.z);
  ctx.fillStyle=car.kind==='police'?'#ff536f':'#eecb6d';
  ctx.beginPath();ctx.arc(x,z,3.8,0,Math.PI*2);ctx.fill();
 }
 // Heading-up indicator. Always points up regardless of car heading.
 ctx.beginPath();ctx.moveTo(w/2,h/2-9);ctx.lineTo(w/2-6,h/2+6);
 ctx.lineTo(w/2,h/2+3);ctx.lineTo(w/2+6,h/2+6);ctx.closePath();
 ctx.fillStyle='#00e9ff';ctx.fill();
 ctx.strokeStyle='#071421';ctx.lineWidth=1.5;ctx.stroke();
 ctx.restore();
 ctx.strokeStyle='#6799a9aa';ctx.lineWidth=1;
 ctx.strokeRect(4.5,4.5,w-9,h-9);
 ctx.fillStyle='#bad9e6';ctx.font='bold 10px sans-serif';ctx.textAlign='left';
 ctx.fillText(city==='Plovdiv'?'PLOVDIV • REAL OSM':'SOFIA • REAL OSM',9,16);
}
