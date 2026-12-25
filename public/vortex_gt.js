/* Dyrak Vortex GT: first-party procedural cosmetic car.
 * Local geometry only, no external model, image, network or physics resources.
 * Forward is +Z, wheel pivots spin about X, dimensions fit the visual envelope.
 */
import * as THREE from '/vendor/three.module.js';

export function vortexDetail({quality='auto',mobile=false}={}){
  const lod=mobile||!['high','ultra'].includes(quality)?'low':quality;
  return Object.freeze({lod,segments:lod==='ultra'?40:lod==='high'?28:16,
    spokes:lod==='ultra'?10:lod==='high'?7:5,details:lod!=='low',
    maxTriangles:lod==='ultra'?5000:lod==='high'?3500:2000});
}
// Six vertices per station: bottom, shoulder and beveled deck/roof.
function shell(stations){
  const points=[],indices=[];
  for(const [z,w,bottom,shoulder,top,deck] of stations)
    points.push(-w,bottom,z,w,bottom,z,w,shoulder,z,deck,top,z,
      -deck,top,z,-w,shoulder,z);
  for(let i=0;i<stations.length-1;i++)
    for(let n=0;n<6;n++){
      const a=i*6+n,b=i*6+(n+1)%6,c=b+6,d=a+6;
      indices.push(a,b,c,a,c,d);
    }
  for(let n=1;n<5;n++)indices.push(0,n+1,n);
  const last=(stations.length-1)*6;
  for(let n=1;n<5;n++)indices.push(last,last+n,last+n+1);
  const indexed=new THREE.BufferGeometry();
  indexed.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  indexed.setIndex(indices);
  // Hard panel normals prevent glass and paint from looking like inflated cloth.
  const geometry=indexed.toNonIndexed();indexed.dispose();geometry.computeVertexNormals();
  return geometry;
}
export function createVortexGT(options={}){
  const p=vortexDetail(options),root=new THREE.Group();
  root.name='DYRAK Vortex GT / original cosmetic';
  root.userData.dyrakVortex=true;root.userData.dyrakLod=p.lod;
  const make=(color,metalness,roughness,extra={})=>new THREE.MeshStandardMaterial({color,metalness,roughness,...extra});
  const paint=make(0x176c83,.72,.24),dark=make(0x18202d,.24,.35);
  const glass=make(0x101e33,.48,.19),metal=make(0xc0ccd3,.85,.27);
  const tire=make(0x171719,.02,.92),accent=make(0xff9b30,.47,.29);
  const head=make(0xc8f6ff,.2,.24,{emissive:0x79ceef,emissiveIntensity:.75});
  const tail=make(0xff214b,.2,.26,{emissive:0xb01829,emissiveIntensity:.8});
  const add=(parent,geometry,mat,name,x=0,y=0,z=0)=>{
    const mesh=new THREE.Mesh(geometry,mat);mesh.name=name;mesh.position.set(x,y,z);
    mesh.castShadow=false;parent.add(mesh);return mesh;
  };
  const box=(parent,w,h,d,mat,name,x,y,z)=>add(parent,new THREE.BoxGeometry(w,h,d),mat,name,x,y,z);
  add(root,shell([
    [-2.18,.85,.31,.71,.83,.66],[-1.72,1.02,.29,.88,.94,.84],
    [-.72,.99,.30,.90,.96,.78],[.68,.93,.30,.80,.86,.75],
    [1.50,1.02,.29,.76,.82,.83],[2.18,.82,.35,.60,.66,.68]
  ]),paint,'Sculpted Vortex GT body');
  add(root,shell([
    [-1.25,.78,.85,.89,.98,.69],[-.65,.78,.92,1.20,1.43,.57],
    [.15,.73,.86,1.19,1.44,.55],[.91,.69,.79,.84,.93,.55]
  ]),glass,'Swept panoramic canopy');
  box(root,1.10,.06,.65,paint,'Floating roof panel',0,1.43,-.25);
  box(root,1.84,.09,.38,dark,'Front splitter',0,.32,2.13);
  box(root,1.68,.15,.28,dark,'Rear diffuser',0,.36,-2.14);
  box(root,1.82,.09,.40,dark,'Rear wing',0,1.14,-1.92);
  for(const side of [-1,1]){
    box(root,.14,.29,.18,paint,'Wing upright',side*.63,.99,-1.99);
    box(root,.65,.075,.09,head,'Angular headlamp',side*.47,.65,2.18).rotation.z=side*-.10;
    box(root,.62,.08,.09,tail,'Rear LED bar',side*.49,.76,-2.18);
    box(root,.16,.10,1.16,dark,'Sculpted side sill',side*.94,.40,0);
    box(root,.06,.09,.64,accent,'Copper sill insert',side*1.025,.50,0);
    if(p.details){
      box(root,.18,.07,.48,dark,'Hood vent',side*.48,.86,1.12);
      box(root,.23,.09,.22,dark,'Mirror',side*.86,1.10,.67);
      box(root,.08,.12,.43,accent,'Wing endplate',side*.91,1.13,-1.92);
      box(root,.14,.08,.18,metal,'Exhaust tip',side*.58,.40,-2.29);
    }
    for(const axle of ['Front','Rear']){
      const wheel=new THREE.Group();wheel.name='Wheel'+(side<0?'Left':'Right')+axle;
      wheel.position.set(side*.99,.47,axle==='Front'?1.43:-1.45);root.add(wheel);
      add(wheel,new THREE.CylinderGeometry(.445,.445,.28,p.segments),tire,'Tire').rotation.z=Math.PI/2;
      const rim=add(wheel,new THREE.CylinderGeometry(.275,.275,.025,p.segments),metal,'Alloy rim',side*.146);
      rim.rotation.z=Math.PI/2;
      add(wheel,new THREE.CylinderGeometry(.09,.09,.04,p.segments),accent,'Center cap',side*.168).rotation.z=Math.PI/2;
      for(let n=0;n<p.spokes;n++){
        const angle=n*Math.PI*2/p.spokes;
        const spoke=box(wheel,.024,.20,.045,dark,'Directional spoke',side*.167,
          Math.cos(angle)*.16,Math.sin(angle)*.16);
        spoke.rotation.x=angle;
      }
    }
  }
  if(p.lod==='ultra'){
    for(let n=-2;n<=2;n++)box(root,.04,.16,.31,dark,'Diffuser vane',n*.27,.29,-2.13);
  }
  return root;
}
