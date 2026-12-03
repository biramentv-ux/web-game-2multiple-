// Deterministic first-party 3D glTF cars, inspired by locally AI-produced SVG concepts.
// These are independent procedural meshes, NOT text-to-3D inference or scans of real cars.
import * as THREE from 'three';
import {Document,NodeIO} from '@gltf-transform/core';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyGarageAssets,VEHICLE_IDS} from './garage_svg.mjs';
import {makeCarPbrMaps,PBR_LODS} from './garage_3d_textures.mjs';
import {sculptedBodyShell,addStudioCarDetails} from './garage_3d_detail.mjs';
const ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));
const DEST=join(ROOT,'public','assets','vehicles3d');
const BASE=join(ROOT,'public','assets','garage');
const sha=x=>createHash('sha256').update(x).digest('hex');
const specs={
 'street-fox':{roof:[-.99,.40,-1.30,1.76],nose:.88,tail:.96,front:1.55,rear:-1.64,accent:0x36ecff,width:1.14},
 'iron-v8':{roof:[-1.42,-.50,-2.05,1.66],nose:1.08,tail:1.07,front:1.66,rear:-1.56,accent:0xffba70,width:1.22},
 'aero-r':{roof:[-1.04,.02,-1.43,1.53],nose:.64,tail:.86,front:1.70,rear:-1.76,accent:0xc787ff,width:1.21}
};
function mat(color,metalness=.1,roughness=.7,extra={}){return new THREE.MeshStandardMaterial({color,metalness,roughness,...extra});}
function mesh(group,name,geometry,material,x=0,y=0,z=0){
 const m=new THREE.Mesh(geometry,material);m.name=name;m.position.set(x,y,z);group.add(m);return m;
}
function box(group,name,dims,material,x=0,y=0,z=0){
 return mesh(group,name,new THREE.BoxGeometry(...dims),material,x,y,z);
}
function surface(group,name,quad,material){
 const p=[...quad[0],...quad[1],...quad[2],...quad[0],...quad[2],...quad[3]];
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
 g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,0,1,1,0,1],2));
 g.computeVertexNormals();
 return mesh(group,name,g,material);
}
function hull(group,s,kind,paint){
 const width=s.width, frontTop=s.nose, rearTop=s.tail;
 const settings=[
  [-2.46,.92,rearTop-.15],
  [-2.18,1.0,rearTop],
  [-1.56,1.0,rearTop+.12],
  [-.52,1.02,kind==='aero-r'?.99:1.08],
  [.69,1.04,kind==='iron-v8'?1.09:1.03],
  [1.50,1.0,frontTop+.07],
  [2.37,.93,frontTop-.02],
  [2.50,.84,frontTop-.15]
 ];
 const positions=[],indices=[],uvs=[];
 for(const [z,w,h] of settings){
  const half=width*w;
  const pts=[
   [-half,.40,z],[-half,.72,z],[-half*.94,h-.05,z],[-half*.35,h+.045,z],
   [half*.35,h+.045,z],[half*.94,h-.05,z],[half,.72,z],[half,.40,z]
  ];
  for(let n=0;n<pts.length;n++){positions.push(...pts[n]);uvs.push(n/8,(z+2.46)/4.96);}
 }
 for(let ring=0;ring<settings.length-1;ring++)for(let j=0;j<8;j++){
  const a=ring*8+j,b=ring*8+(j+1)%8,c=(ring+1)*8+j,d=(ring+1)*8+(j+1)%8;
  indices.push(a,b,d,a,d,c);
 }
 for(let j=1;j<7;j++){indices.push(0,j+1,j);const k=(settings.length-1)*8;indices.push(k,k+j,k+j+1);}
 const geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
 geo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
 geo.setIndex(indices);geo.computeVertexNormals();
 mesh(group,'SculptedMonocoque',geo,paint);
}
function cabin(group,s,k,glass,roof,trim){
 const [back,front,roofBack,high]=s.roof;
 const roofFront=front-.53;
 const w=s.width*.84, wr=s.width*.69;
 const bl=[-w,1.04,back],br=[w,1.04,back],fl=[-w,1.04,front],fr=[w,1.04,front];
 const rl=[-wr,high,roofBack],rr=[wr,high,roofBack],tl=[-wr,high,roofFront],tr=[wr,high,roofFront];
 surface(group,'WindshieldFront',[fl,fr,tr,tl],glass);
 surface(group,'RearWindscreen',[br,bl,rl,rr],glass);
 surface(group,'WindowLeft',[bl,fl,tl,rl],glass);
 surface(group,'WindowRight',[fr,br,rr,tr],glass);
 surface(group,'RoofPlate',[rl,tl,tr,rr],roof);
 box(group,'CentralRoofSpine',[.06,.08,Math.abs(roofFront-roofBack)],trim,0,high+.035,(roofFront+roofBack)/2);
 for(const side of [-1,1]){
  const m=box(group,'Mirror'+(side<0?'L':'R'),[.25,.12,.19],trim,side*(s.width+.09),1.1,.42);
  m.rotation.y=side*.19;
  box(group,'SideSkirt'+side,[.12,.18,2.95],trim,side*(s.width+.03),.45,-.08);
  if(k==='iron-v8')box(group,'MuscleSideStripe'+side,[.03,.055,2.8],roof,side*(s.width+.046),.90,.03);
 }
}
function wheel(group,name,x,z,quality,materials){
 const g=new THREE.Group();g.name=name;g.position.set(x,.49,z);group.add(g);
 const N=quality==='ultra'?76:quality==='high'?44:14;
 const side=Math.sign(x);
 const tire=mesh(g,'Tire',new THREE.CylinderGeometry(.495,.495,.39,N,1),materials.tire);
 tire.rotation.z=Math.PI/2;
 const tread=mesh(g,'Tread',new THREE.TorusGeometry(.44,.07,6,N),materials.tire,side*.205,0,0);
 tread.rotation.y=Math.PI/2;
 const rim=mesh(g,'ForgedRim',new THREE.CylinderGeometry(.315,.315,.40,N,1),materials.rim);
 rim.rotation.z=Math.PI/2;
 if(quality!=='low'){
  const rotor=mesh(g,'BrakeRotor',new THREE.CylinderGeometry(.25,.25,.415,24,1),materials.rotor);
  rotor.rotation.z=Math.PI/2;
  for(let n=0;n<6;n++){
   const angle=n*Math.PI/3;
   const spoke=box(g,'RimSpoke'+n,[.025,.20,.045],materials.rim,side*.22,Math.cos(angle)*.14,Math.sin(angle)*.14);
   spoke.rotation.x=angle;
  }
  box(g,'BrakeCaliper',[.06,.17,.10],materials.brake,side*.23,-.17,.16);
 }
 const hub=mesh(g,'CenterHub',new THREE.CylinderGeometry(.085,.085,.425,quality==='high'?16:8),materials.rotor);
 hub.rotation.z=Math.PI/2;
}
function buildCockpit(group,id,s){
 // High LOD only: two sculpted bucket seats, dash, steering wheel, shifter and rear parcel deck.
 // Kept below the opaque roof and visible through alpha-blended side windows.
 const leather=mat(0x25272c,.02,.88),bolster=mat(0x111823,.02,.86);
 const alcantara=mat(0x353942,.02,.94),metal=mat(0x8895a4,.72,.39);
 const display=mat(0x274b62,.05,.26,{emissive:0x16394f,emissiveIntensity:.75});
 for(const x of [-.54,.54]){
  const side=x<0?'Left':'Right';
  box(group,'SeatCushion'+side,[.64,.18,.79],alcantara,x,1.10,-.71);
  const back=box(group,'SportSeatBack'+side,[.66,.59,.19],leather,x,1.42,-.98);
  back.rotation.x=-.14;
  box(group,'Headrest'+side,[.44,.22,.20],leather,x,1.78,-1.02);
  for(const sgn of [-1,1])box(group,'SeatBolster'+side+sgn,[.09,.21,.70],bolster,x+sgn*.28,1.19,-.68);
  box(group,'FourPointHarness'+side,[.08,.025,.62],metal,x,1.15,-.67);
 }
 const cockpitZ=id==='aero-r'?.40:.53;
 box(group,'Dashboard',[s.width*1.50,.22,.43],bolster,0,1.19,cockpitZ);
 box(group,'DigitalCluster',[.61,.045,.30],display,-.53,1.32,cockpitZ-.12);
 box(group,'Infotainment',[.31,.04,.20],display,.10,1.33,cockpitZ-.14);
 box(group,'GearTunnel',[.33,.16,1.26],bolster,0,1.10,-.35);
 box(group,'GearShifter',[.08,.21,.10],metal,0,1.31,-.23);
 box(group,'RearParcelDeck',[1.42,.09,.38],alcantara,0,1.10,-1.48);
 const steering=mesh(group,'SteeringWheel',new THREE.TorusGeometry(.205,.035,8,24),leather,
    -.53,1.37,cockpitZ-.03);steering.rotation.x=-.38;
 box(group,'SteeringSpoke',[.34,.04,.045],metal,-.53,1.37,cockpitZ-.04);
 box(group,'SteeringColumn',[.07,.07,.27],metal,-.53,1.28,cockpitZ+.09);
 for(const side of [-1,1]){
  const vent=box(group,'AirVent'+side,[.22,.04,.10],bolster,side*.80,1.35,cockpitZ+.08);
  vent.rotation.x=-.21;
 }
}

function buildCar(id,quality,paintColor){
 const s=specs[id],hi=quality!=='low';
 const c=new THREE.Color(paintColor);
 const metallic=mat(c,.65,.26);metallic.name='DYRAK_Studio_Paint';
 const cabinRoof=mat(c.clone().multiplyScalar(.74),.54,.34);cabinRoof.name='DYRAK_Studio_Roof';
 const glass=mat(id==='iron-v8'?0x1d2b37:0x14293c,.22,.18,
   {side:THREE.DoubleSide,transparent:hi,opacity:hi?.66:1,depthWrite:!hi});
 glass.name='DYRAK_LaminatedGlass';
 const carbon=mat(0x455366,.44,.53);carbon.name='DYRAK_CarbonWeave';
 const rubber=mat(0x111215,.05,.97);
 const brushed=mat(0x9caabb,.92,.28),rotor=mat(0x445265,.76,.35),caliper=mat(s.accent,.35,.33);
 const frontLight=mat(0xd0f9ff,.12,.26,{emissive:0x91cefa,emissiveIntensity:.67});
 const rearLight=mat(0xdb254d,.08,.23,{emissive:0xc31938,emissiveIntensity:.8});
 const accent=mat(s.accent,.64,.27);
 const group=new THREE.Group();group.name='DYRAK_'+id.toUpperCase().replaceAll('-','_')+'_'+quality;
 if(hi)sculptedBodyShell(group,s,id,metallic,quality);
 else hull(group,s,id,metallic);
 box(group,'Undercarriage',[2*s.width,.21,4.76],carbon,0,.37,0);
 cabin(group,s,id,glass,cabinRoof,carbon);
 if(hi)buildCockpit(group,id,s);
 box(group,'NoseGrille',[s.width*1.6,.24,.085],carbon,0,.63,2.50);
 box(group,'Splitter',[s.width*2.15,.095,.42],carbon,0,.33,2.40);
 box(group,'RearDiffuser',[s.width*1.84,.22,.16],carbon,0,.46,-2.46);
 box(group,'RearLightRail',[s.width*1.50,.14,.10],rearLight,0,.86,-2.48);
 for(const side of [-1,1]){
  const x=side*s.width*.81;
  box(group,'Headlight'+side,[.44,.14,.10],frontLight,x,.82,2.46);
  box(group,'RearLamp'+side,[.49,.12,.085],rearLight,x,.93,-2.49);
  if(hi){
   box(group,'LEDStrip'+side,[.46,.025,.11],accent,x,.91,2.48);
   box(group,'FenderFlare'+side,[.12,.18,1.2],metallic,side*(s.width+.06),.66,side===1?1.52:-1.52);
   box(group,'DoorHandle'+side,[.035,.035,.15],brushed,side*(s.width+.044),1.06,-.55);
  }
  wheel(group,'Wheel'+(side<0?'Left':'Right')+'Front',side*(s.width+.20),s.front,quality,
    {tire:rubber,rim:brushed,rotor,brake:caliper});
  wheel(group,'Wheel'+(side<0?'Left':'Right')+'Rear',side*(s.width+.20),s.rear,quality,
    {tire:rubber,rim:brushed,rotor,brake:caliper});
 }
 if(id==='street-fox'){
  box(group,'RearDucktail',[s.width*2.07,.075,.22],accent,0,1.09,-2.32);
  if(hi){
   box(group,'HoodStripe',[.08,.026,1.25],accent,0,1.09,1.46);
   for(const x of [-.50,.50])box(group,'HatchbackDiffuserFin',[.055,.15,.4],carbon,x,.36,-2.2);
  }
 }else if(id==='iron-v8'){
  box(group,'HoodScoop',[.73,.14,.58],carbon,0,1.14,1.25);
  box(group,'WideMuscleSpoiler',[s.width*2.18,.075,.36],carbon,0,1.21,-2.38);
  if(hi){
   for(const x of [-.45,-.34,.34,.45])box(group,'HoodVents',[.037,.023,.8],carbon,x,1.10,1.9);
   for(const x of [-.64,.64])mesh(group,'ExhaustTip',new THREE.CylinderGeometry(.09,.09,.19,12),
     brushed,x,.42,-2.47).rotation.x=Math.PI/2;
  }
 }else{
  box(group,'AeroRearWing',[s.width*2.31,.07,.45],carbon,0,1.51,-2.29);
  for(const x of [-.93,.93])box(group,'WingSupport'+x,[.065,.51,.07],carbon,x,1.28,-2.3);
  box(group,'CenterAeroBlade',[.08,.035,3.8],accent,0,1.01,0);
  if(hi){
   for(const side of [-1,1]){
    box(group,'AirIntake'+side,[.04,.24,.53],carbon,side*(s.width+.035),.86,-1.08);
    box(group,'RearVent'+side,[.28,.03,.80],carbon,side*.55,1.06,-1.79);
   }
  }
 }
 if(hi)addStudioCarDetails(group,s,id,quality,{
   paint:metallic,carbon,rubber,rim:brushed,rotor,accent
 });
 return group;
}
function encodeScene(group,id,lod){
 const doc=new Document();const buffer=doc.createBuffer();const scene=doc.createScene('DYRAK Racing Original Car');
 const maps=makeCarPbrMaps(id,lod);
 const textures=Object.fromEntries(Object.entries(maps).map(([name,png])=>[
   name,doc.createTexture('DYRAK_'+id+'_'+lod+'_'+name).setImage(new Uint8Array(png)).setMimeType('image/png')
 ]));
 const mats=new Map();
 function materialFor(m){
  if(mats.has(m))return mats.get(m);
  const c=m.color;
  const mat=doc.createMaterial(m.name||'Original PBR finish')
    .setBaseColorFactor([c.r,c.g,c.b,m.transparent?(m.opacity??1):1])
    .setMetallicFactor(m.metalness??0).setRoughnessFactor(m.roughness??1);
  if(m.transparent)mat.setAlphaMode('BLEND');
  if(m.name==='DYRAK_Studio_Paint'||m.name==='DYRAK_Studio_Roof'){
    mat.setBaseColorTexture(textures.paintAlbedo);
    mat.setMetallicRoughnessTexture(textures.metallicRoughness);
    if(textures.paintNormal)mat.setNormalTexture(textures.paintNormal);
  }else if(m.name==='DYRAK_CarbonWeave'&&textures.carbonWeave)
    mat.setBaseColorTexture(textures.carbonWeave);
  if(m.emissive && m.emissive.getHex()!==0)mat.setEmissiveFactor([m.emissive.r,m.emissive.g,m.emissive.b]);
  if(m.side===THREE.DoubleSide)mat.setDoubleSided(true);
  mats.set(m,mat);return mat;
 }
 let triangles=0;
 function convert(t,parent){
  const n=doc.createNode(t.name||'Part');
  n.setTranslation(t.position.toArray()).setRotation(t.quaternion.toArray()).setScale(t.scale.toArray());
  parent.addChild(n);
  if(t.isMesh){
   const geometry=t.geometry;
   if(!geometry.getAttribute('normal'))geometry.computeVertexNormals();
   const pos=geometry.getAttribute('position'),normal=geometry.getAttribute('normal');
   const p=doc.createAccessor('positions').setType('VEC3').setArray(new Float32Array(pos.array)).setBuffer(buffer);
   const v=doc.createAccessor('normals').setType('VEC3').setArray(new Float32Array(normal.array)).setBuffer(buffer);
   const prim=doc.createPrimitive().setAttribute('POSITION',p).setAttribute('NORMAL',v)
     .setMaterial(materialFor(t.material));
   const uv=geometry.getAttribute('uv');
   if(uv)prim.setAttribute('TEXCOORD_0',
     doc.createAccessor('uv').setType('VEC2').setArray(new Float32Array(uv.array)).setBuffer(buffer));
   else if(['DYRAK_Studio_Paint','DYRAK_Studio_Roof','DYRAK_CarbonWeave'].includes(t.material?.name))
     throw Error('A textured 3D surface has no UV coordinates: '+t.name);
   if(geometry.index){
    const indices=geometry.index.array;
    prim.setIndices(doc.createAccessor('indices').setType('SCALAR')
      .setArray(new Uint16Array(indices)).setBuffer(buffer));
    triangles+=indices.length/3;
   } else triangles+=pos.count/3;
   n.setMesh(doc.createMesh(t.name||'mesh').addPrimitive(prim));
  }
  for(const child of t.children)convert(child,n);
 }
 convert(group,scene);
 return {doc,triangles,textures:Object.keys(maps).length};
}
export async function buildGarage3D({directory=DEST}={}){
 await verifyGarageAssets();
 await mkdir(directory,{recursive:true});
 const source=JSON.parse(await readFile(join(BASE,'manifest.json'),'utf8'));
 const index={version:1,format:'glb',origin:'first-party procedural geometry guided by offline AI SVG concepts',
  vehicles:{}};
 for(const id of VEHICLE_IDS){
  const raw=await readFile(join(BASE,id+'.svg'),'utf8');
  const fill=/<polygon fill="(#[0-9a-f]{6})"/i.exec(raw)?.[1];
  if(!fill)throw Error('Missing AI-generated paint color for '+id);
  const variants={};
  for(const lod of ['low','high','ultra']){
   const car=buildCar(id,lod,fill);
   const {doc,triangles,textures}=encodeScene(car,id,lod);
   const glb=await new NodeIO().writeBinary(doc);
   if(triangles>(lod==='ultra'?90000:lod==='high'?35000:5000)||
      glb.length>(lod==='ultra'?12:lod==='high'?5:2)*1024*1024)
    throw Error('Car exceeds geometry limit: '+id+' '+lod);
   const name=id+'-'+lod+'.glb';
   await writeFile(join(directory,name),glb);
   variants[lod]={src:'assets/vehicles3d/'+name,bytes:glb.length,sha256:sha(glb),
     triangles:Math.round(triangles),textures,
     textureResolution:PBR_LODS[lod].paintAlbedo,
     normalResolution:PBR_LODS[lod].paintNormal||0,
     interior:lod!=='low',detailVersion:lod==='ultra'?3:lod==='high'?2:1};
   console.log(id,lod,glb.length+' bytes',Math.round(triangles)+' triangles');
  }
  index.vehicles[id]={svg_sha256:source.vehicles[id].sha256,lods:variants};
 }
 await writeFile(join(directory,'manifest.json'),JSON.stringify(index,null,2)+'\n');
 return index;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))
 buildGarage3D().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
