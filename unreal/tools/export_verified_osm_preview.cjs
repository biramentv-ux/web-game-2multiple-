'use strict';
// A single reproducible OSM tile for *offline visual QA only*.
// It uses the unchanged server-side QA-provenanced world loader.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const { currentWorld, tileAround, tilePayload } = require(
  path.join(root, 'src', 'osm', 'sofia_world.js'));

function run() {
  const world = currentWorld();
  assert.ok(world?.audit?.graphSha256?.match(/^[0-9a-f]{64}$/i),
    'verified OSM graph and sidecar required');
  assert.equal(world.audit.invalidEdges, 0);
  assert.equal(world.graph.source?.license, 'ODbL-1.0');
  assert.equal(world.graph.city, 'Sofia');
  const spawn = world.spawnPoints?.[0];
  assert.ok(spawn && Number.isFinite(spawn.x) && Number.isFinite(spawn.z));
  const cell = tileAround(spawn.x, spawn.z, 0, world)[0];
  assert.ok(cell, 'a real source tile must cover the selected spawn');
  const packet = tilePayload(cell, world);
  assert.equal(packet.realOsm, true);
  assert.equal(packet.city, 'Sofia');
  assert.ok(packet.edges?.length > 0);
  assert.ok(packet.terrain?.n >= 2);
  assert.equal(packet.terrain.values?.length, packet.terrain.n ** 2);
  const output = {
    schema: 'dyrak-unreal-preview-v1',
    purpose: 'read-only-visual-QA-NOT-authoritative',
    type: packet.type,
    city: packet.city,
    realOsm: packet.realOsm,
    cell: packet.cell,
    origin: packet.origin,
    verticalStatus: packet.verticalStatus,
    edges: packet.edges,
    terrain: packet.terrain,
    provenance: {
      roadSourceSha256: world.graph.source.sourceSha256,
      auditedGraphSha256: world.audit.graphSha256,
      license: world.graph.source.license,
      attribution: '© OpenStreetMap contributors (ODbL 1.0)',
      geometricSource: 'QA-verified server tilePayload() without reprojection',
      heightStatus: 'Copernicus DSM approximation; not surveyed bridge decks'
    }
  };
  const target = path.join(__dirname, '../DyrakRacingUE/Content/OSM',
    'sofia_verified_center_tile.json');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const str = JSON.stringify(output, null, 2) + '\n';
  fs.writeFileSync(target, str);
  console.log(JSON.stringify({
    city: output.city, cell: output.cell, roads: output.edges.length,
    grid: output.terrain.n, bytes: Buffer.byteLength(str),
    provenance: 'QA-approved graph SHA and ODbL recorded'
  }));
}
if (require.main === module) run();
module.exports = { run };
