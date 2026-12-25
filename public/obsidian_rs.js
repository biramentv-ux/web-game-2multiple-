/* Dyrak Obsidian RS: original rally-inspired visual model, no external assets.
 * Forward +Z; X-axis wheel rotation; no simulation or career properties.
 */
import * as THREE from '/vendor/three.module.js';

export function obsidianDetail({quality='auto',mobile=false}={}){
 const lod=mobile||!['high','ultra'].includes(quality)?'low':quality;
 return Object.freeze({lod,segments:lod==='ultra'?36:lod==='high'?24:16,
  spokes:lod==='ultra'?8:lod==='high'?6:4,details:lod!=='low',
  maxTriangles:lod==='ultra'?5000:lod==='high'?3500:2200});
}
// Six bevelled section vertices, closed end caps; flat panel normals.
function coachwork(stations){
 const vertices=[],faces=[];
 for(const [z,w,base,shoulder,roof,deck] of stations)
  vertices.push(-w,base,z,w,base,z,w,shoulder,z,deck,roof,z,-deck,roof,z,-w,shoulder,z);
 for(let i=0;i<stations.length-1;i++)for(let n=0;n<6;n++){
  const a=i*6+n,b=i*6+(n+1)%6;faces.push(a,b,b+6,a,b+6,a+6);
 }
 for(let n=1;n<5;n++)faces.push(0,n+1,n);
 const end=(stations.length-1)*6;
 for(let n=1;n<5;n++)faces.push(end,end+n,end+n+1);
 const indexed=new THREE.BufferGeometry();
 indexed.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));indexed.setIndex(faces);
 const flat=indexed.toNonIndexed();indexed.dispose();flat.computeVertexNormals();return flat;
}

export function createObsidianRS(options={}){
 const p=obsidianDetail(options),root=new THREE.Group();
 root.name='DYRAK Obsidian RS / original cosmetic';
 root.userData.dyrakObsidian=true;root.userData.dyrakLod=p.lod;
 const mat=(color,metalness,roughness,extra={})=>new THREE.MeshStandardMaterial({color,metalness,roughness,...extra});
 const paint=mat(0x526266,.65,.31),armor=mat(0x1d2528,.24,.55),glass=mat(0x15313b,.45,.22);
 const silver=mat(0xd0d5c7,.77,.32),tire=mat(0x202021,.02,.94),accent=mat(0xf4ba49,.45,.34);
 const lamp=mat(0xdaf0ff,.15,.25,{emissive:0x9bd5ed,emissiveIntensity:.75});
 const rear=mat(0xd92b46,.15,.3,{emissive:0xa9162b,emissiveIntensity:.65});
 const mesh=(parent,geometry,material,name,x=0,y=0,z=0)=>{
  const o=new THREE.Mesh(geometry,material);o.name=name;o.position.set(x,y,z);o.castShadow=false;parent.add(o);return o;
 };
 const box=(parent,w,h,d,m,name,x,y,z)=>mesh(parent,new THREE.BoxGeometry(w,h,d),m,name,x,y,z);
 mesh(root,coachwork([
  [-2.10,.88,.36,.91,.98,.80],[-1.61,.96,.32,1.00,1.04,.87],
  [-.60,.98,.32,1.02,1.06,.88],[.62,.98,.32,1.02,1.05,.87],
  [1.50,.97,.33,.92,.97,.85],[2.12,.87,.39,.78,.85,.77]
 ]),paint,'Angular rally body');
 mesh(root,coachwork([
  [-1.76,.81,.97,1.09,1.26,.75],[-1.30,.80,1.03,1.48,1.71,.70],
  [-.54,.80,1.04,1.57,1.72,.70],[.35,.76,1.03,1.51,1.68,.64],
  [1.02,.68,.96,1.12,1.20,.62]
 ]),glass,'Upright rally cabin');
 box(root,1.36,.055,1.52,paint,'Flat contrast roof',0,1.725,-.47);
 box(root,1.32,.08,.28,armor,'Roof air scoop',0,1.78,-.20);
 box(root,1.82,.22,.21,armor,'Rally front bumper',0,.52,2.14);
 box(root,1.82,.19,.20,armor,'Rally rear bumper',0,.50,-2.14);
 box(root,1.12,.20,.085,armor,'Rectangular grille',0,.81,2.14);
 box(root,1.42,.07,.29,accent,'Rear roof spoiler',0,1.61,-1.69);
 for(const side of [-1,1]){
  box(root,.20,.19,.71,armor,'Squared front flare',side*.98,.76,1.40);
  box(root,.20,.19,.71,armor,'Squared rear flare',side*.98,.76,-1.36);
  box(root,.46,.17,.08,lamp,'Rectangular headlamp',side*.58,.78,2.16);
  box(root,.28,.22,.08,rear,'Vertical tail lamp',side*.67,.85,-2.13);
  box(root,.11,.08,1.24,accent,'Rally rocker stripe',side*.99,.69,-.02);
  box(root,.09,.18,1.48,armor,'Rally side rail',side*.98,.44,-.06);
  box(root,.28,.25,.055,armor,'Rear mud flap',side*.98,.29,-1.91);
  if(p.details){
   box(root,.21,.10,.20,armor,'Side mirror',side*.91,1.29,.82);
   box(root,.07,.37,.075,paint,'Cabin B pillar',side*.79,1.36,-.46);
   box(root,.16,.09,.22,silver,'Recovery accent',side*.56,.44,2.26);
   box(root,.20,.10,.09,silver,'Exhaust outlet',side*.56,.40,-2.25);
  }
  for(const axle of ['Front','Rear']){
   const wheel=new THREE.Group();wheel.name='Wheel'+(side<0?'Left':'Right')+axle;
   wheel.position.set(side*.99,.48,axle==='Front'?1.39:-1.37);root.add(wheel);
   mesh(wheel,new THREE.CylinderGeometry(.445,.445,.28,p.segments),tire,'Rally tire').rotation.z=Math.PI/2;
   mesh(wheel,new THREE.CylinderGeometry(.265,.265,.025,p.segments),silver,'Rally rim',side*.147).rotation.z=Math.PI/2;
   mesh(wheel,new THREE.CylinderGeometry(.095,.095,.035,p.segments),accent,'Axle cap',side*.167).rotation.z=Math.PI/2;
   for(let i=0;i<p.spokes;i++){
    const a=2*Math.PI*i/p.spokes;
    box(wheel,.024,.18,.05,armor,'Rally spoke',side*.168,Math.cos(a)*.14,Math.sin(a)*.14).rotation.x=a;
   }
  }
 }
 if(p.lod==='ultra')for(let i=-2;i<=2;i++)
  box(root,.12,.028,.16,silver,'Roof scoop rib',i*.20,1.83,-.20);
 return root;
}
