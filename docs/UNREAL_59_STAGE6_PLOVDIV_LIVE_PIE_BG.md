# Unreal Stage 6: first live native Plovdiv 3×3 PIE render (13.12.2026)

**Target:** DyrakARMYS, NVIDIA RTX 3090 24 GiB VRAM, installed Unreal Engine 5.9 Preview 2, Epic CL 60738873.

## Verified operation on the actual machine
- Started the existing verified Stage 5 Unreal editor as **PID 21196** using `-ModelContextProtocolPort=8001`. The original Unreal pilot Editor **PID 10040 remained running** and was not restarted.
- Invoked Unreal's own loopback MCP endpoint (`127.0.0.1:8001/mcp`) to create a **dedicated non-World-Partition QA level**: `/Game/QA/PlovdivCenter_VisualOnly`. Added one `ADyrakPlovdivVisualStreamer` actor with `bFollowCamera=false`, `StreamingRadiusInTiles=1`. Saved the native `.umap` after PIE through the Unreal asset API.
- Started a genuine Unreal **Play-In-Editor** session. The stage5 manifest validated; the renderer constructed **9 Plovdiv tile visual meshes** in the Center neighborhood (3×3 radius). Each logged 512 terrain triangles with independently varying OSM street geometry. Additional Sofia preview and visually assembled 97-part CarConcept ran from the original preview GameMode; they are not the Plovdiv driving implementation.
- Captured a **real Unreal offscreen Lit render of the PIE world, 1280×720**, using the camera snapshot `(120000,-145000,100000)` cm with rotation `(-27.5°,135°,0°)` and FOV 88°. This is a technical test image, **not an AI visualization or a photogrammetry claim**. The actor is visual-only; no active collision or live multiplayer.

## Exact QA artifacts
| Artifact | SHA-256 |
| --- | --- |
| `unreal/DyrakRacingUE/Content/QA/PlovdivCenter_VisualOnly.umap` | `558a3d234c60652c8dce7b0329e3fdc4bab9c1067fd560325ca4cc8f53597afd` |
| `docs/evidence/unreal-stage6-plovdiv-center-3x3-qa.png` | `2f151b01e9db4e86515cbf2f0259f2a6c0565fddd99af4bd7f2fc073e81909f3` |

The parent Stage 5 map extraction remains **470 original OSM visual tiles**, SHA-verified, sourced from the audited 2026-12-01 Geofabrik Bulgaria snapshot. License: **© OpenStreetMap contributors, ODbL 1.0**. Source coverage is the existing **urban bbox**, NOT independently confirmed full municipal coverage. No original road graph, DEM/DSM authority, collision surfaces, game input, web runtime, server, networking, DNS or Pages are modified in this stage.

## Gaps and next gate
This is a low-detail visual mesh and a first live City Center capture. The default preview GameMode is still Sofia/CarConcept, the Plovdiv streamer is manually added in the QA map only, the buildings/trees/lamps have not yet been rendered as real native 3D assets, and there is no driving/multiplayer parity. No VRAM/FPS/P95-P99 performance acceptance, 4-district seam review, source-licensed photographic texture audit or 10-phone soak has been completed.

The Stage 6 work is **stacked on Stage 5 PR #75**, which depends on Stage 4 #74, Stage 3 #73 and Stage 2 #72. Keep this PR draft until exact-head CI and independent visual/security/licensing review are done. Do not fast-forward or merge any later stage ahead of prerequisites. The main public game remains Three.js.
