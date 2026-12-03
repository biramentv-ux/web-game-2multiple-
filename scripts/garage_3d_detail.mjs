/* Original professional-detail sculpting pass for Dyrak Racing cars.
 * Desktop high/ultra only. All parts stay inside original racing collision envelope.
 * Baked to GLB: no physics/SDK/runtime mesh generation. */
import * as THREE from 'three';
const shellProfiles={
 'street-fox':[-.18,.07,.02,.08,.03,.05,-.08,-.13],
 'iron-v8':[-.06,.08,.12,.04,.12,.10,.01,-.11],
 'aero-r':[-.17,-.05,-.03,.02,.04,-.04,-.15,-.20]
};
const profileZ=[-2.46,-2.18,-1.56,-.52,.69,1.50,2.37,2.50];
export function detailBudget(lod){
 return lod==='ultra'?{shellRings:85,shellSides:24,treads:72,rimBolts:12}:
   lod==='high'?{shellRings:39,shellSides:16,treads:32,rimBolts:8}:
   {shellRings:8,shellSides:8,treads:0,rimBolts:0};
}
function node(group,name,geometry,material,x=0,y=0,z=0){
 const m=new THREE.Mesh(geometry,material);m.name=name;m.position.set(x,y,z);group.add(m);return m;
}
function box(group,name,dims,material,x=0,y=0,z=0){
 return node(group,name,new THREE.BoxGeometry(...dims),material,x,y,z);
}
function curveLine(group,name,pts,material,segments=32,radius=.014){
 const points=pts.map(p=>new THREE.Vector3(...p));
 return node(group,name,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),segments,radius,5,false),material);
}
function interpolated(a,b,c,d,t){
 const t2=t*t,t3=t2*t;
 return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t2+(-a+3*b-3*c+d)*t3);
}
export function sculptedBodyShell(group,s,id,paint,lod){
 if(!['high','ultra'].includes(lod))throw Error('Detailed shell only on desktop');
 const {shellRings,shellSides}=detailBudget(lod);
 const p=shellProfiles[id];if(!p)throw Error('Unknown car shell');
 const stations=profileZ.map((z,i)=>{
  const w=[.92,1,1,1.02,1.04,1,.93,.87][i];
  const h=[s.tail-.16,s.tail,s.tail+.07,id==='aero-r'?.98:1.04,
    id==='iron-v8'?1.09:1.02,s.nose+.08,s.nose-.04,s.nose-.14][i]+p[i];
  return {z,w,h};
 });
 const xyz=[],uv=[],indices=[];
 for(let ring=0;ring<=shellRings;ring++){
  const u=ring/shellRings*(stations.length-1);
  const i=Math.min(stations.length-2,Math.floor(u)),t=u-i;
  const at=x=>stations[Math.max(0,Math.min(stations.length-1,x))];
  const z=interpolated(at(i-1).z,at(i).z,at(i+1).z,at(i+2).z,t);
  const width=Math.max(.65,interpolated(at(i-1).w,at(i).w,at(i+1).w,at(i+2).w,t))*s.width;
  const height=Math.max(.77,interpolated(at(i-1).h,at(i).h,at(i+1).h,at(i+2).h,t));
  for(let n=0;n<shellSides;n++){
   const theta=n/shellSides*Math.PI*2;
   // Rounded body cross-section, upper surface is wider through the hood.
   const radialX=Math.cos(theta),radialY=Math.sin(theta);
   const side=radialX*(.88+.12*Math.max(0,radialY));
   const y=radialY>=0?.67+radialY*(height-.67):.67+radialY*.27;
   xyz.push(side*width,y,z);
   uv.push(n/shellSides,ring/shellRings);
  }
 }
 for(let r=0;r<shellRings;r++)for(let n=0;n<shellSides;n++){
  const a=r*shellSides+n,b=r*shellSides+(n+1)%shellSides,c=(r+1)*shellSides+n,d=(r+1)*shellSides+(n+1)%shellSides;
  indices.push(a,b,d,a,d,c);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
 g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
 g.setIndex(indices);g.computeVertexNormals();
 node(group,'SculptedMonocoque',g,paint);
 return {rings:shellRings,sides:shellSides,triangles:shellRings*shellSides*2};
}
export function addStudioCarDetails(group,s,id,lod,{paint,carbon,rubber,rim,rotor,accent}){
 if(!['high','ultra'].includes(lod))return;
 const ultra=lod==='ultra';
 const cfg=detailBudget(lod);
 const seal=new THREE.MeshStandardMaterial({color:0x11151b,metalness:.18,roughness:.72});
 const chrome=new THREE.MeshStandardMaterial({color:0xc2c9ce,metalness:.88,roughness:.22});
 const lens=new THREE.MeshStandardMaterial({color:0xd9f8ff,metalness:.1,roughness:.12,
   emissive:0x3981af,emissiveIntensity:.3});
 const xOuter=s.width+.09;
 // Fender arc seams follow actual wheel radius. Separate left/right, front/rear.
 for(const side of [-1,1]){
  const dir=side<0?'Left':'Right',x=side*xOuter;
  for(const [which,z] of [['Front',s.front],['Rear',s.rear]]){
   const pts=[];
   for(let k=0;k<=14;k++){
    const angle=Math.PI*k/14;
    pts.push([x,.49+Math.sin(angle)*.55,z+Math.cos(angle)*.55]);
   }
   curveLine(group,'FenderArch'+dir+which,pts,seal,ultra?68:32,.018);
  }
  curveLine(group,'DoorPanelGap'+dir,[
   [x,.59,-.84],[x+.005,.75,-.81],[x+.01,1.02,-.77],
   [x+.005,1.05,.34],[x,.90,.48],[x,.56,.52]],seal,ultra?56:32,.011);
  curveLine(group,'ShoulderCharacterLine'+dir,[
   [x-.01,.96,-1.70],[x+.01,1.015,-.55],[x+.01,1.02,.52],
   [x-.05,.98,1.70]],accent,ultra?64:32,.010);
  if(ultra){
   const rearQuarter=box(group,'QuarterPanelSculpt'+dir,[.13,.14,.62],paint,
      side*(s.width+.01),.81,-1.64);
   rearQuarter.rotation.y=side*.035;
   // Side indicator light with clear dome, high/ultra geometry.
   box(group,'SideRepeater'+dir,[.04,.045,.15],lens,x+.02,.91,1.42);
   box(group,'DoorHandleInset'+dir,[.045,.038,.19],seal,x+.018,1.045,-.53);
   box(group,'DoorHandleMetal'+dir,[.045,.024,.15],chrome,x+.036,1.049,-.53);
   // Front grille vertical vanes are unique geometry instead of a texture.
   for(let k=0;k<8;k++){
    const xi=-s.width*.70+k*s.width*.20;
    box(group,'GrilleVane'+dir+k,[.018,.16,.03],seal,xi,.63,2.555);
   }
   for(let k=0;k<9;k++){
    box(group,'LEDMatrix'+dir+k,[.033,.035,.038],lens,
      side*(s.width*.58+k*.039),.82,2.55);
   }
  }
 }
 // Tire shoulder tread, retained inside the original four wheel groups and
 // rotating with existing procedural wheel animation.
 for(const name of ['WheelLeftFront','WheelRightFront','WheelLeftRear','WheelRightRear']){
  const wheel=group.getObjectByName(name);
  if(!wheel)throw Error('Missing detailed wheel: '+name);
  const bearing=node(wheel,'WheelBearing',new THREE.CylinderGeometry(.113,.113,.455,
    ultra?28:18),rim);
  bearing.rotation.z=Math.PI/2;
  for(let j=0;j<cfg.treads;j++){
   const angle=j/cfg.treads*Math.PI*2;
   const y=Math.cos(angle)*.482,z=Math.sin(angle)*.482;
   const tread=box(wheel,'TireTread'+j,[.32,.047,.085],rubber,0,y,z);
   tread.rotation.x=-angle;
  }
  const bolts=cfg.rimBolts;
  for(let j=0;j<bolts;j++){
   const theta=j*Math.PI*2/bolts;
   const x=Math.sign(wheel.position.x)*.254;
   const y=Math.sin(theta)*.212,z=Math.cos(theta)*.212;
   const bolt=node(wheel,'HubBolt'+j,new THREE.CylinderGeometry(.023,.023,.020,ultra?12:8),chrome,
     x,y,z);
   bolt.rotation.z=Math.PI/2;
  }
  if(ultra){
   // Ventilated brake assembly, slotted rotor behind the spokes.
   for(let j=0;j<18;j++){
    const angle=j*Math.PI*2/18;
    const slot=box(wheel,'RotorSlot'+j,[.009,.070,.018],rotor,
      Math.sign(wheel.position.x)*.205,Math.cos(angle)*.254,Math.sin(angle)*.254);
    slot.rotation.x=angle;
   }
  }
 }
 if(ultra){
  // Separate authored reflector domes and grille apertures; real geometry
  // (not billboards or externally downloaded meshes), preserving collision hull.
  const projector=new THREE.MeshStandardMaterial({color:0xe9f9ff,
    metalness:.20,roughness:.11,emissive:0x36688b,emissiveIntensity:.26});
  const opticalFrame=new THREE.MeshStandardMaterial({color:0x27323b,
    metalness:.72,roughness:.33});
  const rearLens=new THREE.MeshStandardMaterial({color:0xb93452,metalness:.14,
    roughness:.18,emissive:0x912136,emissiveIntensity:.38});
  for(const side of [-1,1]){
   const suffix=side<0?'Left':'Right',x=side*s.width*.81;
   node(group,'ProjectorLens'+suffix,
     new THREE.SphereGeometry(.12,16,10),projector,x,.83,2.553);
   const ring=node(group,'ProjectorBezel'+suffix,
     new THREE.TorusGeometry(.137,.015,8,24),opticalFrame,x,.83,2.568);
   ring.rotation.y=0;
   // Wiper assembly follows the windshield base. A-pillars are separately
   // modeled to outline its sloped aperture without new transparency passes.
   const wiper=box(group,'WiperBlade'+suffix,[.74,.026,.045],seal,
     side*.44,1.083,.43);
   wiper.rotation.y=side*.16;
   const pillar=box(group,'WindshieldPillar'+suffix,[.055,.61,.065],opticalFrame,
     side*(s.width*.73),1.37,.17);
   pillar.rotation.x=.32;
   box(group,'BrakeCoolingDuct'+suffix,[.22,.13,.09],carbon,
     side*(s.width*.76),.59,2.515);
   for(let j=0;j<3;j++)
    box(group,'TailLensFacet'+suffix+j,[.10,.041,.055],rearLens,
      side*(s.width*.63+j*.10),.945,-2.548);
  }
  // Bespoke aerodynamic underbody / rear diffuser fins, no extra collision bodies.
  for(const side of [-1,1]){
   for(let j=0;j<3;j++)
    box(group,'UnderfloorVortexFin'+side+j,[.025,.20,.65],carbon,
      side*(.30+j*.30),.38,-2.10);
  }
  if(id==='aero-r'){
   for(let k=0;k<8;k++)
    box(group,'AeroNoseVane'+k,[.045,.032,.40],carbon,
      (k-3.5)*.24,.97,2.07);
  }else if(id==='iron-v8'){
   for(let k=0;k<6;k++)
    box(group,'MuscleHoodHeatExtractor'+k,[.028,.028,.70],carbon,
      (k-2.5)*.19,1.185,1.49);
  }else{
   for(let k=0;k<4;k++)
    box(group,'TunerFrontCanard'+k,[.18,.035,.13],carbon,
      (k-1.5)*.57,.51,2.35);
  }
 }
}
