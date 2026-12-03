# Plovdiv OpenStreetMap road snapshot (ODbL 1.0)

**© OpenStreetMap contributors**. This directory contains a *derived street-geometry database*, not a procedural map and not OpenAI/EA assets.

- Source: `https://api.openstreetmap.org/api/0.6/map?bbox=24.742,42.139,24.756,42.1483`
- Extracted: 2026-12-03T01:00:03Z by GitHub Actions `plovdiv-import.yml`.
- Projection: meters relative to 42.14365°N, 24.749°E.
- Preview sector: only part of **central Plovdiv**, not the whole city.
- Snapshot file: `plovdiv-osm.json`, with 790 nodes, 854 real drivable street segments, a 2392.6m connected route and four checkpoints.
- Provenance/licensing: **ODbL 1.0**. See [OpenStreetMap copyright and attribution](https://www.openstreetmap.org/copyright).
- Adapted street geometry is available under the applicable ODbL database terms by cloning this repository or querying the game endpoint `GET /api/plovdiv`.
- The game engine, invented vehicles and procedural building meshes are distinct original code and artwork, not OSM database content.
- Public road names and road geometries reflect the downloaded OSM snapshot and may change; they **are not a navigation service**, do not provide live traffic, verified legal turn restrictions, exact 3D building footprints or street-safety guidance.
- No physical racing on public streets is endorsed. This is a closed virtual-game environment.

To refresh **verified** real data, rerun `Import verified Plovdiv OSM streets` in GitHub Actions. The importer refuses missing/invalid street geometry and runs all game tests before committing the replacement, so a failed API call never silently writes a fictional street map.
