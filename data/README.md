# Geospatial data, licences and attribution

This directory contains independent data sources, not project-owned artwork.

## data/osm/sofia
Data source: OpenStreetMap contributors; Bulgaria Geofabrik 2026-12-01 extract. Licence: Open Database License (ODbL 1.0).
- https://www.openstreetmap.org/copyright
- https://opendatacommons.org/licenses/odbl/1-0/
- https://download.geofabrik.de/europe/bulgaria.html

The compressed road graph is an adapted OSM database. It is not licensed under the root repository's Apache software licence. Redistribution of it and any derivative database must follow the ODbL including attribution, share-alike and database availability obligations. Source SHA256 and importer details are included in the road graph header and qa_report.json.

## data/terrain
Source: Copernicus DEM GLO-30, N42 E023 GeoTIFF. Original data terms:
- https://registry.opendata.aws/copernicus-dem/
- https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM

Attribution: Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.

Elevation is a measured 30m DSM, not a road-deck survey, a bridge clearance verification or a digital terrain model. Its licence remains independent from the ODbL road network and the project software licence. Source SHA256 and specific bbox/coverage QA are in the terrain metadata.

Physical road geometry requiring surveyed deck heights, lane connectivity and bridge clearance has NOT been fabricated or distributed.
