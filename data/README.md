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

## Sofia real-road snapshot

- OSM source: https://api.openstreetmap.org/api/0.6/map?bbox=23.3148,42.6896,23.3292,42.6984
- `data/sofia-osm.json`: © OpenStreetMap contributors; ODbL 1.0.
- Verified on 2026-12-03T01:10:43Z by `Import verified Sofia OSM streets` CI.
- 1107 nodes, 1175 true road segments, four connected gates on a 1190.3 m initial sector route.
- Projected local reference 42.6940°N, 23.3220°E. Sourced street names include Цар Освободител, Аксаков, Сердика and Георги С. Раковски.
- Used geography is made available under ODbL through GitHub and `GET /api/sofia`. The game physics/rendering engine code is not part of this derivative street database.
- Real 3D building height, turn legality, elevation and traffic flow are not yet represented. No claim of full-city replication.

## Additional reviewed Sofia 3D sector databases (ODbL)

When approved by the `Import authentic Sofia 3D OSM districts` workflow, the following are stored as derived ODbL street/building databases:

- `sofia-osm.json`: center, includes enriched real building polygons and signal positions.
- `sofia-lozenets-osm.json`: fixed small Lozenets district sector.
- `sofia-mladost-osm.json`: fixed small Mladost district sector.
- `sofia-lyulin-osm.json`: fixed small Lyulin district sector.

The importer is `scripts/fetch_sofia_world.mjs`, uses geographically fixed **official OSM** extracts, strips contributor IDs/changeset/timestamp metadata, keeps only topology and suitable tags, and publishes **© OpenStreetMap contributors** and the ODbL licence link. The building `heightSource` field explicitly distinguishes exact tagged height, estimates from tagged levels, and a 10-meter fallback. Bridge labels and signal locations are mapped, but the world remains physically flat and no intersection rules are enforced.
