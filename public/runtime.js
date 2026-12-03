/*
 * Browser on Render (same-origin), Vercel or project GitHub Pages,
 * and native Capacitor WebView (fixed HTTPS backend).
 * All public endpoints are allowlisted; never accept an arbitrary external
 * backend supplied through a URL query or untrusted postMessage.
 */
const configured=typeof window!=='undefined'?window.DYRAK_SERVER_ORIGIN:'';
const local=typeof location!=='undefined'?location.origin:'http://localhost';
const PAGES_BASE='/web-game-2multiple-/';
const RACING_BACKEND='https://dyrak-racing-multiplayer.onrender.com';
const projectVercel=typeof location!=='undefined'&&
  /^web-game-2multiple(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(location.hostname);
export const isGitHubPages=typeof location!=='undefined'&&
  location.protocol==='https:'&&location.hostname==='biramentv-ux.github.io'&&
  (location.pathname===PAGES_BASE.slice(0,-1)||location.pathname.startsWith(PAGES_BASE));
const apiOrigin=configured||((projectVercel||isGitHubPages)?RACING_BACKEND:local);
export function apiUrl(path) { return new URL(path,apiOrigin).href; }
export function wsUrl(path='/ws') {
  return apiUrl(path).replace(/^http:/,'ws:').replace(/^https:/,'wss:');
}
export function shareUrl(code) {
  const room=encodeURIComponent(code);
  if(isGitHubPages)return new URL(PAGES_BASE+'?room='+room,location.origin).href;
  return apiUrl('/?room='+room);
}
export function roomQrUrl(code) {
  const qr=new URL(apiUrl('/api/qr'));
  qr.searchParams.set('room',code);
  if(isGitHubPages)qr.searchParams.set('frontend','github-pages');
  return qr.href;
}
export const isNativeBuild=typeof window!=='undefined'&&window.DYRAK_NATIVE_BUILD===true;
