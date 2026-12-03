import * as THREE from '/vendor/three.module.js';

// Geometry is a visual preview of genuine OSM way segments. No inferred deck
// heights, no synthetic road links, no claim of surveyed bridge clearances.
const received=new Map(), rendered=new Map();
let root=null;
function dispose(g){
  g.traverse(o=>{if(o.isMesh||o.isLine){o.geometry?.dispose();o.material?.dispose();}});
  g.parent?.remove(g);
}
function makeTile(data){
  const group=new THREE.Group();
  group.name='OSM cell '+data.cell;
  const seen=new Set(),normal=[];
  for(const [x,z,bx,bz,width,layer,flag,osmId] of data.edges||[]){
    const segment=String(osmId).replace(/:(forward|reverse)$/,'');
    if(seen.has(segment))continue;
    seen.add(segment);
    if(flag || layer!==0)continue; // Withhold all unsupported elevation/layer geometry.
    normal.push([x,z,bx,bz,width]);
  }
  if(normal.length){
    const geometry=new THREE.BoxGeometry(1,1,1);
    const material=new THREE.MeshStandardMaterial({color:0x344452,roughness:.93});
    const mesh=new THREE.InstancedMesh(geometry,material,normal.length);
    const dummy=new THREE.Object3D();
    normal.forEach(([x,z,bx,bz,w],i)=>{
      const dx=bx-x,dz=bz-z;
      dummy.position.set((x+bx)/2,.08,(z+bz)/2);
      dummy.rotation.y=Math.atan2(dx,dz);
      dummy.scale.set(w,.10,Math.hypot(dx,dz)+.12);
      dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate=true;
    group.add(mesh);
  }
  // Bridge and tunnel deck geometry is withheld until independently measured.
  return group;
}
function renderTile(data){
  if(!root)return;
  if(rendered.has(data.cell))dispose(rendered.get(data.cell));
  const group=makeTile(data);
  root.add(group);rendered.set(data.cell,group);
}
export function attachOsmScene(scene){
  if(root){for(const node of rendered.values())dispose(node);rendered.clear();dispose(root);}
  root=new THREE.Group();root.name='SOFIA OSM / preview without DEM';
  scene.add(root);
  for(const tile of received.values())renderTile(tile);
}
export function acceptOsmTile(packet){
  if(!packet?.cell||!Array.isArray(packet.edges)||packet.realOsm!==true)return;
  received.set(packet.cell,packet);
  renderTile(packet);
}
export function forgetOsmTiles(cells){
  for(const cell of cells||[]){
    received.delete(cell);
    if(rendered.has(cell)){dispose(rendered.get(cell));rendered.delete(cell);}
  }
}
export function resetOsm(){
  received.clear();
  if(root){for(const node of rendered.values())dispose(node);rendered.clear();dispose(root);root=null;}
}
