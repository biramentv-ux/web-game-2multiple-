import * as THREE from '/vendor/three.module.js';

// Exact OSM building outlines and tagged tree locations. Where building
// height tags are absent, height is only a CARTOGRAPHIC visual estimate.
const FACADES=[0xc4b49e,0xe0d4c2,0xb9a997,0xd1c4b5,0xb5b8b2,0xb8a998,0xb78f73,0xd7cbb6];
const ROOFS=[0x9a7563,0x825c50,0x665b57,0x7d7772,0x8d6450,0x777e81];
function colorValue(hex,amount=1){
 const c=new THREE.Color(hex);c.multiplyScalar(amount);
 return [c.r,c.g,c.b];
}
function featureId(id){
 let h=2166136261;
 for(const ch of String(id))h=Math.imul(h^ch.charCodeAt(0),16777619)>>>0;
 return h;
}
function triangle(buffer,colors,a,b,c,color){
 buffer.push(...a,...b,...c);
 for(let i=0;i<3;i++)colors.push(...color);
}
function surfaceBaseline(outline,height){
 const xs=outline.map(p=>p[0]),zs=outline.map(p=>p[1]);
 const x=xs.reduce((a,b)=>a+b,0)/xs.length,z=zs.reduce((a,b)=>a+b,0)/zs.length;
 const samples=[height(x,z),height(x+8,z),height(x-8,z),height(x,z+8),height(x,z-8),
   ...outline.filter((_,i)=>i%Math.max(1,Math.floor(outline.length/5))===0).map(([x,z])=>height(x,z))]
   .filter(Number.isFinite);
 return samples.length?Math.min(...samples)-.15:null;
}
export function generateStreetFeatures(tile,surfaceHeight,{lowPower=false}={}){
 const group=new THREE.Group(),data=tile?.streetscape;
 if(!data||(!data.buildings?.length&&!data.trees?.length))return group;
 group.name='REAL OSM STREETSCAPE / estimated heights where unavailable';
 const vertices=[],colors=[],windows=[],windowColors=[],tileCoords=tile.cell.split(':').map(Number),
  centerX=(tileCoords[0]+.5)*512,centerZ=(tileCoords[1]+.5)*512;
 const buildings=[...(data.buildings||[])].sort((a,b)=>{
  const center=shape=>shape.outline.reduce((v,p)=>[v[0]+p[0]/shape.outline.length,v[1]+p[1]/shape.outline.length],[0,0]);
  const aa=center(a),bb=center(b);
  return Math.hypot(aa[0]-centerX,aa[1]-centerZ)-Math.hypot(bb[0]-centerX,bb[1]-centerZ);
 }).slice(0,lowPower?190:650);
 for(const building of buildings){
  const outline=building.outline,height=building.height;
  if(!Array.isArray(outline)||outline.length<3||outline.length>400||
     !Number.isFinite(height)||height<2||height>250)continue;
  const base=surfaceBaseline(outline,surfaceHeight);
  if(!Number.isFinite(base))continue;
  const idHash=featureId(building.id),top=base+height;
  const facade=colorValue(FACADES[idHash%FACADES.length]);
  const roof=colorValue(ROOFS[(idHash>>>4)%ROOFS.length]);
  // Individual window geometry is cosmetic, not a reconstruction of actual
  // window positions; the OSM polygon itself is the authenticated geometry.
  const signedArea=outline.reduce((sum,p,i)=>{
   const next=outline[(i+1)%outline.length];return sum+p[0]*next[1]-next[0]*p[1];
  },0);
  // One merged indexed-free building mesh per OSM cell, not thousands of GPU draws.
  for(let i=0;i<outline.length;i++){
   const a=outline[i],b=outline[(i+1)%outline.length];
   if(!a?.every(Number.isFinite)||!b?.every(Number.isFinite)||
     Math.hypot(b[0]-a[0],b[1]-a[1])<.05)continue;
   const shade=.86+Math.abs(b[0]-a[0])/Math.max(1,Math.hypot(b[0]-a[0],b[1]-a[1]))*.13;
   const wall=facade.map(c=>c*shade);
   const p=[a[0],base,a[1]],q=[b[0],base,b[1]],r=[b[0],top,b[1]],s=[a[0],top,a[1]];
   triangle(vertices,colors,p,q,r,wall);
   triangle(vertices,colors,p,r,s,wall);
   // A few batched facade details avoid hundreds of separate draw calls.
   // Their spacing is deliberately approximate when OSM has no facade data.
   if(windows.length<(lowPower?320:1000)*18&&height>=7){
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const cols=Math.min(7,Math.floor(len/3.2));
    const floors=Math.min(7,Math.floor((height-2.2)/3.2));
    if(cols>0&&floors>0){
     const n=(signedArea>=0?1:-1)*.055/len;
     const nx=(b[1]-a[1])*n,nz=-(b[0]-a[0])*n;
     for(let row=0;row<floors;row++)for(let col=0;col<cols;col++){
      if(windows.length>=(lowPower?320:1000)*18)break;
      const t=(col+.5)/cols,reach=Math.min(.65,1.1/len);
      const x0=a[0]+(b[0]-a[0])*(t-reach)+nx,z0=a[1]+(b[1]-a[1])*(t-reach)+nz;
      const x1=a[0]+(b[0]-a[0])*(t+reach)+nx,z1=a[1]+(b[1]-a[1])*(t+reach)+nz;
      const bottom=base+1.45+row*3.1,upper=Math.min(top-.6,bottom+1.35);
      if(upper<=bottom)continue;
      const glass=(idHash+row*7+col*13)%9===0?colorValue(0xa88b51):
        colorValue(0x435b6c);
      triangle(windows,windowColors,[x0,bottom,z0],[x1,bottom,z1],[x1,upper,z1],glass);
      triangle(windows,windowColors,[x0,bottom,z0],[x1,upper,z1],[x0,upper,z0],glass);
     }
    }
   }
  }
  try{
   const ring=outline.map(([x,z])=>new THREE.Vector2(x,z));
   for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(ring,[])){
    triangle(vertices,colors,[ring[a].x,top,ring[a].y],
      [ring[c].x,top,ring[c].y],[ring[b].x,top,ring[b].y],roof);
   }
  }catch{ /* Invalid OSM polygon cannot be invented or autocorrected. */ }
 }
 if(vertices.length){
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({
   vertexColors:true,side:THREE.DoubleSide,
   emissive:0x34302b,emissiveIntensity:.24
  }));
  mesh.receiveShadow=false;mesh.castShadow=false;mesh.name='OSM building footprints';
  group.add(mesh);
 }
 if(windows.length){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(windows,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(windowColors,3));
  group.add(new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
    vertexColors:true,side:THREE.DoubleSide
  })));
 }
 // Visual trees are placed ONLY on mapped natural=tree OSM nodes.
 const p=[],col=[],foliage=colorValue(0x456b42),trunk=colorValue(0x514537);
 for(const tree of (data.trees||[]).slice(0,lowPower?180:450)){
  const [x,z]=tree.position||[],base=surfaceHeight(x,z);
  if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(base))continue;
  const h=4+(featureId(tree.id)%25)/10,top=base+h;
  const width=1.6+(featureId(tree.id)%15)/15;
  for(let j=0;j<2;j++){
   const dx=j===0?width:0,dz=j===0?0:width;
   triangle(p,col,[x-dx,base+1.6,z-dz],[x+dx,base+1.6,z+dz],[x,top,z],foliage);
   triangle(p,col,[x+dx,base+1.6,z+dz],[x-dx,base+1.6,z-dz],[x,top,z],foliage);
  }
  triangle(p,col,[x-.15,base,z],[x+.15,base,z],[x+.15,base+1.8,z],trunk);
  triangle(p,col,[x-.15,base,z],[x+.15,base+1.8,z],[x-.15,base+1.8,z],trunk);
 }
 if(p.length){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  group.add(new THREE.Mesh(g,new THREE.MeshLambertMaterial({
   vertexColors:true,side:THREE.DoubleSide
  })));
 }
 return group;
}
