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
let contactShadowTexture=null;
function contactShadow(){
 if(!contactShadowTexture){
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d');
  if(ctx){
   const grad=ctx.createRadialGradient(64,64,5,64,64,63);
   grad.addColorStop(0,'rgba(0,0,0,.62)');
   grad.addColorStop(.52,'rgba(0,0,0,.36)');
   grad.addColorStop(1,'rgba(0,0,0,0)');
   ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
   contactShadowTexture=new THREE.CanvasTexture(c);
   contactShadowTexture.userData.sharedSofiaTexture=true;
  }
 }
 if(!contactShadowTexture)return null;
 const mesh=new THREE.Mesh(
  new THREE.PlaneGeometry(3.7,6.1),
  new THREE.MeshBasicMaterial({map:contactShadowTexture,transparent:true,
   opacity:.66,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
 mesh.rotation.x=-Math.PI/2;mesh.position.y=.12;
 mesh.renderOrder=1;mesh.name='Soft vehicle contact shadow';
 return mesh;
}
function shapedCabin(group,material){
 // Original compact coupe cabin with sloped front and rear glazing, not a box.
 const frontBase=[[ -1.12,1.08,.78],[1.12,1.08,.78]];
 const frontRoof=[[-.99,1.72,.20],[.99,1.72,.20]];
 const rearRoof=[[-.99,1.72,-1.16],[.99,1.72,-1.16]];
 const rearBase=[[-1.13,1.08,-1.55],[1.13,1.08,-1.55]];
 const faces=[
  [frontBase[0],frontBase[1],frontRoof[1],frontRoof[0]],
  [rearRoof[0],rearRoof[1],rearBase[1],rearBase[0]],
  [frontBase[0],frontRoof[0],rearRoof[0],rearBase[0]],
  [rearBase[1],rearRoof[1],frontRoof[1],frontBase[1]],
  [frontRoof[0],frontRoof[1],rearRoof[1],rearRoof[0]]
 ];
 const pos=[];
 for(const [a,b,c,d] of faces)pos.push(...a,...b,...c,...a,...c,...d);
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 geo.computeVertexNormals();
 const mesh=new THREE.Mesh(geo,material);
 mesh.name='Sloped glass canopy';
 group.add(mesh);
}
function sculptedHood(group,material){
 const p=[
  [-1.12,1.07,.72],[1.12,1.07,.72],
  [-1.20,.95,2.4],[1.20,.95,2.4],
  [-1.18,.86,2.42],[1.18,.86,2.42]
 ];
 const v=[...p[0],...p[2],...p[1],...p[1],...p[2],...p[3],
  ...p[2],...p[4],...p[5],...p[2],...p[5],...p[3]];
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
 geo.computeVertexNormals();
 const mesh=new THREE.Mesh(geo,material);
 mesh.name='Aerodynamic hood';group.add(mesh);
}
function originalCarInterior(group){
 // Small first-party low-poly cockpit; no brand logos or manufacturer assets.
 // Shared cabin details on all player cars, never a physics collision primitive.
 const leather=new THREE.MeshStandardMaterial({color:0x25282b,roughness:.88});
 const fabric=new THREE.MeshStandardMaterial({color:0x474950,roughness:.93});
 const dash=new THREE.MeshStandardMaterial({color:0x101821,roughness:.72,metalness:.12});
 const metal=new THREE.MeshStandardMaterial({color:0x868f96,roughness:.33,metalness:.86});
 for(const x of [-.57,.57]){
  cube(group,[.72,.24,.68],fabric,x,1.12,-.76);
  cube(group,[.70,.57,.17],leather,x,1.47,-1.03);
  cube(group,[.46,.21,.16],leather,x,1.85,-1.06);
 }
 cube(group,[2.13,.14,.56],dash,0,1.18,.54);
 cube(group,[.46,.20,.25],metal,0,1.15,.22);
 const steering=new THREE.Mesh(new THREE.TorusGeometry(.24,.038,6,16),leather);
 steering.rotation.x=-.25;
 steering.position.set(-.58,1.37,.35);
 steering.name='Original cockpit steering wheel';
 group.add(steering);
 const instrument=new THREE.Mesh(new THREE.PlaneGeometry(.58,.23),
  new THREE.MeshBasicMaterial({color:0x274152,side:THREE.DoubleSide}));
 instrument.position.set(-.58,1.26,.83);
 instrument.rotation.x=-.3;
 instrument.name='Cockpit dash instruments';
 group.add(instrument);
 const mirror=new THREE.Mesh(new THREE.BoxGeometry(.37,.11,.07),dash);
 mirror.position.set(0,1.64,.27);group.add(mirror);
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
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x1c3442, metalness: .34, roughness: .12, clearcoat:.55,transparent: true, opacity: .88, side:THREE.DoubleSide });
  const grille = new THREE.MeshStandardMaterial({ color: 0x050909, metalness: .4, roughness: .45 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x121315, roughness: .98 });
  const rims = new THREE.MeshStandardMaterial({ color: 0xabbac7, metalness: .95, roughness: .33 });
  const headlights = new THREE.MeshBasicMaterial({ color: 0xdcf6ff });
  const brakelights = new THREE.MeshStandardMaterial({
    color:0xca3145,emissive:0xff1533,emissiveIntensity:.42,roughness:.27
  });
  const lamps = new THREE.MeshBasicMaterial({ color: 0xffbf8a });
  const underglow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .32 });
  const lights = [];

  // Sports coupe silhouette, independent of licensed vehicle manufacturers.
  cube(group, [2.42,.35,4.72], shadow,0,.46,0);
  cube(group, [2.55,.57,4.92], paint,0,.74,0);
  sculptedHood(group,paint);
  shapedCabin(group,glass);
  if(kind==='player')originalCarInterior(group);
  cube(group,[2.02,.17,1.62],paint,0,1.78,-.4);
  cube(group,[2.5,.23,.52],grille,0,.55,2.48);
  cube(group,[1.45,.18,.08],grille,0,.92,2.5);
  cube(group,[2.47,.12,.3],shadow,0,.43,-2.45);
  cube(group,[2.63,.1,.35],paint,0,1.02,-2.3);
  cube(group,[2.78,.07,.55],shadow,0,1.42,-2.39);
  cube(group,[.7,.22,.54],grille,-.58,.58,-2.52);
  cube(group,[.7,.22,.54],grille,.58,.58,-2.52);
  cube(group,[2.52,.11,3.75],underglow,0,.1,0);
  const shadowPlane=contactShadow();
  if(shadowPlane)group.add(shadowPlane);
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
  const wheelGeometry = new THREE.CylinderGeometry(.48,.48,.37,24);
  const rimGeometry = new THREE.CylinderGeometry(.28,.28,.385,20);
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
  group.userData = { wheels, kind, lights, brakeParts: [],
    brakeLightMaterial:brakelights,previousSpeed:null };
  return group;
}
/**
 * Lightweight, original distant NPC/rival silhouette.
 * Low-tessellation wheels, no clearcoat, interior, plane shadow or headlamp
 * emitters. Wheel pivots deliberately retain the same telemetry contract.
 * Only presentation changes: race vehicle dimensions are server-owned.
 */
function buildLiteCar(color,kind='traffic'){
  if(kind==='roadblock')return buildDetailedCar(color,kind);
  const group=new THREE.Group();
  const paint=new THREE.MeshStandardMaterial({color,metalness:.18,roughness:.7});
  const dark=new THREE.MeshStandardMaterial({color:0x111823,roughness:.9});
  const glass=new THREE.MeshStandardMaterial({color:0x314b5d,roughness:.44});
  const tireMat=new THREE.MeshStandardMaterial({color:0x161719,roughness:.99});
  const rimMat=new THREE.MeshStandardMaterial({color:0xa0adbd,metalness:.5,roughness:.62});
  const brakeMat=new THREE.MeshStandardMaterial({color:0xcc3444,emissive:0xd0172c,
    emissiveIntensity:.42,roughness:.55});
  cube(group,[2.45,.65,4.84],paint,0,.76,0);
  cube(group,[1.95,.58,2.52],glass,0,1.35,-.18);
  cube(group,[2.49,.12,.43],dark,0,.52,2.38);
  cube(group,[2.43,.1,.36],dark,0,.54,-2.36);
  for(const side of [-1,1]){
    cube(group,[.48,.13,.09],new THREE.MeshBasicMaterial({color:0xe9f3e8}),
      side*.87,.93,2.43);
    cube(group,[.56,.12,.09],brakeMat,side*.88,.94,-2.44);
  }
  const wheels=[];
  const tireGeom=new THREE.CylinderGeometry(.48,.48,.32,8,1);
  const rimGeom=new THREE.CylinderGeometry(.24,.24,.335,6,1);
  for(const side of [-1,1])for(const z of [-1.67,1.67]){
    const pivot=new THREE.Group();pivot.position.set(side*1.27,.47,z);group.add(pivot);
    const tire=new THREE.Mesh(tireGeom,tireMat);
    tire.rotation.z=Math.PI/2;pivot.add(tire);
    const rim=new THREE.Mesh(rimGeom,rimMat);
    rim.rotation.z=Math.PI/2;pivot.add(rim);
    wheels.push({pivot,tire,rim,front:z>0,id:(z>0?'F':'R')+(side<0?'L':'R')});
  }
  const lights=[];
  if(kind==='police'){
    const a=cube(group,[.55,.14,.3],new THREE.MeshBasicMaterial({color:0xff2a4d}),-.4,1.78,-.2);
    const b=cube(group,[.55,.14,.3],new THREE.MeshBasicMaterial({color:0x2e6dff}),.4,1.78,-.2);
    lights.push(a,b);
  }
  group.userData={wheels,kind,lights,brakeParts:[],brakeLightMaterial:brakeMat,
    previousSpeed:null,lod:'lite'};
  return group;
}

function animateCarModel(group, telemetry, dt, seconds) {
  if (!group?.userData?.wheels) return;
  const speed=telemetry.speed||0;
  const prev=group.userData.previousSpeed;
  const decel=Number.isFinite(prev)&&dt>0? (Math.abs(prev)-Math.abs(speed))/dt:0;
  group.userData.previousSpeed=speed;
  if(group.userData.brakeLightMaterial)
    group.userData.brakeLightMaterial.emissiveIntensity=decel>2.8&&Math.abs(speed)>.5?2.2:.42;
  const spin=speed*dt/.48;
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
  const worldY=Number.isFinite(telemetry.y)?telemetry.y:
    ((telemetry.rideHeight??.69)-.69)*.45;
  group.position.y=THREE.MathUtils.lerp(group.position.y,worldY,smoothing);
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
export { buildDetailedCar, buildLiteCar, animateCarModel };
