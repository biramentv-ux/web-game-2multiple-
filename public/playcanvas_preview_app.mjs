// Isolated rendering experiment: synthetic geometry and optional OSM-format fixture only.
// No live OSM stream, vehicle physics, input handling, or WebSocket transport.
import {
  AppBase, AppOptions, CameraComponentSystem, Color, ContainerHandler,
  createGraphicsDevice, DEVICETYPE_WEBGPU, Entity, FILLMODE_FILL_WINDOW,
  LightComponentSystem, RenderComponentSystem, RESOLUTION_AUTO, StandardMaterial,
  TextureHandler
} from 'playcanvas';
import { mountOsmVisualTile } from './playcanvas_osm_layer.mjs';

const $ = (id) => document.getElementById(id);
const QUALITY = Object.freeze({
  low: { dpr: 0.75, visible: 16, shadows: false, resolution: 512 },
  medium: { dpr: 1, visible: 28, shadows: false, resolution: 512 },
  high: { dpr: 1.25, visible: 42, shadows: true, resolution: 1024 },
  ultra: { dpr: 1.6, visible: 52, shadows: true, resolution: 2048 }
});
const status = $('pc-status');
const setStatus = (message) => { status.textContent = message; };
const rand = (seed) => {
  let x = seed >>> 0;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
};
const rng = rand(20261208);

function material(color, metalness = 0, gloss = 0.35) {
  const m = new StandardMaterial();
  m.diffuse = new Color(...color);
  m.useMetalness = true;
  m.metalness = metalness;
  m.gloss = gloss;
  m.update();
  return m;
}
function box(app, name, scale, pos, mat) {
  const e = new Entity(name);
  e.addComponent('render', { type: 'box', material: mat });
  e.setLocalScale(...scale);
  e.setPosition(...pos);
  app.root.addChild(e);
  return e;
}
async function start() {
  const canvas = $('pc-canvas');
  const device = await createGraphicsDevice(canvas, { deviceTypes: [DEVICETYPE_WEBGPU] });
  const options = new AppOptions();
  options.graphicsDevice = device;
  options.componentSystems = [RenderComponentSystem, CameraComponentSystem, LightComponentSystem];
  options.resourceHandlers = [TextureHandler, ContainerHandler];
  const app = new AppBase(canvas);
  app.init(options);
  app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
  app.setCanvasResolution(RESOLUTION_AUTO);

  const asphalt = material([0.075, 0.091, 0.12], 0.05, 0.28);
  const pavement = material([0.29, 0.34, 0.38], 0.02, 0.22);
  const white = material([0.83, 0.86, 0.72], 0, 0.18);
  const dark = material([0.035, 0.045, 0.061], 0.08, 0.2);
  const glass = material([0.13, 0.28, 0.36], 0.64, 0.88);
  const carPaint = material([0.88, 0.24, 0.06], 0.72, 0.92);
  const city = [
    material([0.24, 0.31, 0.36], 0.22, 0.4),
    material([0.48, 0.46, 0.42], 0.03, 0.22),
    material([0.22, 0.35, 0.40], 0.28, 0.62),
    material([0.39, 0.32, 0.30], 0.05, 0.3)
  ];

  box(app, 'visual-ground', [220, 0.4, 225], [0, -0.5, 0], pavement);
  box(app, 'visual-asphalt', [17, 0.12, 210], [0, -0.23, -10], asphalt);
  for (const side of [-1, 1]) {
    box(app, 'visual-sidewalk', [4, 0.24, 210], [side * 10.5, -0.12, -10], pavement);
    for (let i = 0; i < 21; i++) {
      box(app, 'visual-lane-mark', [0.13, 0.01, 3.2], [side * 4.5, -0.16, -100 + i * 10], white);
    }
  }

  const buildings = [];
  for (let i = 0; i < 52; i++) {
    const side = i % 2 ? 1 : -1;
    const index = Math.floor(i / 2);
    const height = 8 + rng() * 31;
    const width = 8 + rng() * 7;
    const depth = 6 + rng() * 9;
    const x = side * (17 + rng() * 5);
    const z = -107 + index * 8.5;
    const b = box(app, 'visual-building', [width, height, depth], [x, height / 2 - 0.3, z], city[i % city.length]);
    buildings.push(b);
    if (i % 3 === 0) {
      // Unlit, purely decorative glass facades. Nothing participates in collisions.
      const pane = box(app, 'visual-facade', [width * 0.75, height * 0.65, 0.05],
        [x, height * 0.55, z + depth / 2 + 0.04], glass);
      b.addChild(pane);
      pane.setPosition(x, height * 0.55, z + depth / 2 + 0.04);
    }
  }

  box(app, 'visual-car-body', [3.2, 0.8, 6.1], [0, 0.75, 4], carPaint);
  box(app, 'visual-car-cabin', [2.4, 0.9, 3], [0, 1.55, 3.75], glass);
  for (const side of [-1, 1]) {
    for (const z of [2.15, 5.95]) box(app, 'visual-wheel', [0.66, 0.85, 1.1], [side * 1.7, 0.35, z], dark);
  }

  const sun = new Entity('visual-sun');
  sun.addComponent('light', {
    type: 'directional', color: new Color(1, 0.85, 0.68),
    intensity: 1.9, castShadows: true, shadowResolution: 1024
  });
  sun.setEulerAngles(45, 28, 0);
  app.root.addChild(sun);

  const fill = new Entity('visual-fill');
  fill.addComponent('light', {
    type: 'directional', color: new Color(0.36, 0.55, 1),
    intensity: 0.63, castShadows: false
  });
  fill.setEulerAngles(-36, -105, 0);
  app.root.addChild(fill);

  const camera = new Entity('visual-camera');
  camera.addComponent('camera', {
    clearColor: new Color(0.055, 0.095, 0.15),
    fov: 63, nearClip: 0.1, farClip: 400
  });
  app.root.addChild(camera);

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motion = !motionQuery.matches;
  $('pc-motion').checked = motion;
  $('pc-motion').addEventListener('change', (event) => { motion = event.target.checked; });
  let angle = -0.42;
  let frames = 0;
  let elapsed = 0;
  const setQuality = (value) => {
    const q = QUALITY[value] || QUALITY.medium;
    device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, q.dpr);
    sun.light.castShadows = q.shadows;
    sun.light.shadowResolution = q.resolution;
    buildings.forEach((b, i) => { b.enabled = i < q.visible; if (b.facade) b.facade.enabled = b.enabled; });
    app.resizeCanvas();
    $('pc-active-quality').textContent = (value in QUALITY ? value : 'medium').toUpperCase();
  };
  $('pc-quality').addEventListener('change', (event) => setQuality(event.target.value));
  $('pc-quality').value = matchMedia('(max-width: 700px)').matches ? 'low' : 'high';
  setQuality($('pc-quality').value);

  app.on('update', (dt) => {
    if (motion && !document.hidden) angle += Math.min(dt, 0.05) * 0.065;
    camera.setPosition(Math.sin(angle) * 35, 18, Math.cos(angle) * 40 + 3);
    camera.lookAt(0, 4.5, -13);
    if (document.hidden) return;
    elapsed += dt;
    frames++;
    if (elapsed >= 1) {
      $('pc-fps').textContent = (frames / elapsed).toFixed(0);
      frames = 0;
      elapsed = 0;
    }
  });
  window.addEventListener('resize', () => app.resizeCanvas(), { passive: true });
  // Controlled fixture smoke only. Never fetches live OSM, GPS, or WebSocket data.
  // The token is explicitly synthetic despite matching the server tile shape.
  const bridgeFixture = new URLSearchParams(window.location.search).get('bridge-fixture') === '1';
  if (bridgeFixture) {
    const fixture = {
      type: 'osm_tile', realOsm: true, city: 'Sofia', cell: '0:0',
      terrain: { n: 2, values: [0, 0, 0, 0] },
      edges: [[2, 40, 44, 40, 7, 0, 0, 'synthetic-fixture:0:forward']]
    };
    const mounted = mountOsmVisualTile(app, fixture, { city: 'sofia' });
    window.__dyrakReadOnlyBridgeQA = {
      fixtureOnly: true, acceptedRoads: mounted.descriptor.acceptedRoads,
      terrainVertices: mounted.descriptor.terrainPositions.length / 3
    };
  }
  app.start();
  $('pc-backend').textContent = device.isWebGPU ? 'WebGPU' : 'WebGL 2.0';
  window.__dyrakPlayCanvasPreview = { ready: true, backend: device.isWebGPU ? 'webgpu' : 'webgl2' };
  setStatus(bridgeFixture ? 'Готово · Синтетичен OSM-формат: GPU адаптер' :
    'Готово · Самостоятелна графична демонстрация');
}
start().catch((error) => {
  console.error('PlayCanvas preview failed:', error);
  window.__dyrakPlayCanvasPreview = { ready: false, error: 'graphics-device-or-engine' };
  setStatus('3D режимът не стартира. Проверете WebGL 2.0/WebGPU поддръжката.');
});
