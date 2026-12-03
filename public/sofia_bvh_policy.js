/* Conservative policy for optional client-side BVH camera obstruction queries.
 * Server collisions remain authoritative, and city geodata is untouched.
 */
export function shouldIndexOsmMesh({quality='medium',mobile=false,triangles=0,limit=0}={}){
 return !mobile && ['high','ultra'].includes(quality) &&
  Number.isInteger(triangles)&&triangles>=250&&triangles<=40000&&
  Number.isInteger(limit)&&limit>0;
}
export function cameraClearance(hitDistance,length,margin=.7){
 if(!Number.isFinite(length)||length<=0)return null;
 if(!Number.isFinite(hitDistance)||hitDistance<0||hitDistance>=length)return null;
 return Math.min(length,Math.max(1.7,hitDistance-margin));
}
