import * as THREE from '/vendor/three.module.js';

/**
 * Procedural, original Dyrak Racing models and mobile-friendly effects.
 * No external copyrighted car meshes, NFS textures, or EA engine code.
 */
function part(parent, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function cube(parent, size, material, x, y, z) {
  return part(parent, new THREE.BoxGeometry(...size), material, x, y, z);
}
function buildDetailedCar(color, kind = 'player') {
  const group = new THREE.Group();
  if(kind==='roadblock') {
    const warning=new THREE.MeshStandardMaterial({color:0xe8b24c,roughness:.62});
    const dark=new THREE.MeshStandardMaterial({color:0x181e29,roughness:.9});
    for(let i=-1;i<=1;i++) {
      const base=new THREE.Mesh(new THREE.BoxGeometry(1.85,.7,.48),i===0?warning:dark);
      base.position.set(i*1.8,.38,0);
      group.add(base);
      const stripe=new THREE.Mesh(new THREE.BoxGeometry(1.8,.12,.51),warning);
      stripe.position.set(i*1.8,.68,0);
      group.add(stripe);
    }
    group.userData={wheels:[],kind,lights:[]};
    return group;
  }
  const paint = new THREE.MeshPhysicalMaterial({
    color, metalness: .65, roughness: .24, clearcoat: .8, clearcoatRoughness: .17
  });
  const shadow = new THREE.MeshStandardMaterial({ color: 0x080e18, metalness: .45, roughness: .64 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x152a3a, metalness: .38, roughness: .1, transparent: true, opacity: .84 });
  const grille = new THREE.MeshStandardMaterial({ color: 0x050909, metalness: .4, roughness: .45 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x121315, roughness: .98 });
  const rims = new THREE.MeshStandardMaterial({ color: 0xabbac7, metalness: .95, roughness: .33 });
  const headlights = new THREE.MeshBasicMaterial({ color: 0xdcf6ff });
  const brakelights = new THREE.MeshBasicMaterial({ color: 0xff264e });
  const lamps = new THREE.MeshBasicMaterial({ color: 0xffbf8a });
  const underglow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .32 });
  const lights = [];

  // Sports coupe silhouette, independent of licensed vehicle manufacturers.
  cube(group, [2.42,.35,4.72], shadow,0,.46,0);
  cube(group, [2.55,.57,4.92], paint,0,.74,0);
  cube(group, [2.4,.12,1.45],paint,0,1.07,1.5);
  cube(group, [2.2,.73,2.1],glass,0,1.39,-.3);
  cube(group,[2.02,.17,1.62],paint,0,1.78,-.4);
  cube(group,[2.5,.23,.52],grille,0,.55,2.48);
  cube(group,[1.45,.18,.08],grille,0,.92,2.5);
  cube(group,[2.47,.12,.3],shadow,0,.43,-2.45);
  cube(group,[2.63,.1,.35],paint,0,1.02,-2.3);
  cube(group,[2.78,.07,.55],shadow,0,1.42,-2.39);
  cube(group,[.7,.22,.54],grille,-.58,.58,-2.52);
  cube(group,[.7,.22,.54],grille,.58,.58,-2.52);
  cube(group,[2.52,.11,3.75],underglow,0,.1,0);
  // Panels and headlight lenses:
  for (const side of [-1,1]) {
    cube(group,[.68,.23,.16],headlights,side*.86,.92,2.5);
    cube(group,[.73,.18,.12],brakelights,side*.86,.94,-2.52);
    cube(group,[.37,.18,.34],glass,side*1.18,1.43,.4);
    cube(group,[.36,.08,3.14],shadow,side*1.22,.43,0);
    cube(group,[.15,.09,.48],lamps,side*1.25,.77,2.1);
    cube(group,[.18,.12,.38],shadow,side*.82,1.06,-2.4);
  }
  const wheels = [];
  const wheelGeometry = new THREE.CylinderGeometry(.48,.48,.37,16);
  const rimGeometry = new THREE.CylinderGeometry(.28,.28,.385,12);
  for (const side of [-1,1]) for (const z of [-1.67,1.67]) {
    const pivot = new THREE.Group();
    pivot.position.set(side*1.32,.47,z);
    group.add(pivot);
    const tire = new THREE.Mesh(wheelGeometry, rubber);
    tire.rotation.z=Math.PI/2;
    pivot.add(tire);
    const rim = new THREE.Mesh(rimGeometry,rims);
    rim.rotation.z=Math.PI/2;
    pivot.add(rim);
    wheels.push({ pivot, tire, rim, front: z>0, id: (z>0 ? 'F' : 'R') + (side<0 ? 'L' : 'R'), turn: 0 });
  }
  if(kind==='police'){
    const lightbar=new THREE.Group();
    lightbar.position.set(0,1.95,-.25);
    group.add(lightbar);
    const red=cube(lightbar,[.88,.18,.44],new THREE.MeshBasicMaterial({color:0xff2656}),-.5,0,0);
    const blue=cube(lightbar,[.88,.18,.44],new THREE.MeshBasicMaterial({color:0x277dff}),.5,0,0);
    lights.push(red,blue);
    cube(group,[2.25,.05,.2],shadow,0,.99,.9);
  }
  group.userData = { wheels, kind, lights, brakeParts: [] };
  return group;
}
function animateCarModel(group, telemetry, dt, seconds) {
  if (!group?.userData?.wheels) return;
  const spin=(telemetry.speed||0)*dt/.48;
  const steer=telemetry.wheelAngle||0;
  const smoothing=Math.min(1,dt*12);
  const wheelStates=telemetry.wheels||{};
  for(const w of group.userData.wheels){
    w.tire.rotation.x -= spin;
    w.rim.rotation.x -= spin;
    if(w.front) w.pivot.rotation.y = -steer;
    const wheel=wheelStates[w.id];
    if(wheel){
      const desiredY=.47+(.13-wheel.compression)*.62;
      w.pivot.position.y=THREE.MathUtils.lerp(w.pivot.position.y,desiredY,smoothing);
    }
  }
  const lean=THREE.MathUtils.clamp((telemetry.roll||0)+(telemetry.slip||0)/900,-.15,.15);
  const pitch=THREE.MathUtils.clamp(telemetry.pitch||0,-.12,.12);
  group.rotation.z=THREE.MathUtils.lerp(group.rotation.z,lean,Math.min(1,dt*7));
  group.rotation.x=THREE.MathUtils.lerp(group.rotation.x,pitch,Math.min(1,dt*7));
  group.position.y=THREE.MathUtils.lerp(group.position.y,(telemetry.roadY||0)+((telemetry.rideHeight??.69)-.69)*.45,smoothing);
  if(group.userData.kind==='police'){
    const on=Math.floor(seconds*5)%2===0;
    group.userData.lights[0].visible=on;
    group.userData.lights[1].visible=!on;
  }
}
export function makeRoadMaterial(map) {
  const canvas=document.createElement('canvas');
  canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d');
  const base=new THREE.Color(map.road);
  const r=Math.round(base.r*255),g=Math.round(base.g*255),b=Math.round(base.b*255);
  ctx.fillStyle=`rgb(${r},${g},${b})`;
  ctx.fillRect(0,0,128,128);
  let seed=654317;
  function random(){seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;}
  for(let i=0;i<2100;i++){
    const v=(random()-.5)*54;
    ctx.fillStyle=`rgba(${Math.max(0,Math.round(r+v))},${Math.max(0,Math.round(g+v))},${Math.max(0,Math.round(b+v))},${.18+random()*.4})`;
    const x=random()*128,y=random()*128;
    ctx.fillRect(x,y,1+random()*1.6,1+random()*1.5);
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=THREE.RepeatWrapping;
  texture.wrapT=THREE.RepeatWrapping;
  texture.repeat.set(40,1);
  texture.colorSpace=THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({
    color:0xffffff,map:texture,metalness:.06,roughness:.97,side:THREE.DoubleSide
  });
}
export function drawRadar(canvas, map, players, npcs, myId, cityGraph = null) {
  if(!canvas)return;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle='rgba(2,15,26,.93)';ctx.fillRect(0,0,w,h);
  const scale=Math.min((w-30)/(map.rx*2.8),(h-30)/(map.rz*2.8));
  function xy(p){return [w/2+p.x*scale,h/2-p.z*scale];}
  if(map.osm && cityGraph?.nodes && cityGraph?.edges){
    ctx.lineWidth=1.6;
    ctx.strokeStyle='rgba(100,166,200,.57)';
    ctx.beginPath();
    for(const edge of cityGraph.edges){
      const a=cityGraph.nodes[edge.a],b=cityGraph.nodes[edge.b];
      if(!a||!b)continue;
      const [ax,ay]=xy(a),[bx,by]=xy(b);
      ctx.moveTo(ax,ay);ctx.lineTo(bx,by);
    }
    ctx.stroke();
    if(cityGraph.route?.points){
      ctx.lineWidth=2.3;ctx.strokeStyle='#ffcb6a';ctx.beginPath();
      cityGraph.route.points.forEach((p,i)=>{
        const [px,py]=xy(p);if(!i)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      });
      ctx.stroke();
    }
  }
  if (map.id === 'metro-core' && cityGraph?.nodes && cityGraph?.edges) {
    ctx.lineWidth = Math.max(2, cityGraph.roadWidth * scale);
    ctx.strokeStyle = 'rgba(100,152,176,.32)';
    ctx.beginPath();
    for (const edge of cityGraph.edges) {
      const a = cityGraph.nodes[edge.a], b = cityGraph.nodes[edge.b];
      if (!a || !b) continue;
      const [ax,ay] = xy(a), [bx,by] = xy(b);
      ctx.moveTo(ax,ay); ctx.lineTo(bx,by);
    }
    ctx.stroke();
  }
  if(!map.osm){
  ctx.lineWidth=Math.max(4,map.width*scale);
  ctx.strokeStyle='rgba(96,113,130,.58)';
  ctx.beginPath();
  for(let i=0;i<=120;i++){
    const a=2*Math.PI*i/120;
    const k=1+map.warp*Math.sin(map.lobes*a+map.phase)+map.warp2*Math.cos(2*a-map.phase);
    const [x,y]=xy({x:map.rx*Math.cos(a)*k,z:map.rz*Math.sin(a)*k});
    if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  }
  ctx.closePath();ctx.stroke();
  ctx.lineWidth=1;ctx.strokeStyle='rgba(176,224,238,.5)';ctx.stroke();
  }
  for(const npc of npcs||[]){
    const [x,y]=xy(npc);
    ctx.fillStyle=npc.kind==='police'?'#ff4d6e':'#95a8b5';
    ctx.fillRect(x-2,y-2,4,4);
  }
  for(const player of players||[]){
    const [x,y]=xy(player);
    const mine=player.id===myId;
    ctx.fillStyle=mine?'#00efff':'#ffe16b';
    ctx.beginPath();ctx.arc(x,y,mine?4.3:2.7,0,2*Math.PI);ctx.fill();
    if(mine){
      ctx.strokeStyle='#00efff';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.lineTo(x+Math.sin(player.yaw)*11,y-Math.cos(player.yaw)*11);ctx.stroke();
    }
  }
}
export { buildDetailedCar, animateCarModel };
