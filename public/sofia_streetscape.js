import * as THREE from '/vendor/three.module.js';
import {facadeMaterial,roofMaterial} from '/sofia_facade_pbr.js';
import {roofPlan} from '/sofia_roof_shapes.js';
import {buildingColors} from '/sofia_building_colors.js';

// Exact OSM building outlines and tagged tree locations. Where building
// height tags are absent, height is only a CARTOGRAPHIC visual estimate.
const FACADES=[0xc4b49e,0xe0d4c2,0xb9a997,0xd1c4b5,0xb5b8b2,0xb8a998,0xb78f73,0xd7cbb6];
const ROOFS=[0x9a7563,0x825c50,0x665b57,0x7d7772,0x8d6450,0x777e81];
// Original visual archetypes, NOT surveyed materials or building identities.
// Only known OSM use tags select an archetype; generic buildings get neutral
// plaster. Source-tagged facade/roof colors still have precedence.
const PLOVDIV_STYLES=Object.freeze({
 house:{palette:[0xe2cbae,0xd4b298,0xe5d8bb,0xbca59c],trim:0xe3d3bd,base:0x857a70,glass:0x627d8d},
 apartment:{palette:[0xc4b9a2,0xc0c3bc,0xc8b7a5,0xd3cbbc],trim:0xafb3b0,base:0x777b79,glass:0x718b9b},
 commercial:{palette:[0xc6c0b3,0xb6b9b5,0xc5cbd0,0xe0d7c6],trim:0x9ca6aa,base:0x767d82,glass:0x628ca3},
 generic:{palette:[0xd6c6ad,0xc5b6a4,0xd1c6b6,0xc2bdb2,0xd9ccb8,0xbbaba0],trim:0xc2b9ad,base:0x837d75,glass:0x637b89}
});
export function plovdivFacadeStyle(kind){
 if(['house','detached','semidetached_house','terrace'].includes(kind))return PLOVDIV_STYLES.house;
 if(['apartments','residential','dormitory'].includes(kind))return PLOVDIV_STYLES.apartment;
 if(['commercial','retail','office','hotel','supermarket','mixed_use'].includes(kind))return PLOVDIV_STYLES.commercial;
 return PLOVDIV_STYLES.generic;
}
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
// Original low-poly foliage: enrich the silhouette using a bounded radial
// field on one instanced canopy mesh. No new tree positions or textures.
export function makeTreeCanopy(quality='medium',lowPower=false){
 const detailed=!lowPower&&['high','ultra'].includes(quality);
 const geometry=new THREE.IcosahedronGeometry(1,detailed||quality==='ultra'?1:0);
 if(!detailed)return geometry;
 const p=geometry.getAttribute('position'),colors=new Float32Array(p.count*3);
 const keys=[];
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  // Deterministic asymmetric bulges, clipped to the old visual envelope.
  const lobe=Math.sin(x*5.7+y*2.9+z*4.3)*Math.cos(z*5.1-y*3.7);
  const scallop=Math.sin(z*8.3+x*4.7+y*2.2);
  const radius=.89+.075*lobe+.035*scallop;
  keys.push([x,y,z].map(n=>Math.round(n*1e5)).join(':'));
  p.setXYZ(i,x*radius,y*radius,z*radius);
  const shade=.88+.065*y+.045*lobe;
  colors.set([shade,Math.min(1,shade+.025),shade*.93],i*3);
 }
 p.needsUpdate=true;
 geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
 geometry.computeVertexNormals();
 // Non-indexed icosahedron vertices share positions but not indices:
 // average normals at coincident vertices for a leafy, smoothly shaded crown.
 const normals=geometry.getAttribute('normal'),sums=new Map();
 for(let i=0;i<normals.count;i++){
  let n=sums.get(keys[i]);if(!n){n=new THREE.Vector3();sums.set(keys[i],n);}
  n.x+=normals.getX(i);n.y+=normals.getY(i);n.z+=normals.getZ(i);
 }
 for(const n of sums.values())n.normalize();
 for(let i=0;i<normals.count;i++){
  const n=sums.get(keys[i]);normals.setXYZ(i,n.x,n.y,n.z);
 }
 normals.needsUpdate=true;
 // Keep the conservative original unit-sphere culling envelope.
 geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(),1);
 return geometry;
}
// The detailed High/Ultra crown is identical in both quality tiers. Pack
// only bit-identical complete vertex tuples; no positional tolerance or UV
// welding. Each tile owns cloned buffers so ordinary scene disposal is safe.
let packedCanopyTemplate=null;
export function makeIndexedTreeCanopy(){
 if(!packedCanopyTemplate){
  const source=makeTreeCanopy('high'),entries=Object.entries(source.attributes);
  const count=source.getAttribute('position').count;
  // This optimization is strictly scoped to the original Float32 crown.
  if(source.index||count>65535||entries.some(([,a])=>!(a.array instanceof Float32Array)||a.count!==count)||source.groups.length){
   packedCanopyTemplate=source;
  }else{
   const views=entries.map(([,a])=>new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length));
   const unique=[],lookup=new Map(),indices=new Uint16Array(count);
   for(let i=0;i<count;i++){
    const key=entries.map(([,a],j)=>Array.from(views[j].subarray(i*a.itemSize,(i+1)*a.itemSize)).join(',')).join('|');
    let index=lookup.get(key);
    if(index===undefined){index=unique.length;lookup.set(key,index);unique.push(i);}
    indices[i]=index;
   }
   const packed=new THREE.BufferGeometry();
   for(let j=0;j<entries.length;j++){
    const [name,attr]=entries[j],array=new Float32Array(unique.length*attr.itemSize);
    const bits=new Uint32Array(array.buffer);
    for(let i=0;i<unique.length;i++){
     const start=unique[i]*attr.itemSize;
     bits.set(views[j].subarray(start,start+attr.itemSize),i*attr.itemSize);
    }
    packed.setAttribute(name,new THREE.BufferAttribute(array,attr.itemSize,attr.normalized));
   }
   packed.setIndex(new THREE.BufferAttribute(indices,1));
   packed.boundingSphere=source.boundingSphere.clone();
   // This CPU-only template never enters a scene or shares its buffers.
   source.dispose();
   packedCanopyTemplate=packed;
  }
 }
 return packedCanopyTemplate.clone();
}
// Original root-flared bark silhouette on the existing mapped trunk only.
// High/Ultra reuse the same single instanced draw; mobile and lower tiers
// retain the bit-identical cylinder. Local Y stays within the old envelope.
export function makeTreeTrunk(quality='medium',lowPower=false){
 if(lowPower||!['high','ultra'].includes(quality))return new THREE.CylinderGeometry(.13,.21,1,6);
 const profile=[[0,-.5],[.29,-.5],[.205,-.39],[.178,-.16],[.15,.22],[.13,.5],[0,.5]];
 const geometry=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),6);
 const pos=geometry.getAttribute('position'),colors=new Float32Array(pos.count*3);
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i);
  const angle=Math.atan2(z,x),tone=.89+.065*Math.cos(angle*3)+.025*Math.cos(y*11);
  colors.set([tone,tone*.98,tone*.94],i*3);
 }
 geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
 geometry.computeBoundingBox();geometry.computeBoundingSphere();
 return geometry;
}
// Original repeating bark colour grain for the existing Plovdiv tree trunks.
// Periodic circumferential ridges with gentle longitudinal variation; not
// surveyed species/material. One shared 64 KiB map, no new vertices or draws.
let plovdivBarkMap;
function plovdivTreeBarkMap(){
 if(plovdivBarkMap)return plovdivBarkMap;
 const size=128,tau=2*Math.PI,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size,v=(y+.5)/size;
  const bend=.18*Math.sin(tau*2*v)+.07*Math.sin(tau*(3*v+u*5));
  const ridge=.5+.5*Math.cos(tau*(16*u+bend));
  const grain=.5+.5*Math.sin(tau*(29*u+.12*Math.cos(tau*3*v)));
  const shade=Math.round(205+36*Math.pow(ridge,1.8)+14*grain),i=4*(y*size+x);
  data[i]=data[i+1]=data[i+2]=shade;data[i+3]=255;
 }
 const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
 texture.colorSpace=THREE.NoColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;
 texture.anisotropy=4;texture.needsUpdate=true;texture.userData.sharedSofiaTexture=true;
 plovdivBarkMap=texture;return texture;
}
// Original small-scale leaf-cluster grain on the existing crown UVs.
// Periodic, deterministic two-dimensional fields; no species identification,
// transparency, changed silhouette, or per-tree texture allocations.
let plovdivCanopyMap;
function plovdivTreeCanopyMap(){
 if(plovdivCanopyMap)return plovdivCanopyMap;
 const size=128,tau=2*Math.PI,data=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size,v=(y+.5)/size;
  const warp=.19*Math.sin(tau*(3*u+2*v));
  const cluster=.5+.5*Math.cos(tau*(9*u+7*v+warp))*Math.sin(tau*(7*u-8*v));
  const leaves=.5+.5*Math.sin(tau*(23*u-17*v+.13*Math.cos(tau*5*v)))*Math.cos(tau*(14*u+26*v));
  const fine=.5+.5*Math.sin(tau*(43*u+35*v));
  const shade=Math.round(205+32*Math.pow(cluster,.8)+13*leaves+5*fine),i=4*(y*size+x);
  data[i]=data[i+1]=data[i+2]=shade;data[i+3]=255;
 }
 const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
 texture.colorSpace=THREE.NoColorSpace;texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.generateMipmaps=true;
 texture.anisotropy=4;texture.needsUpdate=true;texture.userData.sharedSofiaTexture=true;
 plovdivCanopyMap=texture;return texture;
}
// Compact only complete, bit-identical Float32 tuples of static visual
// triangles, AFTER the existing attributes (including any normals and UVs)
// have been produced. No positional tolerance or triangle reordering.
// The cap bounds the temporary CPU map for unusually complex polygons.
export function packExactStaticTriangles(geometry){
 const entries=Object.entries(geometry.attributes);
 const count=geometry.getAttribute('position')?.count||0;
 if(geometry.index||geometry.groups.length||geometry.boundsTree||
    Object.keys(geometry.morphAttributes).length||geometry.drawRange.start!==0||
    geometry.drawRange.count!==Infinity||count<3||count%3!==0||count>120000||
    entries.some(([,a])=>a.isInterleavedBufferAttribute||
      !(a.array instanceof Float32Array)||a.count!==count||
      a.usage!==THREE.StaticDrawUsage))return geometry;
 const views=entries.map(([,a])=>new Uint32Array(a.array.buffer,a.array.byteOffset,a.array.length));
 const stride=entries.reduce((n,[,a])=>n+a.itemSize,0),tuple=new Array(stride);
 const unique=[],lookup=new Map(),index32=new Uint32Array(count);
 for(let i=0;i<count;i++){
  let offset=0;
  for(let j=0;j<entries.length;j++){
   const size=entries[j][1].itemSize,start=i*size,view=views[j];
   for(let k=0;k<size;k++)tuple[offset++]=view[start+k];
  }
  const key=tuple.join(',');
  let index=lookup.get(key);
  if(index===undefined){index=unique.length;lookup.set(key,index);unique.push(i);}
  index32[i]=index;
 }
 const indexBytes=unique.length<=65536?2:4;
 // Do not increase the buffer payload for meshes with few/no duplicates.
 if(unique.length*stride*4+count*indexBytes>=count*stride*4)return geometry;
 const index=indexBytes===2?new Uint16Array(index32):index32;
 for(let j=0;j<entries.length;j++){
  const [name,attr]=entries[j],array=new Float32Array(unique.length*attr.itemSize);
  const bits=new Uint32Array(array.buffer),view=views[j];
  for(let i=0;i<unique.length;i++){
   const start=unique[i]*attr.itemSize;
   bits.set(view.subarray(start,start+attr.itemSize),i*attr.itemSize);
  }
  geometry.setAttribute(name,new THREE.BufferAttribute(array,attr.itemSize,attr.normalized));
 }
 geometry.setIndex(new THREE.BufferAttribute(index,1));
 return geometry;
}
// Original compact metal luminaire cap, colocated with the existing bulb.
// Pole transforms, lamp site IDs and light positions remain exactly the same.
// Append the cap to the indexed pole geometry so no extra instanced draw,
// light, shadow map, texture or outside asset is needed.
export function makeStreetLampPoleGeometry(quality='medium',lowPower=false){
 const pole=new THREE.CylinderGeometry(.065,.11,1,7);
 if(lowPower||!['high','ultra'].includes(quality))return pole;
 const housing=new THREE.CylinderGeometry(.13,.25,.03,7);
 // The pole is already scaled to its existing approximate site height.
 // The lower cap edge is above the bulb center; the lower lens stays visible.
 housing.translate(0,.522,0);
 const combined=new THREE.BufferGeometry();
 for(const name of ['position','normal','uv']){
  const a=pole.attributes[name],b=housing.attributes[name];
  const array=new Float32Array(a.array.length+b.array.length);
  array.set(a.array);array.set(b.array,a.array.length);
  combined.setAttribute(name,new THREE.BufferAttribute(array,a.itemSize));
 }
 const index=new Uint16Array(pole.index.count+housing.index.count),offset=pole.attributes.position.count;
 index.set(pole.index.array);
 for(let i=0;i<housing.index.count;i++)index[pole.index.count+i]=housing.index.array[i]+offset;
 combined.setIndex(new THREE.BufferAttribute(index,1));
 // The instanced mesh uses one material, not CylinderGeometry's face groups.
 combined.computeBoundingBox();combined.computeBoundingSphere();
 pole.dispose();housing.dispose();
 return combined;
}
// A compact original ventilation housing fits in an inscribed circle of one
// existing flat-roof triangle. It is decorative, not a mapped rooftop object.
function roofVentAnchor(ring,faces){
 let best=null;
 for(const [ia,ib,ic] of faces){
  const a=ring[ia],b=ring[ib],c=ring[ic];
  const ab=a.distanceTo(b),bc=b.distanceTo(c),ca=c.distanceTo(a),p=ab+bc+ca;
  const radius=Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/p;
  if(!Number.isFinite(radius)||radius<1.6||(best&&radius<=best.radius))continue;
  best={x:(bc*a.x+ca*b.x+ab*c.x)/p,z:(bc*a.y+ca*b.y+ab*c.y)/p,radius};
 }
 return best;
}
function appendRoofVent(vertices,colors,normals,x,y,z){
 // Housing and raised cap: two closed boxes, both fit within 1.6 m radius.
 for(const [hx,hz,base,top,hex] of [[.85,.64,y,y+.72,0x737b80],[.97,.76,y+.72,y+.85,0xa0a8ab]]){
  const v=[[x-hx,base,z-hz],[x+hx,base,z-hz],[x+hx,base,z+hz],[x-hx,base,z+hz],
   [x-hx,top,z-hz],[x+hx,top,z-hz],[x+hx,top,z+hz],[x-hx,top,z+hz]];
  const faces=[[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]];
  const faceNormals=[[0,-1,0],[0,1,0],[0,0,-1],[1,0,0],[0,0,1],[-1,0,0]];
  for(const [i,[a,b,c,d]] of faces.entries()){
   const col=colorValue(hex);
   triangle(vertices,colors,v[a],v[b],v[c],col);
   triangle(vertices,colors,v[a],v[c],v[d],col);
   for(let j=0;j<6;j++)normals.push(...faceNormals[i]);
  }
 }
}
export function generateStreetFeatures(tile,surfaceHeight,{lowPower=false,quality='medium',city='sofia'}={}){
 const group=new THREE.Group(),data=tile?.streetscape;
 const packBuildings=!lowPower&&['high','ultra'].includes(quality);
 const plovdivDetail=packBuildings&&city==='plovdiv';
 if(!data||(!data.buildings?.length&&!data.trees?.length&&!data.lamps?.length))return group;
 group.name='REAL OSM STREETSCAPE / estimated heights where unavailable';
 const vertices=[],colors=[],uvs=[],roofVertices=[],roofColors=[],roofUVs=[],
  windows=[],windowColors=[],architecturalTrim=[],architecturalTrimColors=[],
  mullions=[],mullionColors=[],ventVertices=[],ventColors=[],ventNormals=[],
  plinths=[],plinthColors=[],sideFrames=[],sideFrameColors=[],floorBands=[],floorBandColors=[],smallWindows=[],smallWindowColors=[],
  tileCoords=tile.cell.split(':').map(Number),
  centerX=(tileCoords[0]+.5)*512,centerZ=(tileCoords[1]+.5)*512;
 const buildings=[...(data.buildings||[])].sort((a,b)=>{
  const center=shape=>shape.outline.reduce((v,p)=>[v[0]+p[0]/shape.outline.length,v[1]+p[1]/shape.outline.length],[0,0]);
  const aa=center(a),bb=center(b);
  return Math.hypot(aa[0]-centerX,aa[1]-centerZ)-Math.hypot(bb[0]-centerX,bb[1]-centerZ);
 }).slice(0,lowPower?160:quality==='ultra'?850:quality==='high'?650:380);
 for(const building of buildings){
  const outline=building.outline,height=building.height;
  if(!Array.isArray(outline)||outline.length<3||outline.length>400||
     !Number.isFinite(height)||height<2||height>250)continue;
  const base=surfaceBaseline(outline,surfaceHeight);
  if(!Number.isFinite(base))continue;
  const idHash=featureId(building.id),top=base+height;
  const roofGeometryPlan=roofPlan(outline,base,height,building.roof);
  const style=plovdivDetail?plovdivFacadeStyle(building.kind):null;
  const fallback=style?style.palette[idHash%style.palette.length]:FACADES[idHash%FACADES.length];
  const palette=buildingColors(building,fallback,
    ROOFS[(idHash>>>4)%ROOFS.length]);
  const facade=colorValue(palette.facade);
  const roof=colorValue(palette.roof);
  // Individual window geometry is cosmetic, not a reconstruction of actual
  // window positions; the OSM polygon itself is the authenticated geometry.
  const signedArea=outline.reduce((sum,p,i)=>{
   const next=outline[(i+1)%outline.length];return sum+p[0]*next[1]-next[0]*p[1];
  },0);
  // One merged mesh per facade and one roof mesh per OSM cell, not per building.
  for(let i=0;i<outline.length;i++){
   const a=outline[i],b=outline[(i+1)%outline.length];
   if(!a?.every(Number.isFinite)||!b?.every(Number.isFinite))continue;
   const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(len<.05)continue;
   const shade=.86+Math.abs(b[0]-a[0])/Math.max(1,Math.hypot(b[0]-a[0],b[1]-a[1]))*.13;
   const wall=facade.map(c=>c*shade);
   const hA=roofGeometryPlan.wallTops[i]??top,
     hB=roofGeometryPlan.wallTops[(i+1)%outline.length]??top;
   const p=[a[0],base,a[1]],q=[b[0],base,b[1]],r=[b[0],hB,b[1]],s=[a[0],hA,a[1]];
   triangle(vertices,colors,p,q,r,wall);
   triangle(vertices,colors,p,r,s,wall);
   const wallU=len/4.5,lo=base/3.2,hiA=hA/3.2,hiB=hB/3.2;
   uvs.push(0,lo,wallU,lo,wallU,hiB,0,lo,wallU,hiB,0,hiA);
   // Recessed-looking decorative roofline edge uses ONLY existing OSM corners;
   // it is a visual approximation, never a surveyed cornice measurement.
   if(!lowPower&&['high','ultra'].includes(quality)&&architecturalTrim.length<48000){
    const outward=(signedArea>=0?1:-1)*.15/len;
    const ox=(b[1]-a[1])*outward,oz=-(b[0]-a[0])*outward;
    const col=colorValue(style?.trim??0xa6a7a5);
    const c0=[a[0]+ox,hA-.4,a[1]+oz],c1=[b[0]+ox,hB-.4,b[1]+oz],
      c2=[b[0]+ox,hB-.12,b[1]+oz],c3=[a[0]+ox,hA-.12,a[1]+oz];
    triangle(architecturalTrim,architecturalTrimColors,c0,c1,c2,col);
    triangle(architecturalTrim,architecturalTrimColors,c0,c2,c3,col);
   }
   // Low relief stone-like plinths on existing edges only. Original
   // decorative approximation, capped separately from legacy trim.
   if(style&&len>=2&&Math.min(hA,hB)-base>=2.4&&plinths.length<120*18){
    const n=(signedArea>=0?1:-1)*.025/len,ox=(b[1]-a[1])*n,oz=-(b[0]-a[0])*n;
    const y0=base+.12,y1=base+.66;
    const col=colorValue(style.base);
    const a0=[a[0]+ox,y0,a[1]+oz],b0=[b[0]+ox,y0,b[1]+oz],
     b1=[b[0]+ox,y1,b[1]+oz],a1=[a[0]+ox,y1,a[1]+oz];
    triangle(plinths,plinthColors,a0,b0,b1,col);
    triangle(plinths,plinthColors,a0,b1,a1,col);
   }
   // Architectural floor bands break up the continuous extruded facade
   // on explicitly tagged apartment and retail/commercial buildings.
   // Separate 80-quad budget; no added wall or roof footprint.
   if((style===PLOVDIV_STYLES.apartment||style===PLOVDIV_STYLES.commercial)&&len>=4){
    const n=(signedArea>=0?1:-1)*.04/len,ox=(b[1]-a[1])*n,oz=-(b[0]-a[0])*n;
    for(let row=1;row<=7&&floorBands.length<80*18;row++){
     const y0=base+row*3.1+.19,y1=y0+.19;
     if(y1>=Math.min(hA,hB)-.6)break;
     const c=colorValue(style.trim,.84);
     const a0=[a[0]+ox,y0,a[1]+oz],b0=[b[0]+ox,y0,b[1]+oz],
      b1=[b[0]+ox,y1,b[1]+oz],a1=[a[0]+ox,y1,a[1]+oz];
     triangle(floorBands,floorBandColors,a0,b0,b1,c);
     triangle(floorBands,floorBandColors,a0,b1,a1,c);
    }
   }
   // Add modest ground-floor windows only to explicitly tagged short
   // houses, without consuming the existing window budget/order.
   if(style===PLOVDIV_STYLES.house&&height>=3.3&&height<7&&len>=3.2){
    const n=(signedArea>=0?1:-1)*.055/len,nx=(b[1]-a[1])*n,nz=-(b[0]-a[0])*n;
    const cols=Math.min(5,Math.floor(len/3.2));
    for(let col=0;col<cols&&smallWindows.length<100*18;col++){
     const t=(col+.5)/cols,reach=.55/len,y0=base+1.1,y1=Math.min(hA,hB,base+2.35)-.35;
     if(y1-y0<.5)continue;
     const x0=a[0]+(b[0]-a[0])*(t-reach)+nx,z0=a[1]+(b[1]-a[1])*(t-reach)+nz;
     const x1=a[0]+(b[0]-a[0])*(t+reach)+nx,z1=a[1]+(b[1]-a[1])*(t+reach)+nz;
     const c=colorValue(style.glass);
     triangle(smallWindows,smallWindowColors,[x0,y0,z0],[x1,y0,z1],[x1,y1,z1],c);
     triangle(smallWindows,smallWindowColors,[x0,y0,z0],[x1,y1,z1],[x0,y1,z0],c);
    }
   }
   // A few batched facade details avoid hundreds of separate draw calls.
   // Their spacing is deliberately approximate when OSM has no facade data.
   if(windows.length<(lowPower?320:1000)*18&&height>=7){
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
      const bottom=base+1.45+row*3.1,
       upper=Math.min(Math.min(hA,hB)-.6,bottom+1.35);
      if(upper<=bottom)continue;
      const glass=(idHash+row*7+col*13)%9===0?colorValue(0xa88b51):
        colorValue(style?.glass??0x435b6c);
      triangle(windows,windowColors,[x0,bottom,z0],[x1,bottom,z1],[x1,upper,z1],glass);
      triangle(windows,windowColors,[x0,bottom,z0],[x1,upper,z1],[x0,upper,z0],glass);
      // A bounded original frame detail occupies the middle of existing panes.
      // Same batched trim mesh: no new draw, material, texture or facade anchor.
      if(packBuildings&&mullions.length<300*18&&upper-bottom>.3){
       const cx=(x0+x1)*.5+nx*.65,cz=(z0+z1)*.5+nz*.65;
       const width=Math.hypot(x1-x0,z1-z0),half=Math.min(.045,width*.07);
       const dx=(x1-x0)*half/width,dz=(z1-z0)*half/width;
       const a0=[cx-dx,bottom,cz-dz],b0=[cx+dx,bottom,cz+dz],
        b1=[cx+dx,upper,cz+dz],a1=[cx-dx,upper,cz-dz];
       const frame=colorValue(style?.trim??0x9ca5ad);
       triangle(mullions,mullionColors,a0,b0,b1,frame);
       triangle(mullions,mullionColors,a0,b1,a1,frame);
      }
      // Narrow side frames inside existing glazing widths. Reuse the
      // existing trim batch and never move the original window vertices.
      if(style&&sideFrames.length<60*36&&upper-bottom>.45){
       const width=Math.hypot(x1-x0,z1-z0),fraction=Math.min(.09,.065/width);
       const ox=nx*.68,oz=nz*.68,c=colorValue(style.trim);
       for(const [t0,t1] of [[0,fraction],[1-fraction,1]]){
        const ax=x0+(x1-x0)*t0+ox,az=z0+(z1-z0)*t0+oz,
         bx=x0+(x1-x0)*t1+ox,bz=z0+(z1-z0)*t1+oz;
        triangle(sideFrames,sideFrameColors,[ax,bottom,az],[bx,bottom,bz],[bx,upper,bz],c);
        triangle(sideFrames,sideFrameColors,[ax,bottom,az],[bx,upper,bz],[ax,upper,az],c);
       }
      }
      // Architectural window sill & lintel only on high/ultra, strictly
      // visual detailing of the same authenticated OSM facade footprint.
      if(!lowPower&&['high','ultra'].includes(quality)&&architecturalTrim.length<30000){
       const nx2=nx*1.6,nz2=nz*1.6;
       const x0f=x0+nx2,z0f=z0+nz2,x1f=x1+nx2,z1f=z1+nz2;
       const trimColor=colorValue(style?.trim??0xa6a7a5);
       for(const y of [bottom-.13,upper+.12]){
        const v0=[x0f,y,z0f],v1=[x1f,y,z1f],
         v2=[x1f,y+.095,z1f],v3=[x0f,y+.095,z0f];
        triangle(architecturalTrim,architecturalTrimColors,v0,v1,v2,trimColor);
        triangle(architecturalTrim,architecturalTrimColors,v0,v2,v3,trimColor);
       }
      }
     }
    }
   }
  }
  const addRoofTriangle=(a,b,c)=>{
   triangle(roofVertices,roofColors,a,b,c,roof);
   roofUVs.push(a[0]/9,a[2]/9,b[0]/9,b[2]/9,c[0]/9,c[2]/9);
  };
  if(roofGeometryPlan.shape!=='flat'){
   for(const [a,b,c] of roofGeometryPlan.faces)addRoofTriangle(a,b,c);
   for(const [a,b,c] of roofGeometryPlan.gables){
    triangle(vertices,colors,a,b,c,facade);
    uvs.push(a[0]/4,a[1]/3.2,b[0]/4,b[1]/3.2,c[0]/4,c[1]/3.2);
   }
  }else try{
   const ring=outline.map(([x,z])=>new THREE.Vector2(x,z));
   const roofFaces=THREE.ShapeUtils.triangulateShape(ring,[]);
   for(const [a,b,c] of roofFaces){
    addRoofTriangle([ring[a].x,top,ring[a].y],
      [ring[c].x,top,ring[c].y],[ring[b].x,top,ring[b].y]);
   }
   if(packBuildings&&ventVertices.length<64*24*9&&height>=7){
    const anchor=roofVentAnchor(ring,roofFaces);
    if(anchor)appendRoofVent(ventVertices,ventColors,ventNormals,anchor.x,top,anchor.z);
   }
  }catch{ /* Invalid OSM polygon cannot be invented or autocorrected. */ }
 }
 if(vertices.length){
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.computeVertexNormals();
  if(packBuildings)packExactStaticTriangles(geometry);
  const mesh=new THREE.Mesh(geometry,facadeMaterial(quality));
  mesh.receiveShadow=true;mesh.castShadow=!lowPower&&['high','ultra'].includes(quality);
  mesh.name='OSM building footprints';
  group.add(mesh);
 }
 if(roofVertices.length){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(roofVertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(roofColors,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(roofUVs,2));
  geo.computeVertexNormals();
  if(packBuildings)packExactStaticTriangles(geo);
  const roofMesh=new THREE.Mesh(geo,roofMaterial(quality));
  roofMesh.name='OSM footprint derived roof polygons / heights approximate';
  roofMesh.castShadow=!lowPower&&['high','ultra'].includes(quality);
  roofMesh.receiveShadow=true;
  group.add(roofMesh);
 }
 if(ventVertices.length){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(ventVertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(ventColors,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(ventNormals,3));
  if(packBuildings)packExactStaticTriangles(geo);
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72,metalness:.18}));
  mesh.name='Original approximate flat roof ventilation housings';
  mesh.receiveShadow=true;
  group.add(mesh);
 }
 // Append separately so original cornice/sill budget and order are unchanged.
 architecturalTrim.push(...mullions,...plinths,...sideFrames,...floorBands);
 architecturalTrimColors.push(...mullionColors,...plinthColors,...sideFrameColors,...floorBandColors);
 windows.push(...smallWindows);windowColors.push(...smallWindowColors);
 if(architecturalTrim.length){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(architecturalTrim,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(architecturalTrimColors,3));
  geo.computeVertexNormals();
  if(packBuildings)packExactStaticTriangles(geo);
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,roughness:.89,metalness:.01
  }));
  mesh.name='Approximate architectural lintels and window sills';group.add(mesh);
 }
 if(windows.length){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(windows,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(windowColors,3));
  if(packBuildings)packExactStaticTriangles(geo);
  const windowMesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,roughness:plovdivDetail?.32:.23,metalness:plovdivDetail?.08:.24,
    emissive:0x253447,emissiveIntensity:.28
  }));
  windowMesh.userData.osmWindowGlass=true;
  windowMesh.name='OSM wall approximate window panes';
  group.add(windowMesh);
 }
 // Tree positions are OSM natural=tree nodes. Crown silhouette, dimensions
 // and species are purely visual. Two instanced draws avoid thousands of meshes.
 const treeEntries=(data.trees||[]).slice(0,lowPower?160:quality==='ultra'?550:400)
   .map(item=>{
    const [x,z]=item.position||[],base=surfaceHeight(x,z);
    return {item,x,z,base};
   }).filter(p=>[p.x,p.z,p.base].every(Number.isFinite));
 if(treeEntries.length){
  const detailCanopy=!lowPower&&['high','ultra'].includes(quality);
  const canopyGeometry=detailCanopy?makeIndexedTreeCanopy():makeTreeCanopy(quality,lowPower);
  const woodGeometry=makeTreeTrunk(quality,lowPower);
  const leafMaterial=new THREE.MeshStandardMaterial({
   color:0xffffff,roughness:.96,vertexColors:detailCanopy,
   flatShading:!detailCanopy&&quality!=='ultra',side:THREE.FrontSide
  });
  const woodMaterial=new THREE.MeshStandardMaterial({color:0x5c4a3b,roughness:1,vertexColors:detailCanopy});
  if(plovdivDetail){
   woodMaterial.map=plovdivTreeBarkMap();leafMaterial.map=plovdivTreeCanopyMap();
  }
  const crown=new THREE.InstancedMesh(canopyGeometry,leafMaterial,treeEntries.length);
  const wood=new THREE.InstancedMesh(woodGeometry,woodMaterial,treeEntries.length);
  crown.name='OSM-mapped tree crowns / visual approximations';
  wood.name='OSM-mapped tree trunks / visual approximations';
  const pivot=new THREE.Object3D();
  for(let i=0;i<treeEntries.length;i++){
   const {item,x,z,base}=treeEntries[i];
   const hash=featureId(item.id);
   const h=5.1+(hash%38)/10,radius=1.4+(hash%19)*.055;
   pivot.position.set(x,base+h*.68,z);
   pivot.rotation.set(0,(hash%360)*Math.PI/180,0);
   pivot.scale.set(radius,h*.35,radius);
   pivot.updateMatrix();crown.setMatrixAt(i,pivot.matrix);
   const green=new THREE.Color([0x395d30,0x426b3b,0x577545,0x4c6b39,0x426c49][hash%5]);
   crown.setColorAt(i,green);
   pivot.rotation.set(0,0,0);
   pivot.position.set(x,base+h*.29,z);
   pivot.scale.set(1,h*.58,1);
   pivot.updateMatrix();wood.setMatrixAt(i,pivot.matrix);
  }
  crown.instanceMatrix.needsUpdate=true;
  wood.instanceMatrix.needsUpdate=true;
  crown.castShadow=!lowPower&&['high','ultra'].includes(quality);
  wood.castShadow=false;group.add(crown,wood);
 }
 // Only OSM highway=street_lamp positions. Pole height and fixture design
 // are decorative approximations; no invented light locations.
 const lampEntries=(data.lamps||[]).slice(0,lowPower?45:quality==='ultra'?210:115)
  .map(item=>{
   const [x,z]=item.position||[],base=surfaceHeight(x,z);
   return {item,x,z,base};
  }).filter(v=>[v.x,v.z,v.base].every(Number.isFinite));
 if(lampEntries.length){
  const pole=new THREE.InstancedMesh(
   makeStreetLampPoleGeometry(quality,lowPower),
   new THREE.MeshStandardMaterial({color:0x777e83,metalness:.8,roughness:.48}),
   lampEntries.length);
  // Reuse exactly matching position/normal/UV tuples on desktop only.
  // Same ordered bulb triangles, emission, anchors and instanced draw.
  const bulbGeometry=new THREE.IcosahedronGeometry(.2,1);
  if(!lowPower&&['high','ultra'].includes(quality))packExactStaticTriangles(bulbGeometry);
  const bulbs=new THREE.InstancedMesh(
   bulbGeometry,
   new THREE.MeshStandardMaterial({
    color:0xffe7a4,emissive:0xffcd6e,emissiveIntensity:1.55,
    roughness:.37,metalness:.1
   }),lampEntries.length);
  pole.name='OSM-mapped street light poles / approximate fixtures';
  bulbs.name='OSM-mapped street lamps / approximate fixtures';
  const pivot=new THREE.Object3D();
  for(let i=0;i<lampEntries.length;i++){
   const {x,z,base,item}=lampEntries[i],h=4.5+(featureId(item.id)%10)*.15;
   pivot.rotation.set(0,0,0);pivot.position.set(x,base+h/2,z);
   pivot.scale.set(1,h,1);pivot.updateMatrix();pole.setMatrixAt(i,pivot.matrix);
   pivot.position.set(x,base+h,z);
   pivot.scale.set(1,1,1);pivot.updateMatrix();bulbs.setMatrixAt(i,pivot.matrix);
  }
  pole.instanceMatrix.needsUpdate=true;bulbs.instanceMatrix.needsUpdate=true;
  bulbs.userData.osmStreetLamp=true;
  // Positions correspond to mapped OSM lamp nodes; the post height is a
  // visual approximation and must never be treated as surveyed infrastructure.
  group.userData.osmLampSites=lampEntries.map(({x,z,base,item})=>({
    id:item.id,x,y:base+4.5+(featureId(item.id)%10)*.15,z
  }));
  group.add(pole,bulbs);
  // Graphics 4.2 / 5.3: single instanced warm halo for OSM-verified lamps.
  // Hardware-safe: no additional point lights or shadow maps. High/Ultra only.
  if(!lowPower&&['high','ultra'].includes(quality)){
   const count=Math.min(lampEntries.length,quality==='ultra'?96:48);
   const halos=new THREE.InstancedMesh(
     new THREE.IcosahedronGeometry(.53,0),
     new THREE.MeshBasicMaterial({color:0xffd49b,transparent:true,
       opacity:0,depthWrite:false,blending:THREE.AdditiveBlending}),
     count);
   halos.name='OSM-mapped city night halos / approximate light spread';
   halos.userData.dyrakLampHalo=true;
   halos.visible=false;halos.frustumCulled=true;
   for(let i=0;i<count;i++){
    const {x,z,base,item}=lampEntries[i],h=4.5+(featureId(item.id)%10)*.15;
    pivot.position.set(x,base+h,z);
    pivot.scale.set(1,1,1);pivot.updateMatrix();
    halos.setMatrixAt(i,pivot.matrix);
   }
   halos.instanceMatrix.needsUpdate=true;
   halos.computeBoundingSphere();
   group.add(halos);
  }
 }
 return group;
}
