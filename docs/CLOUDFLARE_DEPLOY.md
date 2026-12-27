# Cloudflare static frontend deployment (free plan)

Build from a verified commit: `npm ci --no-audit --no-fund`, `npm run check`, `npm test`, `node scripts/build_cloudflare.mjs`. Deploy `wrangler.jsonc` only after those checks pass. Cloudflare serves original public assets and pinned vendors at root; the Worker forwards only the explicit read-only API set and WebSocket upgrade to the unchanged Render service. No simulation, GPS, OSM, controller, game protocol or backend changes. The worker's production domain must be verified before custom-domain changes. Vercel and GitHub Pages remain untouched. No paid plans, secrets, R2 or Durable Objects.

Test the public deployment-info SHA, asset hashes, Render health, API and WebSocket handshake, Plovdiv and Sofia smoke tests; do not treat a software-WebGL browser run as physical-device validation. Retain the previous host until all required checks are green.
