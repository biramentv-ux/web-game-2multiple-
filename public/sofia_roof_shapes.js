/* Dyrak Racing: evidence-gated architectural roofs.
 * OSM roof:shape is source metadata, NOT a measured 3D scan.
 * Rectangular tagged gabled/shed only. All other shapes stay flat.
 * Heights may be estimates; no untagged silhouette is synthesized.
 */
export const SUPPORTED_ROOFS=['gabled','skillion'];
export function taggedRoof(tags={}){
 const shape=String(tags['roof:shape']||'').trim().toLowerCase();
 if(!SUPPORTED_ROOFS.includes(shape))return null;
 const raw=String(tags['roof:height']||'').trim();
 const height=/^\d{1,2}(?:\.\d{1,2})?(?:\s*m)?$/i.test(raw)?Number.parseFloat(raw):null;
 return {shape,height:Number.isFinite(height)&&height>=.3&&height<=15?height:null};
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const vec3=(p,y)=>[p[0],y,p[1]];
const tri=(a,b,c)=>[a,b,c];
export function roofPlan(outline,base,totalHeight,roof=null){
 const top=base+totalHeight;
 if(!roof||!SUPPORTED_ROOFS.includes(roof.shape)||!Array.isArray(outline)||outline.length!==4||
   !outline.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))||
   !Number.isFinite(totalHeight)||totalHeight<4){
  return {shape:'flat',wallTops:outline?.map(()=>top)||[],gables:[],faces:[]};
 }
 const lengths=outline.map((p,i)=>dist(p,outline[(i+1)%4]));
 const max=Math.max(...lengths),min=Math.min(...lengths);
 if(min<2||max>120||lengths.some((v,i)=>Math.abs(v-lengths[(i+2)%4])>Math.max(1.25,max*.18)))
  return {shape:'flat',wallTops:outline.map(()=>top),gables:[],faces:[]};
 for(let i=0;i<4;i++){
  const p=outline[(i+3)%4],q=outline[i],r=outline[(i+1)%4];
  const ax=q[0]-p[0],ay=q[1]-p[1],bx=r[0]-q[0],by=r[1]-q[1];
  if(Math.abs(ax*bx+ay*by)/(Math.hypot(ax,ay)*Math.hypot(bx,by))>.20)
   return {shape:'flat',wallTops:outline.map(()=>top),gables:[],faces:[]};
 }
 const rise=Math.min(totalHeight*.35,Math.max(.4,roof.height??Math.min(2.8,min*.26)));
 const eave=top-rise;
 if(roof.shape==='skillion'){
  const longAtEven=(lengths[0]+lengths[2])>=(lengths[1]+lengths[3]);
  const heights=longAtEven?[eave, eave,top,top]:[eave,top,top,eave];
  return {shape:'skillion',wallTops:heights,gables:[],
    faces:[tri(vec3(outline[0],heights[0]),vec3(outline[1],heights[1]),vec3(outline[2],heights[2])),
      tri(vec3(outline[0],heights[0]),vec3(outline[2],heights[2]),vec3(outline[3],heights[3]))]};
 }
 const longAtEven=(lengths[0]+lengths[2])>=(lengths[1]+lengths[3]);
 const a=outline,b=i=>vec3(outline[i],eave);
 const ridgeA=longAtEven?midpoint(a[3],a[0]):midpoint(a[0],a[1]);
 const ridgeB=longAtEven?midpoint(a[1],a[2]):midpoint(a[2],a[3]);
 const rA=vec3(ridgeA,top),rB=vec3(ridgeB,top);
 const faces=longAtEven?[
  tri(b(0),b(1),rB),tri(b(0),rB,rA),
  tri(rA,rB,b(2)),tri(rA,b(2),b(3))
 ]:[
  tri(b(1),b(2),rB),tri(b(1),rB,rA),
  tri(rA,rB,b(3)),tri(rA,b(3),b(0))
 ];
 const gables=longAtEven?[
  tri(b(3),b(0),rA),tri(b(1),b(2),rB)
 ]:[
  tri(b(0),b(1),rA),tri(b(2),b(3),rB)
 ];
 return {shape:'gabled',wallTops:outline.map(()=>eave),faces,gables};
}
