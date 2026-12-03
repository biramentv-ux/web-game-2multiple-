import * as THREE from '/vendor/three.module.js';

/**
 * Dyrak Plovdiv visual layer: streets sourced from real OSM data;
 * buildings/scenery are *procedural approximation*, NOT real footprints.
 * OSM data attribution must stay in the in-game UI.
 */
const seed=n=>{const x=Math.sin(n*79.52+9.32)*43758.23;return x-Math.floor(x);};
function instanceBoxes(group,transforms,material){
  if(!transforms.length)return;
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,transforms.length);
  const object=new THREE.Object3D();
  for(let i=0;i<transforms.length;i++){
    const {x,y,z,sx,sy,sz,yaw=0}=transforms[i];
    object.position.set(x,y,z);
    object.rotation.set(0,yaw,0);
    object.scale.set(sx,sy,sz);
    object.updateMatrix();
    mesh.setMatrixAt(i,object.matrix);
  }
  mesh.instanceMatrix.needsUpdate=true;
  group.add(mesh);
}
export function buildPlovdivWorld(scene,graph,quality='medium'){
  if(!graph||!['plovdiv-osm','sofia-osm'].includes(graph.mapId)||
     !Array.isArray(graph.edges))return false;
  const group=new THREE.Group();
  group.name=(graph.mapId==='sofia-osm'?'SOFIA':'PLOVDIV')+' · © OpenStreetMap contributors · PROCEDURAL 3D';
  const roads=[],laneMarks=[],buildings=[],trees=[];
  const low=quality==='low',high=quality==='high';
  const budget=low?75:high?240:155;
  let index=0;
  for(const edge of graph.edges){
    const a=graph.nodes[edge.a],b=graph.nodes[edge.b];
    if(!a||!b)continue;
    const dx=b.x-a.x,dz=b.z-a.z;
    const length=Math.hypot(dx,dz);
    if(length<.5)continue;
    const yaw=Math.atan2(dx,dz);
    roads.push({x:(a.x+b.x)/2,y:.07,z:(a.z+b.z)/2,
      sx:edge.width+.7,sy:.14,sz:length+.65,yaw});
    if(length>17&&index%3===0){
      const count=Math.floor(length/13);
      for(let j=1;j<=count;j++){
        const fraction=j/(count+1);
        laneMarks.push({x:a.x+dx*fraction,y:.157,z:a.z+dz*fraction,
          sx:.15,sy:.018,sz:2.5,yaw});
      }
    }
    // Intentional fictional buildings placed near real streets as cheap props.
    // These are NOT photogrammetry nor OSM building geometry.
    if(index%6===0&&buildings.length<budget){
      const side=seed(index*13)>.5?1:-1;
      const offset=edge.width*.5+14+seed(index*19)*9;
      const nx=dz/length,nz=-dx/length;
      const height=6+seed(index*7)*22;
      const x=(a.x+b.x)/2+nx*offset*side,z=(a.z+b.z)/2+nz*offset*side;
      buildings.push({x,y:height/2,z,sx:10+seed(index)*9,sy:height,
        sz:10+seed(index*3)*11,yaw});
      if(!low&&seed(index*11)>.5)
        trees.push({x:x+14,y:4,z:z+12,sx:3,sy:8,sz:3});
    }
    index++;
  }
  instanceBoxes(group,roads,new THREE.MeshStandardMaterial({
    color:0x26303b,roughness:.96,metalness:.015
  }));
  instanceBoxes(group,laneMarks,new THREE.MeshBasicMaterial({
    color:0xf2dda4,transparent:true,opacity:.75,depthWrite:false
  }));
  instanceBoxes(group,buildings,new THREE.MeshStandardMaterial({
    color:0x858d92,roughness:.86,metalness:.05
  }));
  instanceBoxes(group,trees,new THREE.MeshStandardMaterial({
    color:0x2d7b58,roughness:.92
  }));
  const points=graph.route?.points||[];
  if(points.length>=2){
    const geo=new THREE.BufferGeometry().setFromPoints(
      points.map(p=>new THREE.Vector3(p.x,.22,p.z)));
    const line=new THREE.Line(geo,new THREE.LineBasicMaterial({
      color:0xf5bd50,transparent:true,opacity:.9
    }));
    line.name='OSM authentic street route';
    group.add(line);
  }
  const gates=graph.route?.checkpoints||[];
  for(let i=0;i<gates.length;i++){
    const p=gates[i],marker=new THREE.Mesh(
      new THREE.CylinderGeometry(2.1,2.1,.20,10),
      new THREE.MeshBasicMaterial({color:i===gates.length-1?0x51e6af:0xffb95e})
    );
    marker.position.set(p.x,.3,p.z);
    group.add(marker);
  }
  scene.add(group);
  return true;
}
