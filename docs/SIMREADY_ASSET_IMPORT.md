# NVIDIA SimReady visual-only import

Source: https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/trashCan_domed_blue_b01

Creator: NVIDIA SimReady Assets, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. License text: SIMREADY_ASSET_LICENSE.txt. Source pinned to commit c87614185fef57102b9c9dc1d44b5fa7a2a5d844. LOD GLB SHA256 `5fc4469fd987efec95eae3a04230beb228cfdb487f5e1cb6a57c237fcd77647e`.

Original visual mesh 7332 triangles. Derivative 328 triangles; Z-up to Y-up, moved to ground, simplified with glTF Transform, quantized positions at 0.1 mm, retained and rotated source vertex normals, original preview diffuse color approximated, no textures or shader/runtime payloads in game. Only visual geometry used on already-mapped `amenity=waste_basket` nodes; high/ultra desktop only, at most 2 per cell, within existing 6144 triangle cap without displacing other mapped props. Not surveyed physical likeness. No OSM/physics/network/control changes.

## Small wooden bench

Source: https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/furniture_bench_woodenSmall_a01

Creator: NVIDIA SimReady Assets, CC BY 4.0; same individual license text in SIMREADY_ASSET_LICENSE.txt, equal after newline normalization (source SHA256 `9ba9550ad48438d0836ddab3da480b3b69ffa0aac7b7878b5a0039e7ab429411`); original source hashes preserved in the asset-lab manifest. LOD GLB SHA256 `61b92dda5c8c83816b327b0d84bdf4e29163501859b174273a10d149f348a932`. Source 49,870 triangles, compact derivative 248 triangles, miniature adapted to illustrative approximately 1.61 × 0.51 × 0.49 m seating. Z-up → Y-up, scale and rotate to local X-long, center and anchor at ground, retain transformed source normals, downsized albedo sampled to vertex color (not texture rendering), quantize coordinates at 0.1 mm. Desktop high/ultra <=2 benches per cell only on existing amenity=bench OSM nodes, using spare triangle budget after reserving the original placement list and earlier waste-basket budget; no added draw call, material, runtime fetch, road, physical collider, map, control or network changes. Not verified likeness of a specific surveyed bench.
