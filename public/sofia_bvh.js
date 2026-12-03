import * as THREE from '/vendor/three.module.js';
import {shouldIndexOsmMesh,cameraClearance} from '/sofia_bvh_policy.js';

// Only indexed visual meshes participate; do not patch THREE.Mesh.prototype.
// The server's real-city physics and multiplayer snapshots remain unchanged.
let libraryPromise;
function loadLibrary(){
 return libraryPromise??=import('/vendor/three-mesh-bvh.module.js');
}
function triangleCount(geometry){
 return geometry?.index?.count
   ?Math.floor(geometry.index.count/3)
   :Math.floor((geometry?.attributes?.position?.count||0)/3);
}
export function createSofiaBvh({quality='medium',mobile=false}={}){
 const enabled=!mobile&&['high','ultra'].includes(quality);
 const maxTiles=quality==='ultra'?12:8;
 const pending=new Map(),meshes=new Set(),raycaster=new THREE.Raycaster();
 raycaster.firstHitOnly=true;
 let disposed=false,scheduled=0;
 function forget(group){
  const job=pending.get(group);
  if(job){clearTimeout(job.timer);pending.delete(group);}
  group?.traverse(object=>{
   if(!meshes.has(object))return;
   meshes.delete(object);
   if(object.geometry?.boundsTree)delete object.geometry.boundsTree;
   if(object.userData.bvhOriginalRaycast){
    object.raycast=object.userData.bvhOriginalRaycast;
    delete object.userData.bvhOriginalRaycast;
   }
  });
 }
 function track(group){
  if(!enabled||disposed||!group||pending.has(group))return;
  let candidate=null;
  group.traverse(object=>{
   if(object.isMesh && object.name==='OSM building footprints')
     candidate=object;
  });
  const triangles=triangleCount(candidate?.geometry);
  if(!candidate||!shouldIndexOsmMesh({quality,mobile,triangles,limit:maxTiles-meshes.size-pending.size}))
   return;
  const job={mesh:candidate,timer:null};
  pending.set(group,job);
  // Separate heavy BVH builds across idle slots rather than blocking tile load.
  job.timer=setTimeout(()=>{
   void (async()=>{
    try{
     const {MeshBVH,acceleratedRaycast}=await loadLibrary();
     if(disposed||pending.get(group)!==job||!group.parent)return;
     // Keep the input vertex/index buffers unchanged for facade rendering.
     const geometry=candidate.geometry;
     if(!geometry||geometry.boundsTree)return;
     geometry.boundsTree=new MeshBVH(geometry,{indirect:true,targetLeafSize:12});
     candidate.userData.bvhOriginalRaycast=candidate.raycast;
     candidate.raycast=acceleratedRaycast;
     meshes.add(candidate);
    }catch(error){
     console.warn('OSM visual BVH skipped:',String(error?.message||error));
    }finally{
     if(pending.get(group)===job)pending.delete(group);
    }
   })();
  },90+(scheduled++%6)*120);
 }
 function obstructionDistance(focus,desired){
  if(!enabled||disposed||meshes.size===0)return null;
  const direction=desired.clone().sub(focus);
  const distance=direction.length();
  if(distance<1.8||distance>70)return null;
  direction.multiplyScalar(1/distance);
  raycaster.set(focus,direction);raycaster.near=.1;raycaster.far=distance;
  for(const mesh of meshes)mesh.updateWorldMatrix(true,false);
  const hits=raycaster.intersectObjects([...meshes],false);
  return hits.length?cameraClearance(hits[0].distance,distance):null;
 }
 function dispose(){
  disposed=true;
  for(const group of [...pending.keys()])forget(group);
  // The actual tracked groups may already have been detached from the scene.
  for(const mesh of [...meshes]){
   if(mesh.geometry?.boundsTree)delete mesh.geometry.boundsTree;
   if(mesh.userData.bvhOriginalRaycast)mesh.raycast=mesh.userData.bvhOriginalRaycast;
   delete mesh.userData.bvhOriginalRaycast;
   meshes.delete(mesh);
  }
 }
 return {track,forget,obstructionDistance,dispose,
   get enabled(){return enabled&&!disposed;},
   get indexedMeshes(){return meshes.size;}};
}

// Visual BVH is city-scoped; each map switch disposes its own index.
export function createCityBvh({city='sofia',quality='medium',mobile=false}={}){
 if(!['sofia','plovdiv'].includes(city))throw Error('Unsupported BVH city');
 return createSofiaBvh({quality,mobile});
}
