/* Dyrak Racing PWA app-shell only. Live multiplayer always requires online WSS.
 * Network-first to avoid silently running an obsolete client against the server.
 */
const CACHE='dyrak-racing-shell-v0.66.0-independent-racing-plovdiv-urban-services-simready-wastebasket-wooden-bench-fountain-basin-plovdiv-facades-tubular-bike-racks-chamfered-bus-stop-signs-recessed-drinking-water-bowls-angled-parking-terminals-framed-information-boards-vending-cabinet-detail-sloped-shelter-roofs-green-area-tones-maritsa-ripples-green-microtexture-slatted-fallback-benches-recessed-fallback-bins-plovdiv-tree-bark-canopy-grain-atmosphere-static-cache-radar-projection-cache-garage-reduced-motion-spatial-probe-recovery-postfx-native-fallback';
const SHELL=[
  '/','/immersive3d.html','/immersive3d.css','/immersive3d.js','/immersive3d_presets.js','/styles.css','/game.js','/graphics.js','/car_lod_policy.js','/graphics4_policy.js','/graphics4_shadows.js','/graphics4_meshopt.js','/graphics5_cars.js','/graphics5_weather.js','/graphics6_webgpu.js','/graphics_qa_report.js','/city_world.js',
  '/career.js','/garage_art.js','/garage_3d.js','/garage_3d_preview.js','/garage_reflections.js','/vehicle_city_reflections.js','/drive2_network.js','/drive2_replay.js',
  '/assets/garage/manifest.json','/assets/vehicles3d/manifest.json','/assets/vehicles3d-meshopt/manifest.json',
  '/vector_garage.js','/assets/vector-badges/manifest.json','/assets/vector-badges/racing-crest.svg',
  '/assets/garage/street-fox.svg','/assets/garage/iron-v8.svg','/assets/garage/aero-r.svg','/polyfork.js','/vortex_gt.js','/obsidian_rs.js','/khronos_car.js','/atmosphere.js','/celestial_sky.js','/road_microdetail.js','/mobile.js','/keyboard_controls.js','/touch_controls.js','/audio.js','/settings.js','/runtime.js',
  '/osm_world.js','/city_osm_features.js','/plovdiv_mapped_objects.js','/plovdiv_mapped_objects_data.js','/plovdiv_green_areas.js','/plovdiv_green_areas_data.js','/plovdiv_maritsa.js','/plovdiv_maritsa_data.js','/plovdiv_landmarks.js','/plovdiv_landmarks_data.js','/plovdiv_shelters.js','/plovdiv_shelters_data.js','/plovdiv_urban_services.js','/plovdiv_urban_services_data.js','/sofia_streetscape.js','/sofia_materials.js','/sofia_radar.js',
  '/sofia_facade_pbr.js','/sofia_pedestrians.js','/graphics_pacing.js',
  '/sofia_roof_shapes.js','/sofia_lighting.js',
  '/sofia_spatial_reflections.js','/sofia_building_colors.js',
  '/postfx.js','/postfx_policy.js','/vendor/postprocessing.module.js',
  '/sofia_urban_policy.js','/sofia_city_assets.js','/assets/urban/manifest.json',
  '/vendor/three.module.js','/vendor/three.core.js','/vendor/addons/loaders/GLTFLoader.js','/vendor/addons/libs/meshopt_decoder.module.js',
  '/vendor/addons/utils/BufferGeometryUtils.js','/manifest.webmanifest','/icon.svg'
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(
    keys.filter(key=>key.startsWith('dyrak-racing-shell-')&&key!==CACHE)
      .map(key=>caches.delete(key))
  )).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  // A Pages subdirectory and the root-installed app must not cache one another.
  const scope=new URL(self.registration.scope);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const pathname='/'+url.pathname.slice(scope.pathname.length);
  if(pathname.startsWith('/api/')||pathname==='/api'||pathname==='/ws')return;
  event.respondWith(fetch(req).then(response=>{
    if(response.ok){
      const copy=response.clone();
      event.waitUntil(caches.open(CACHE).then(cache=>cache.put(req,copy)));
    }
    return response;
  }).catch(async()=>await (await caches.open(CACHE)).match(req)||Response.error()));
});
