# Dyrak Racing: repository instructions for coding agents

This is the existing Dyrak Racing multiplayer project. Do NOT scaffold or replace it.

## P0: compatibility is non-negotiable

- Rendering quality Low/Medium/High/Ultra may change only presentation (LOD, shaders, shadows, textures, lighting, post-FX, resolution).
- Never change real OSM/GPS road coordinates, one-way routing, lane/bridge topology, DEM/survey provenance or physical collision surfaces as a side effect of graphics work.
- Never change server-authoritative physics, deterministic vehicle simulation, input packet filtering, 10-player room snapshots, reconnect protocol or network synchronization as a side effect of graphics work.
- Keep controls W forward, S reverse, A left, D right, Space brake, and preserve mobile touch/gyro features.
- Do not introduce external assets or third-party licenses without verifying redistribution and attribution requirements.

## OpenGame integration

OpenGame runs only as an explicitly invoked local development tool, never in the browser or CI by default. Follow `docs/OPENGAME_CODING_AGENT_BG.md`. The optional launcher permits changes only under `public/` (excluding sensitive runtime/physics/network/world files) and `docs/`. It cannot directly touch `src/`, `data/`, tests, dependencies or CI. Any wider refactor requires a separate manually reviewed PR. See the opt-in hourly publication procedure in `docs/OPENGAME_CODING_AGENT_BG.md`.

## Required validation

- `npm run check` and `npm test` must pass on the proposed branch.
- The graphics contract test (`tests/graphics_compatibility_contract.test.js`) must remain intact and pass.
- Validate real-city topology, network synchronization and reconnect before considering graphics changes releasable.
- AI output remains uncommitted by default. Only explicitly opted-in OpenGame visual-only changes may be committed to isolated branches and proposed as PRs; guarded GitHub Actions may merge after exact-SHA CI success and an allowlist check. Protected gameplay/OSM/network paths, CI bypass, direct main pushes, DNS changes and engine restarts are forbidden.
