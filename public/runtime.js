/*
 * One browser client can run on Render (same-origin) or as an installed native
 * Capacitor bundle (absolute HTTPS backend). This file never contains secrets.
 */
const configured=typeof window!=='undefined'?window.DYRAK_SERVER_ORIGIN:'';
const local=typeof location!=='undefined'?location.origin:'http://localhost';
// Vercel runs HTTP functions but does not host persistent WebSocket rooms.
// Route this project only to its existing Render realtime service; do not
// point unrelated Vercel projects at this backend.
const projectVercel=typeof location!=='undefined'&&
  /^web-game-2multiple(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(location.hostname);
const apiOrigin=configured||(projectVercel?'https://dyrak-racing-multiplayer.onrender.com':local);
export function apiUrl(path) { return new URL(path, apiOrigin).href; }
export function wsUrl(path='/ws') {
  return apiUrl(path).replace(/^http:/,'ws:').replace(/^https:/,'wss:');
}
export function shareUrl(code) {
  return apiUrl('/?room='+encodeURIComponent(code));
}
export const isNativeBuild=typeof window!=='undefined'&&window.DYRAK_NATIVE_BUILD===true;
