# Surveyed bridges and lanes: production input only

No authentic surveyed Sofia bridge decks, undersides, road clearances, or exact lane centerlines are included in this repository. Do not populate these production paths with fabricated data.

- sofia_decks.json: generated **only** via scripts/import_survey.cjs from licensed independent survey observations plus their immutable evidence file and exact SHA-256. Includes deck and soffit triangles, measured clearance observations, source licence/provenance, datum and coverage report.
- sofia_lanes.json: generated **only** via scripts/import_lane_survey.cjs from independently measured lane geometries with the original evidence file.
- The supplied Copernicus GLO-30 **DSM** is a sampled surface model, not road deck/DTM geometry.
- OSM layer, bridge=yes, maxheight and turn:lanes metadata are not substitute for measured 3D surfaces.
- Importers verify checksum consistency and topology, not the independent authenticity of the supplier. Licensed redistribution and surveyor signoff must be reviewed before production release.

Developer test fixtures are intentionally generated **in memory or temporary files only**, never added here as real geographic content.

Details: ../../docs/SOFIA_3D_CONTACTS_SURVEY_LANES_BG.md
