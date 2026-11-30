/*
 * One browser client can run on Render (same-origin) or as an installed native
 * Capacitor bundle (absolute HTTPS backend). This file never contains secrets.
 */
const configured=typeof window!=='undefined'?window.DYRAK_SERVER_ORIGIN:'';
const local=typeof location!=='undefined'?location.origin:'http://localhost';
const apiOrigin=configured||local;
export function apiUrl(path) { return new URL(path, apiOrigin).href; }
export function wsUrl(path='/ws') {
  return apiUrl(path).replace(/^http:/,'ws:').replace(/^https:/,'wss:');
}
export function shareUrl(code) {
  return apiUrl('/?room='+encodeURIComponent(code));
}
export const isNativeBuild=typeof window!=='undefined'&&window.DYRAK_NATIVE_BUILD===true;
