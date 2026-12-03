import * as THREE from '/vendor/three.module.js';

/**
 * Phase 2 / METRO CORE original procedural city. 49 intersections, 84 road
 * segments, four districts. Instancing keeps large downtown meshes cheap.
 * All roads come from server-supplied coordinates shared with the physics core.
 */
function rand(seed) {
  const n = Math.sin(seed * 127.1 + 91.73) * 43758.5453;
  return n - Math.floor(n);
}
function instanced(geometry, material, transforms, root) {
  if (!transforms.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  const dummy = new THREE.Object3D();
  transforms.forEach(([x, y, z, sx, sy, sz, angle = 0], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.y = angle;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false; // instances distributed across the district
  root.add(mesh);
  return mesh;
}
function rectsByDistrict(graph, quality) {
  const nodes = graph.nodes;
  const map = new Map(nodes.map(n => [n.x + ',' + n.z, n]));
  const coords = [-240,-160,-80,0,80,160];
  const result = { DOWNTOWN: [], HARBOR: [], INDUSTRIAL: [], RESIDENTIAL: [] };
  for (let zi = 0; zi < coords.length; zi++) {
    for (let xi = 0; xi < coords.length; xi++) {
      const x = coords[xi]+40, z = coords[zi]+40;
      const cell = map.get(coords[xi] + ',' + coords[zi]);
      const district = cell?.district || 'DOWNTOWN';
      const count = quality === 'low' ? 1 : quality === 'medium' ? 2 : 4;
      for (let k = 0; k < count; k++) {
        const a = k % 2 === 0 ? -1 : 1, b = k < 2 ? -1 : 1;
        const u = zi*73+xi*17+k*131;
        const dx = count===1 ? 0 : a*17, dz = count<=2 ? 0 : b*17;
        const base = district==='DOWNTOWN'?27:district==='INDUSTRIAL'?16:district==='HARBOR'?12:9;
        const scale = district==='DOWNTOWN'?85:district==='INDUSTRIAL'?29:district==='HARBOR'?21:18;
        const height = base + rand(u+3)*scale;
        const w = (count===1 ? 32 : 16) + rand(u+8)*3;
        const d = (count===1 ? 32 : 16) + rand(u+9)*3;
        result[district].push([x+dx, height/2, z+dz, w, height, d]);
      }
    }
  }
  return result;
}
export function buildCityWorld(scene, graph, quality = 'medium') {
  if (!graph || !Array.isArray(graph.edges) || !Array.isArray(graph.nodes)) return false;
  const city = new THREE.Group();
  city.name = 'METRO CORE / 49 intersections';
  const width = graph.roadWidth;
  const nodes = graph.nodes;
  const roadSegments = [];
  const centerMarkers = [];
  for (const edge of graph.edges) {
    const a = nodes[edge.a], b = nodes[edge.b];
    const centerX = (a.x+b.x)/2, centerZ = (a.z+b.z)/2;
    const horizontal = a.z === b.z;
    const length = Math.hypot(b.x-a.x,b.z-a.z);
    roadSegments.push([centerX,.09,centerZ,
      horizontal?length+1:width,.12,horizontal?width:length+1]);
    for (let t=0;t<4;t++) {
      const f=(t+.5)/4-.5;
      centerMarkers.push([centerX+(b.x-a.x)*f,.19,centerZ+(b.z-a.z)*f,
        horizontal?6:.26,.014,horizontal?.26:6]);
    }
  }
  const asphalt = new THREE.MeshStandardMaterial({ color:0x2d3941,roughness:.95,metalness:.04 });
  instanced(new THREE.BoxGeometry(1,1,1),asphalt,roadSegments,city);
  const centers = nodes.map(n=>[n.x,.11,n.z,width,.15,width]);
  instanced(new THREE.BoxGeometry(1,1,1),asphalt,centers,city);
  const stripeMaterial = new THREE.MeshBasicMaterial({color:0xe9c174,transparent:true,opacity:.7,depthWrite:false});
  instanced(new THREE.BoxGeometry(1,1,1),stripeMaterial,centerMarkers,city);

  const blocks = rectsByDistrict(graph,quality);
  const palette = {
    DOWNTOWN:0x30495e, HARBOR:0x39546b,
    INDUSTRIAL:0x565b64, RESIDENTIAL:0x4b6270
  };
  for (const [district, transforms] of Object.entries(blocks)) {
    const material = new THREE.MeshStandardMaterial({
      color:palette[district],metalness:district==='DOWNTOWN'?.28:.08,roughness:.81
    });
    instanced(new THREE.BoxGeometry(1,1,1),material,transforms,city);
  }

  const lamps = [], glows = [];
  const every = quality==='low'?4:quality==='medium'?3:2;
  for (let i=0;i<nodes.length;i+=every){
    const node = nodes[i];
    lamps.push([node.x+width/2+3,4.5,node.z+width/2+3,.38,9,.38]);
    glows.push([node.x+width/2+3,9.1,node.z+width/2+3,1.4,.25,1.4]);
  }
  instanced(new THREE.BoxGeometry(1,1,1),
    new THREE.MeshStandardMaterial({color:0x9da9b8,metalness:.7,roughness:.5}),lamps,city);
  instanced(new THREE.BoxGeometry(1,1,1),
    new THREE.MeshBasicMaterial({color:0xffe9aa}),glows,city);

  // District landmarks made from primitive meshes, no copyrighted models.
  const park = new THREE.Mesh(new THREE.PlaneGeometry(44,44),
    new THREE.MeshStandardMaterial({color:0x2a504c,roughness:1}));
  park.rotation.x=-Math.PI/2;
  park.position.set(40,.22,-200);
  city.add(park);

  scene.add(city);
  return true;
}

export function chooseGraphicsQuality(requested = 'auto') {
  if (['low','medium','high','ultra'].includes(requested)) return requested;
  const memory = navigator.deviceMemory || 4;
  const cores = navigator.hardwareConcurrency || 4;
  return memory <= 3 || cores <= 3 || Math.min(window.innerWidth,window.innerHeight) < 420 ? 'low'
    : memory >= 8 && cores >= 6 ? 'high' : 'medium';
}
