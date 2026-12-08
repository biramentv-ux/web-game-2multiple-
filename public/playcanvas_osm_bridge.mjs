// Read-only translation of existing OSM websocket tile/snapshot packets into
// presentation geometry. This is NOT a physics, coordinate or network adapter.
// Mirrors the verified roadGeometry/surfaceGrid gates in public/osm_world.js.
export const OSM_TILE_METERS = 512;
const CELL = /^(-?\d+):(-?\d+)$/;
const EXPECTED_CITIES = Object.freeze({ sofia: 'Sofia', plovdiv: 'Plovdiv' });
const FINITE = (x) => typeof x === 'number' && Number.isFinite(x);

function checkPacket(packet, city) {
  if (!Object.hasOwn(EXPECTED_CITIES, city)) throw Error('Unsupported render city');
  if (packet?.type !== 'osm_tile' || packet?.realOsm !== true ||
      packet?.city !== EXPECTED_CITIES[city] || !CELL.test(packet?.cell || ''))
    throw Error('Unverified or wrong-city OSM visual tile');
  const terrain = packet.terrain;
  if (!Number.isInteger(terrain?.n) || terrain.n < 2 || terrain.n > 128 ||
      !Array.isArray(terrain?.values) ||
      terrain.values.length !== terrain.n * terrain.n)
    throw Error('Missing or malformed DSM terrain grid');
  if (!Array.isArray(packet.edges) || packet.edges.length > 20000)
    throw Error('Malformed or oversized OSM tile edges');
  const [ix, iz] = packet.cell.split(':').map(Number);
  if (!Number.isSafeInteger(ix) || !Number.isSafeInteger(iz) ||
      !Number.isSafeInteger(ix * OSM_TILE_METERS) ||
      !Number.isSafeInteger(iz * OSM_TILE_METERS))
    throw Error('Unsafe OSM tile origin');
  return { terrain, x0: ix * OSM_TILE_METERS, z0: iz * OSM_TILE_METERS };
}

// Exactly the existing server-projected x/z and DSM bilinear height samples.
// Invalid/unknown elevation produces no road, never an invented deck.
function sampler(terrain, x0, z0) {
  const { n, values } = terrain, step = OSM_TILE_METERS / (n - 1);
  return (x, z) => {
    const u = Math.max(0, Math.min(n - 1, (x - x0) / step));
    const v = Math.max(0, Math.min(n - 1, (z - z0) / step));
    const i = Math.min(n - 2, Math.floor(u));
    const j = Math.min(n - 2, Math.floor(v));
    const tx = u - i, tz = v - j;
    const a = values[j * n + i], b = values[j * n + i + 1];
    const c = values[(j + 1) * n + i], d = values[(j + 1) * n + i + 1];
    if (![a, b, c, d].every(FINITE)) return null;
    return a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) +
      c * (1 - tx) * tz + d * tx * tz;
  };
}

function addTri(out, a, b, c) {
  out.push(...a, ...b, ...c);
}

// Side effect free and deliberately conservative: omit bridge/tunnel/layer
// roads and any cell with unmeasured surface rather than invent 3D geometry.
export function describeOsmTileForPlayCanvas(packet, { city } = {}) {
  const { terrain, x0, z0 } = checkPacket(packet, city);
  const height = sampler(terrain, x0, z0);
  const ground = [], roads = [], seen = new Set();
  const { n, values } = terrain;
  const step = OSM_TILE_METERS / (n - 1);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const x = x0 + i * step, z = z0 + j * step;
    const a = [x, values[j * n + i], z];
    const b = [x + step, values[j * n + i + 1], z];
    const c = [x + step, values[(j + 1) * n + i + 1], z + step];
    const d = [x, values[(j + 1) * n + i], z + step];
    if (![...a, ...b, ...c, ...d].every(FINITE)) continue;
    addTri(ground, a, d, c);
    addTri(ground, a, c, b);
  }

  let skipped = 0;
  for (const edge of packet.edges) {
    if (!Array.isArray(edge) || edge.length < 8 ||
        typeof edge[7] !== 'string' || edge[7].length > 160) {
      skipped++;
      continue;
    }
    const [x, z, bx, bz, width, layer, flag, osmId] = edge;
    const id = osmId.replace(/:(forward|reverse)$/, '');
    if (seen.has(id)) continue;
    seen.add(id);
    // Matches existing Three.js visual renderer fail-closed checks.
    if (flag || layer !== 0 || ![x, z, bx, bz, width].every(FINITE) ||
        width <= 0 || width > 100 ||
        x < x0 - 1e-4 || x > x0 + OSM_TILE_METERS + 1e-4 ||
        bx < x0 - 1e-4 || bx > x0 + OSM_TILE_METERS + 1e-4 ||
        z < z0 - 1e-4 || z > z0 + OSM_TILE_METERS + 1e-4 ||
        bz < z0 - 1e-4 || bz > z0 + OSM_TILE_METERS + 1e-4) {
      skipped++;
      continue;
    }
    const ay = height(x, z), by = height(bx, bz);
    if (!FINITE(ay) || !FINITE(by)) { skipped++; continue; }
    const dx = bx - x, dz = bz - z, len = Math.hypot(dx, dz);
    if (len < .02) { skipped++; continue; }
    const half = Math.min(width / 2, 8);
    const px = dz / len * half, pz = -dx / len * half;
    const a = [x + px, ay + .063, z + pz];
    const b = [x - px, ay + .063, z - pz];
    const c = [bx + px, by + .063, bz + pz];
    const d = [bx - px, by + .063, bz - pz];
    addTri(roads, a, c, b);
    addTri(roads, b, c, d);
  }
  return {
    city, cell: packet.cell, source: 'server-marked-osm-tile/read-only',
    terrainPositions: Float32Array.from(ground),
    roadPositions: Float32Array.from(roads),
    acceptedRoads: roads.length / 18, skippedRoads: skipped
  };
}

// A *snapshot consumer*, not a state updater. Never extrapolates/simulates,
// writes to input, transmits player actions or assigns a new authoritative ID.
export function readOnlyVehiclePoses(snapshot) {
  const cars = Array.isArray(snapshot?.cars) ? snapshot.cars : [];
  return Object.freeze(cars.slice(0, 10).flatMap(car => {
    if (!car || typeof car.id !== 'string' || !car.id ||
        ![car.x, car.z, car.yaw].every(FINITE)) return [];
    const y = FINITE(car.y) ? car.y : 0;
    return [Object.freeze({ id: car.id, x: car.x, y, z: car.z, yaw: car.yaw })];
  }));
}
