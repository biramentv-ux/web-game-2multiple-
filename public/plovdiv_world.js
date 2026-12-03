import * as THREE from '/vendor/three.module.js';

/**
 * One source-aware instanced road world for all OSM city racing sectors.
 * Street, building footprint, optional building height, bridge tags and
 * traffic light positions are derived from real OSM data (ODbL 1.0).
 *
 * Building heights marked "estimated" are approximations, not measured.
 * Bridge rails are shown at ground-road level. Actual bridge vertical physics
 * and legal traffic regulation are NOT yet simulated.
 */
function bridgeHeight(edge,t){
  if(!edge.bridge)return 0;
  const layer=Math.min(2,Math.max(1,Math.abs(Number(edge.layer)||1)));
  const u=Math.min(1,Math.max(0,t));
  return layer*4*Math.min(1,Math.min(u,1-u)*5);
}
function instanceBoxes(group,transforms,material){
  if(!transforms.length)return;
  const geometry=new THREE.BoxGeometry(1,1,1);
  const mesh=new THREE.InstancedMesh(geometry,material,transforms.length);
  const object=new THREE.Object3D();
  for(let i=0;i<transforms.length;i++){
    const {x,y,z,sx,sy,sz,yaw=0,pitch=0}=transforms[i];
    object.position.set(x,y,z);object.rotation.set(pitch,yaw,0,'YXZ');
    object.scale.set(sx,sy,sz);object.updateMatrix();
    mesh.setMatrixAt(i,object.matrix);
  }
  mesh.instanceMatrix.needsUpdate=true;
  group.add(mesh);
}
function pushTriangle(out,a,b,c){
  out.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
}
/** Single geometry for OSM footprints: roofs + vertical polygon edges. */
function makeBuildingGeometry(buildings,quality){
  // Geometry is subdivided by geographic chunk before reaching this function.
  // Never silently omit nearby collidable OSM buildings.
  const positions=[];
  for(const building of buildings){
    const coords=building.points;
    if(!Array.isArray(coords)||coords.length<3||coords.length>30)continue;
    const h=Math.min(250,Math.max(3,Number(building.height)||10));
    const vectors=coords.map(p=>new THREE.Vector2(p.x,p.z));
    const roof=THREE.ShapeUtils.triangulateShape(vectors,[]);
    for(const tri of roof){
      const a=coords[tri[0]],b=coords[tri[1]],c=coords[tri[2]];
      if(a&&b&&c)pushTriangle(positions,{x:a.x,y:h,z:a.z},
        {x:b.x,y:h,z:b.z},{x:c.x,y:h,z:c.z});
    }
    for(let i=0;i<coords.length;i++){
      const a=coords[i],b=coords[(i+1)%coords.length];
      if(!a||!b)continue;
      const A={x:a.x,y:.08,z:a.z},B={x:b.x,y:.08,z:b.z};
      const C={x:b.x,y:h,z:b.z},D={x:a.x,y:h,z:a.z};
      pushTriangle(positions,A,B,C);
      pushTriangle(positions,A,C,D);
    }
  }
  if(!positions.length)return null;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
function makeSignalHeads(group,signals,quality){
  if(!signals?.length)return null;
  const budget=quality==='low'?32:quality==='medium'?72:120;
  const posts=[],heads=[],lamps=[];
  let i=0;
  for(const p of signals.slice(0,budget)){
    const x=Number(p.x),z=Number(p.z);
    if(!Number.isFinite(x)||!Number.isFinite(z))continue;
    posts.push({x,y:2.05,z,sx:.15,sy:4.1,sz:.15});
    heads.push({x,y:3.64,z,sx:.46,sy:1.04,sz:.36});
    const red=new THREE.Mesh(
      new THREE.SphereGeometry(.14,8,6),
      new THREE.MeshBasicMaterial({color:0xff2e3b})
    );
    const green=new THREE.Mesh(
      new THREE.SphereGeometry(.14,8,6),
      new THREE.MeshBasicMaterial({color:0x34ff9d})
    );
    red.position.set(x,3.90,z+.2);
    green.position.set(x,3.39,z+.2);
    group.add(red,green);
    lamps.push({red,green,offset:i++%2});
  }
  instanceBoxes(group,posts,new THREE.MeshStandardMaterial({color:0x828d90,roughness:.72}));
  instanceBoxes(group,heads,new THREE.MeshStandardMaterial({color:0x212933,roughness:.88}));
  let lastPhase=-1;
  return {
    count:lamps.length,
    update(now){
      const phase=Math.floor(Math.max(0,Number(now)||0)/12000)%2;
      if(phase===lastPhase)return;
      lastPhase=phase;
      for(const entry of lamps){
        // Phase matches the authoritative server's trafficRed(index,now).
        entry.green.visible=(entry.offset!==phase);
        entry.red.visible=!entry.green.visible;
      }
    }
  };
}
export function buildPlovdivWorld(scene,graph,quality='medium'){
  if(!graph||!graph.mapId?.endsWith('-osm')||
     !Array.isArray(graph.edges)||!Array.isArray(graph.nodes))return false;
  const group=new THREE.Group();
  group.name=graph.mapId+' · © OpenStreetMap contributors · 3D street world';
  const roads=[],laneMarks=[],fallbackBuildings=[],trees=[],bridgeRails=[];
  const low=quality==='low',high=quality==='high';
  const budget=low?75:high?240:155;
  let index=0;
  const hasFootprints=Array.isArray(graph.buildings)&&graph.buildings.length>=10;
  for(const edge of graph.edges){
    const a=graph.nodes[edge.a],b=graph.nodes[edge.b];
    if(!a||!b)continue;
    const dx=b.x-a.x,dz=b.z-a.z;
    const length=Math.hypot(dx,dz);
    if(length<.5)continue;
    const yaw=Math.atan2(dx,dz);
    if(edge.bridge){
      // A reproducible ramp proxy (not real DEM) from each OSM-tagged span,
      // sampled at 12 segments. Matches the server's edgeHeight() formula.
      for(let piece=0;piece<12;piece++){
        const t0=piece/12,t1=(piece+1)/12,mid=(t0+t1)/2;
        const h0=bridgeHeight(edge,t0),h1=bridgeHeight(edge,t1);
        const segmentLength=length/12;
        const pitch=-Math.atan2(h1-h0,segmentLength);
        roads.push({x:a.x+dx*mid,y:.07+(h0+h1)/2,z:a.z+dz*mid,
          sx:edge.width+.7,sy:.14,
          sz:Math.hypot(segmentLength,h1-h0)+.16,yaw,pitch});
      }
    }else{
      roads.push({x:(a.x+b.x)/2,y:.07,z:(a.z+b.z)/2,
        sx:edge.width+.7,sy:.14,sz:length+.65,yaw});
    }
    if(length>17&&index%3===0){
      const count=Math.floor(length/13);
      for(let j=1;j<=count;j++){
        const fraction=j/(count+1);
        laneMarks.push({x:a.x+dx*fraction,y:.157,z:a.z+dz*fraction,
          sx:.15,sy:.018,sz:2.5,yaw});
      }
    }
    // Render OSM-tagged bridges as guardrails without inventing vertical road
    // elevations. Vehicles therefore still use the same flat physics.
    if(edge.bridge && bridgeRails.length<1000){
      const nx=dz/length,nz=-dx/length;
      for(let piece=0;piece<8;piece++){
        const t0=piece/8,t1=(piece+1)/8,mid=(t0+t1)/2;
        const h0=bridgeHeight(edge,t0),h1=bridgeHeight(edge,t1);
        for(const side of [-1,1]){
          const offset=(edge.width+.4)*.5*side;
          bridgeRails.push({x:a.x+dx*mid+nx*offset,
            y:(h0+h1)/2+.56,z:a.z+dz*mid+nz*offset,
            sx:.21,sy:.88,sz:length/8+.15,yaw,
            pitch:-Math.atan2(h1-h0,length/8)});
        }
      }
    }
    if(!hasFootprints&&index%6===0&&fallbackBuildings.length<budget){
      const side=index%2===0?1:-1;
      const nx=dz/length,nz=-dx/length;
      const height=8+(index%8)*2.1,offset=edge.width*.5+22;
      const x=(a.x+b.x)/2+nx*offset*side,z=(a.z+b.z)/2+nz*offset*side;
      fallbackBuildings.push({x,y:height/2,z,sx:13,sy:height,sz:16,yaw});
      if(!low&&index%12===0)trees.push({x:x+14,y:4,z:z+12,sx:3,sy:8,sz:3});
    }
    index++;
  }
  instanceBoxes(group,roads,new THREE.MeshStandardMaterial({
    color:0x26303b,roughness:.96,metalness:.015
  }));
  instanceBoxes(group,laneMarks,new THREE.MeshBasicMaterial({
    color:0xf2dda4,transparent:true,opacity:.75,depthWrite:false
  }));
  if(hasFootprints){
    const cell=180,tiles=new Map();
    for(const building of graph.buildings){
      const p=building.points?.[0];
      if(!p)continue;
      const cx=Math.floor(p.x/cell),cz=Math.floor(p.z/cell);
      const key=cx+':'+cz;
      if(!tiles.has(key))tiles.set(key,{cx,cz,items:[]});
      tiles.get(key).items.push(building);
    }
    const chunks=[];
    const material=new THREE.MeshStandardMaterial({
      color:0x89969c,roughness:.89,metalness:.02,side:THREE.DoubleSide
    });
    for(const tile of tiles.values()){
      const geometry=makeBuildingGeometry(tile.items,quality);
      if(!geometry)continue;
      const body=new THREE.Mesh(geometry,material);
      body.name='True OSM footprint tile '+tile.cx+':'+tile.cz;
      chunks.push({node:body,x:(tile.cx+.5)*cell,z:(tile.cz+.5)*cell});
      group.add(body);
    }
    const radius=low?300:high?750:480;
    let lastX=Infinity,lastZ=Infinity;
    group.userData.updateVisibility=(x,z)=>{
      if(!Number.isFinite(x)||!Number.isFinite(z))return;
      if(Math.hypot(x-lastX,z-lastZ)<18)return;
      lastX=x;lastZ=z;
      for(const chunk of chunks)
        chunk.node.visible=Math.abs(chunk.x-x)<radius&&Math.abs(chunk.z-z)<radius;
    };
    group.userData.updateVisibility(0,0);
  }else{
    instanceBoxes(group,fallbackBuildings,new THREE.MeshStandardMaterial({
      color:0x858d92,roughness:.86,metalness:.05
    }));
    instanceBoxes(group,trees,new THREE.MeshStandardMaterial({
      color:0x2d7b58,roughness:.92
    }));
  }
  instanceBoxes(group,bridgeRails,new THREE.MeshStandardMaterial({
    color:0xc2b8ab,roughness:.72
  }));
  const traffic=makeSignalHeads(group,graph.signals,quality);
  if(traffic){
    group.userData.updateTrafficLights=now=>traffic.update(now);
    traffic.update(Date.now());
  }
  const route=graph.route?.points||[];
  if(route.length>=2){
    const geo=new THREE.BufferGeometry().setFromPoints(
      route.map(p=>new THREE.Vector3(p.x,.22,p.z)));
    const line=new THREE.Line(geo,new THREE.LineBasicMaterial({
      color:0xf5bd50,transparent:true,opacity:.9
    }));
    line.name='OSM authentic street route';
    group.add(line);
  }
  for(const [i,p] of (graph.route?.checkpoints||[]).entries()){
    const marker=new THREE.Mesh(
      new THREE.CylinderGeometry(2.1,2.1,.20,10),
      new THREE.MeshBasicMaterial({color:i===3?0x51e6af:0xffb95e})
    );
    marker.position.set(p.x,.3,p.z);group.add(marker);
  }
  scene.add(group);
  return true;
}
