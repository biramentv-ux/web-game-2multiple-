const BACKEND='https://dyrak-racing-multiplayer.onrender.com';
const API=new Set(['/api/health','/api/immersive3d/config','/api/atmosphere','/api/garage','/api/maps','/api/osm/sofia','/api/osm/plovdiv','/api/osm/sofia/terrain','/api/qr']);
export default {async fetch(request,env){
 const url=new URL(request.url); const ws=url.pathname==='/ws';
 if(ws || API.has(url.pathname)){
  if(ws && (request.method!=='GET'||request.headers.get('Upgrade')?.toLowerCase()!=='websocket'))return new Response('WebSocket required',{status:426});
  if(!ws && !['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
  const target=new URL(url.pathname+url.search,BACKEND);
  const headers=new Headers(request.headers);headers.delete('host');headers.delete('authorization');headers.delete('cookie');
  const upstream=new Request(target.href,{method:request.method,headers,redirect:'manual'});
  // The upstream WebSocket response is returned without terminating or changing the game protocol.
  return fetch(upstream,{redirect:'manual'});
 }
 if(url.pathname.startsWith('/api/'))return new Response('Not found',{status:404});
 if(url.pathname==='/'){url.pathname='/index.html'; return env.ASSETS.fetch(new Request(url.href,request));}
 return env.ASSETS.fetch(request);
}};
