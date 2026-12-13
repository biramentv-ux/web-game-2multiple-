// The only GPU-side consumer of the read-only OSM descriptor. A renderer
// experiment; not imported into existing Three.js game.js or its websocket.
import { Entity, Mesh, MeshInstance, StandardMaterial, Color, CULLFACE_NONE } from 'playcanvas';
import { describeOsmTileForPlayCanvas } from './playcanvas_osm_bridge.mjs';

export function mountOsmVisualTile(app, packet, { city } = {}) {
  if (!app?.graphicsDevice || !app.root) throw Error('PlayCanvas app not initialized');
  const descriptor = describeOsmTileForPlayCanvas(packet, { city });
  const tile = new Entity('OSM visual tile ' + descriptor.city + '/' + descriptor.cell);
  const meshes = [], materials = [];
  const add = (name, positions, color) => {
    if (!positions.length) return;
    const geometry = new Mesh(app.graphicsDevice);
    geometry.setPositions(positions);
    geometry.setNormals(Float32Array.from({ length: positions.length }, (_, i) =>
      i % 3 === 1 ? 1 : 0));
    geometry.update();
    const material = new StandardMaterial();
    material.diffuse = new Color(...color);
    material.cull = CULLFACE_NONE;
    material.update();
    const entity = new Entity(name);
    const instance = new MeshInstance(geometry, material, entity);
    entity.addComponent('render', { meshInstances: [instance] });
    tile.addChild(entity);
    meshes.push(geometry);
    materials.push(material);
  };
  try {
    add('measured DSM visual', descriptor.terrainPositions, [0.19, 0.26, 0.22]);
    add('verified OSM surface roads', descriptor.roadPositions, [0.065, 0.078, 0.095]);
    app.root.addChild(tile);
    return {
      tile, descriptor,
      destroy() {
        tile.destroy();
        for (const mesh of meshes) mesh.destroy();
        for (const material of materials) material.destroy();
      }
    };
  } catch (error) {
    tile.destroy();
    for (const mesh of meshes) mesh.destroy();
    for (const material of materials) material.destroy();
    throw error;
  }
}
