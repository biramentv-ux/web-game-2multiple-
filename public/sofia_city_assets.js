/* Optional CC0 local GLB visual overlays at authentic OSM tree/lamp nodes.
 * Deliberately separate from road physics, multiplayer and map topology.
 * No third-party CDN requests or implicit remote licensing assumptions.
 */
import * as THREE from '/vendor/three.module.js';
import {inspectGlb} from '/polyfork.js';
import {
  validateUrbanManifest,urbanPlacements,URBAN_MAX_GLB_BYTES,URBAN_MAX_TRIANGLES
} from '/sofia_urban_policy.js';

let packPromise=null;
const templates=new Map();
async function pack(){
  if(!packPromise)packPromise=fetch('/assets/urban/manifest.json',{
    credentials:'same-origin',cache:'force-cache'
  }).then(response=>{
    if(!response.ok)throw new Error('Urban asset manifest is not available');
    return response.json();
  }).then(validateUrbanManifest).catch(error=>{
    console.warn('Urban asset pack disabled:',error.message);
    return [];
  });
  return packPromise;
}
function trianglesOf(scene){
  let count=0;
  scene.traverse(node=>{
    if(!node.isMesh)return;
    if(node.isSkinnedMesh||node.morphTargetInfluences?.length)
      throw new Error('Animated/skinned urban meshes are not supported');
    const geo=node.geometry;
    count+=geo?.index?.count ? Math.ceil(geo.index.count/3):
      Math.ceil((geo?.attributes?.position?.count||0)/3);
  });
  if(count<1||count>URBAN_MAX_TRIANGLES)
    throw new Error('Urban model exceeds the mesh budget');
}
async function loadTemplate(entry){
  if(templates.has(entry.id))return templates.get(entry.id);
  const pending=(async()=>{
    const response=await fetch(entry.src,{credentials:'same-origin',cache:'force-cache'});
    if(!response.ok)throw new Error('Missing local urban asset');
    const advertised=Number(response.headers.get('content-length'));
    if(advertised>URBAN_MAX_GLB_BYTES)throw new Error('Urban asset is too large');
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength>URBAN_MAX_GLB_BYTES)throw new Error('Urban asset is too large');
    inspectGlb(bytes); // strict embedded resources and valid glTF binary framing
    const {GLTFLoader}=await import('/vendor/addons/loaders/GLTFLoader.js');
    const gltf=await new GLTFLoader().parseAsync(bytes,'');
    if(!gltf?.scene)throw new Error('Urban asset has no scene');
    trianglesOf(gltf.scene);
    const bbox=new THREE.Box3().setFromObject(gltf.scene);
    const size=bbox.getSize(new THREE.Vector3());
    if(![size.x,size.y,size.z].every(v=>Number.isFinite(v)&&v>=0)||
      size.y<.01||Math.max(size.x,size.y,size.z)>10000)
      throw new Error('Invalid urban model dimensions');
    // Keep visual street furniture within a modest geometric envelope.
    const maxHeight=entry.kind==='tree'?8:6;
    const maxWidth=entry.kind==='tree'?6:2;
    const scale=Math.min(1,maxHeight/size.y,maxWidth/Math.max(.01,size.x,size.z));
    const normalized=new THREE.Group();
    gltf.scene.position.set(-bbox.getCenter(new THREE.Vector3()).x,
      -bbox.min.y,-bbox.getCenter(new THREE.Vector3()).z);
    normalized.add(gltf.scene);
    normalized.scale.setScalar(scale);
    normalized.name='Local CC0 urban decoration '+entry.id;
    return normalized;
  })();
  templates.set(entry.id,pending);
  try{return await pending;}
  catch(error){templates.delete(entry.id);throw error;}
}
export async function populateUrbanTile(tile,group,surfaceHeight,quality='medium'){
  if(!group||!['high','ultra'].includes(quality)||typeof surfaceHeight!=='function')
    return 0;
  const entries=await pack();
  if(!group.parent||!entries.length)return 0;
  const overlays=new THREE.Group();
  overlays.name='Optional authored CC0 GLB overlays; mapped locations only';
  group.add(overlays);
  group.userData.osmUrbanOverlays=overlays;
  const limit=quality==='ultra'?8:4;
  let count=0;
  for(const entry of entries){
    if(!group.parent||count>=limit)break;
    const anchors=urbanPlacements(tile,entry.kind,quality);
    if(!anchors.length)continue;
    let template;
    try{template=await loadTemplate(entry);}
    catch(error){console.warn('Urban asset skipped:',entry.id,error.message);continue;}
    if(!group.parent)break;
    for(const point of anchors){
      if(count>=limit)break;
      const y=surfaceHeight(point.x,point.z);
      if(!Number.isFinite(y))continue;
      const clone=template.clone(true);
      clone.traverse(node=>{
        // Scene clones share buffer geometries, textures and materials.
        // Cell eviction must not destroy still-visible instances' resources.
        if(node.isMesh)node.userData.sharedUrbanAsset=true;
      });
      clone.position.set(point.x,y,point.z);
      clone.userData.osmAnchorId=point.id;
      overlays.add(clone);
      count++;
    }
  }
  return count;
}
