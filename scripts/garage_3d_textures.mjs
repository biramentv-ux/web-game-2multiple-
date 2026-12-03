/* Original deterministic baked PBR textures. Responsive LOD: 128px low,
 * 1K/512 high and 2K/1K ultra. Generated entirely on local machine.
 * PNG RGBA, correct glTF color-space assignments via material binding. */
import {deflateSync} from 'node:zlib';
const CRC=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let i=0;i<8;i++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);CRC[n]=c>>>0;}
function crc32(buf){let c=0xffffffff;for(const b of buf)c=CRC[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function BE(n){const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;}
function chunk(name,data){
 const tag=Buffer.from(name,'ascii');return Buffer.concat([BE(data.length),tag,data,BE(crc32(Buffer.concat([tag,data])))]);
}
export function encodePngRGBA(width,height,pixel){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<4||height<4||width>2048||height>2048)
  throw Error('PBR texture exceeds 2048px');
 const row=width*4+1,raw=Buffer.alloc(row*height);
 for(let y=0;y<height;y++){
  const start=y*row;raw[start]=0;
  for(let x=0;x<width;x++){
   const rgba=pixel(x,y);
   if(!Array.isArray(rgba)||rgba.length!==4)throw Error('RGBA pixel invalid');
   const p=start+1+x*4;
   for(let c=0;c<4;c++){
    const v=rgba[c];
    if(!Number.isInteger(v)||v<0||v>255)throw Error('Pixel out of bounds');
    raw[p+c]=v;
   }
  }
 }
 const ihdr=Buffer.concat([BE(width),BE(height),Buffer.from([8,6,0,0,0])]);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),
    chunk('IDAT',deflateSync(raw,{level:7})),chunk('IEND',Buffer.alloc(0))]);
}
const fract=x=>x-Math.floor(x);
const rand=(x,y,seed)=>fract(Math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453);
const clamp=n=>Math.max(0,Math.min(255,Math.round(n)));
export const PBR_LODS=Object.freeze({
 low:Object.freeze({paintAlbedo:128,metallicRoughness:128}),
 high:Object.freeze({paintAlbedo:1024,metallicRoughness:1024,paintNormal:512,carbonWeave:512}),
 ultra:Object.freeze({paintAlbedo:2048,metallicRoughness:2048,paintNormal:1024,carbonWeave:1024})
});
export function pbrTextureResolution(lod,name){
 const dim=PBR_LODS[lod]?.[name];
 if(!dim)throw Error('Unknown PBR texture LOD/name');
 return dim;
}
export function makeCarPbrMaps(id,lod){
 if(!['street-fox','iron-v8','aero-r'].includes(id)||!PBR_LODS[lod])
  throw Error('Unsupported PBR asset');
 const seed={'street-fox':11,'iron-v8':23,'aero-r':37}[id];
 const maps={};
 // The deterministic 16x3 microflake tile is within a 32KiB Deflate window,
 // even for 2K rows. This preserves realistic high resolution without huge files.
 const tile=new Float32Array(16*3);
 for(let i=0;i<tile.length;i++)tile[i]=rand(i%16,Math.floor(i/16),seed);
 const flake=(x,y)=>tile[(y%3)*16+(x%16)];
 const width=pbrTextureResolution(lod,'paintAlbedo');
 maps.paintAlbedo=encodePngRGBA(width,width,(x,y)=>{
  const glint=flake(x,y);
  const c=glint>.976?12:glint>.91?6:0;
  const gradient=Math.round(2*Math.sin(x/80+y/160));
  const k=clamp(238+c+gradient);
  return [k,k,clamp(k+2),255];
 });
 const ormSize=pbrTextureResolution(lod,'metallicRoughness');
 maps.metallicRoughness=encodePngRGBA(ormSize,ormSize,(x,y)=>{
  const grain=flake(x,y);
  // R AO, G roughness, B metalness; encoded as linear data by glTF.
  return [255,clamp(66+grain*18+2*Math.sin(x/55+y/70)),clamp(204+grain*13),255];
 });
 if(lod!=='low'){
  const normalSize=pbrTextureResolution(lod,'paintNormal');
  maps.paintNormal=encodePngRGBA(normalSize,normalSize,(x,y)=>{
   const n=flake(x,y),m=flake(x+7,y+1);
   return [clamp(128+(n-.5)*8),clamp(128+(m-.5)*8),255,255];
  });
  const carbonSize=pbrTextureResolution(lod,'carbonWeave');
  maps.carbonWeave=encodePngRGBA(carbonSize,carbonSize,(x,y)=>{
   const basket=(((x>>2)+(y>>2))&1)?17:0;
   const thread=(x%8===0||y%8===0)?-8:0;
   const shade=clamp(71+basket+thread);
   return [shade,shade+1,clamp(shade+3),255];
  });
 }
 return maps;
}
