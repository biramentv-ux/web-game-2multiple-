/* First-party procedural, deterministic 2D PBR texture maps stored inside GLB.
 * No cloud/API, image libraries, external URLs, copyrighted brands or photo assets.
 * PNG images contain linear ORM and normal values and sRGB albedo/carbon values. */
import {deflateSync} from 'node:zlib';
const crcTable=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);crcTable[n]=c>>>0;}
function crc32(buf){let c=0xffffffff;for(const b of buf)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
const BE=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;};
function chunk(name,data){
 const tag=Buffer.from(name,'ascii');return Buffer.concat([BE(data.length),tag,data,BE(crc32(Buffer.concat([tag,data])))]);
}
export function encodePngRGBA(width,height,pixel){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<4||height<4||width>512||height>512)
  throw Error('PBR texture exceeds 512x512 budget');
 const row=width*4+1,raw=Buffer.alloc(row*height);
 for(let y=0;y<height;y++){
  const start=y*row;raw[start]=0;
  for(let x=0;x<width;x++){
   const rgba=pixel(x,y);if(!Array.isArray(rgba)||rgba.length!==4)throw Error('RGBA pixel invalid');
   const p=start+1+x*4;
   for(let c=0;c<4;c++){const value=rgba[c];if(!Number.isInteger(value)||value<0||value>255)throw Error('Pixel out of bounds');raw[p+c]=value;}
  }
 }
 const ihdr=Buffer.concat([BE(width),BE(height),Buffer.from([8,6,0,0,0])]);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),
    chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
const fract=x=>x-Math.floor(x);
const rand=(x,y,seed)=>fract(Math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453);
const clamp=n=>Math.max(0,Math.min(255,Math.round(n)));
export function makeCarPbrMaps(id,lod){
 if(!['street-fox','iron-v8','aero-r'].includes(id)||!['low','high'].includes(lod))
  throw Error('Unsupported PBR asset');
 const width=lod==='high'?512:128;
 const seed={'street-fox':11,'iron-v8':23,'aero-r':37}[id];
 const dim=lod==='high'?512:128;
 // Soft pearlescent finish: repeated deterministic microflakes, not uncompressible random pixels.
 const albedo=encodePngRGBA(dim,dim,(x,y)=>{
  const fleck=rand(x%48,y%48,seed);
  const sparkle=fleck>.970?19:fleck>.900?8:0;
  const panel=3*Math.sin((x+y*1.3)/35);
  const k=clamp(235+sparkle+panel);
  return [k,k,clamp(k+2),255];
 });
 const orm=encodePngRGBA(dim,dim,(x,y)=>{
  const grain=rand(x%32,y%32,seed+7);
  const phase=2*Math.sin(x/39+y/41);
  // R occlusion (white), G perceptual roughness, B metalness.
  return [255,clamp(73+grain*14+phase),clamp(185+grain*20),255];
 });
 const maps={paintAlbedo:albedo,metallicRoughness:orm};
 if(lod==='high'){
  maps.paintNormal=encodePngRGBA(width,width,(x,y)=>{
   const n=rand(x%24,y%24,seed+17),m=rand((x+5)%24,(y+9)%24,seed+29);
   return [clamp(128+(n-.5)*8),clamp(128+(m-.5)*8),255,255];
  });
  maps.carbonWeave=encodePngRGBA(width,width,(x,y)=>{
   const strand=((x>>2)+(y>>2))&1,twist=(x%8===0||y%8===0)?-8:0;
   const shade=clamp(73+strand*25+twist);
   return [shade,shade+1,clamp(shade+3),255];
  });
 }
 return maps;
}
