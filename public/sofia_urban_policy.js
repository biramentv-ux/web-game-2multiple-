/* Visual-only optional urban asset policy for real OSM cells.
 * Source OSM positions are authentic; 3D models and their dimensions are
 * artistic approximations. No effect on physics or authoritative topology.
 */
export const URBAN_MAX_GLB_BYTES=2*1024*1024;
export const URBAN_MAX_TRIANGLES=12000;
const SAFE_SOURCE=/^\/assets\/urban\/[a-z0-9][a-z0-9_-]{0,62}\.glb$/;
const SAFE_ID=/^[a-z][a-z0-9_-]{1,39}$/;

export function validateUrbanManifest(manifest){
  if(!manifest||manifest.version!==1||!Array.isArray(manifest.assets)||
    manifest.assets.length>4)throw new Error('Invalid urban pack manifest.');
  const ids=new Set();
  return manifest.assets.map(asset=>{
    if(!asset||!SAFE_ID.test(asset.id)||ids.has(asset.id)||
      !['tree','lamp'].includes(asset.kind)||
      !SAFE_SOURCE.test(asset.src)||asset.license!=='CC0-1.0'||
      typeof asset.author!=='string'||asset.author.trim().length<2||
      asset.author.length>120||typeof asset.origin!=='string'||
      !/^https:\/\//.test(asset.origin)||asset.origin.length>350)
      throw new Error('Unapproved urban model entry.');
    ids.add(asset.id);
    return Object.freeze({
      id:asset.id,kind:asset.kind,src:asset.src,
      author:asset.author.trim(),origin:asset.origin,license:'CC0-1.0'
    });
  });
}
function stableHash(id){
 let h=2166136261;
 for(const c of String(id))h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;
 return h;
}
export function urbanPlacements(tile,kind,quality='medium'){
  const limit=quality==='ultra'?7:quality==='high'?4:0;
  if(!limit||!['tree','lamp'].includes(kind))return [];
  const entries=tile?.streetscape?.[kind==='tree'?'trees':'lamps'];
  if(!Array.isArray(entries))return [];
  const [ix,iz]=String(tile.cell||'').split(':').map(Number);
  if(!Number.isInteger(ix)||!Number.isInteger(iz))return [];
  const result=[];
  // Deterministic sparse decorations only on explicitly mapped OSM points.
  // Never synthesize coordinates or use motor-road edges for prop placement.
  const sorted=[...entries].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  for(const entry of sorted){
    const point=entry?.position;
    if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite))continue;
    const [x,z]=point;
    if(x<ix*512||x>=(ix+1)*512||z<iz*512||z>=(iz+1)*512)continue;
    if(stableHash(entry.id)%9!==0)continue;
    result.push({id:String(entry.id),x,z});
    if(result.length>=limit)break;
  }
  return result;
}
export function cityDetailPolicy(quality='medium',distance=0,p95=null){
  const q=['low','medium','high','ultra'].includes(quality)?quality:'medium';
  const pressure=Number.isFinite(p95)&&p95>(q==='ultra'?20:24);
  const windowRadius=q==='low'?0:q==='medium'?360:q==='high'?650:850;
  const trimRadius=q==='ultra'?680:q==='high'?400:0;
  const scale=pressure?.6:1;
  const d=Number.isFinite(distance)?Math.max(0,distance):Infinity;
  return {windows:windowRadius>0&&d<=windowRadius*scale,
    trim:trimRadius>0&&d<=trimRadius*scale,
    urban:!pressure&&['high','ultra'].includes(q)&&d<=(q==='ultra'?560:340)};
}
