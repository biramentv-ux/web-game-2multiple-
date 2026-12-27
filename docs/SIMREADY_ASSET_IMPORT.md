# NVIDIA SimReady visual-only import

Source: https://huggingface.co/datasets/nvidia/simready-assets/tree/c87614185fef57102b9c9dc1d44b5fa7a2a5d844/trashCan_domed_blue_b01

Creator: NVIDIA SimReady Assets, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. License text: SIMREADY_ASSET_LICENSE.txt. Source pinned to commit c87614185fef57102b9c9dc1d44b5fa7a2a5d844. LOD GLB SHA256 `5fc4469fd987efec95eae3a04230beb228cfdb487f5e1cb6a57c237fcd77647e`.

Original visual mesh 7332 triangles. Derivative 328 triangles; Z-up to Y-up, moved to ground, simplified with glTF Transform, quantized positions at 0.1 mm, retained and rotated source vertex normals, original preview diffuse color approximated, no textures or shader/runtime payloads in game. Only visual geometry used on already-mapped `amenity=waste_basket` nodes; high/ultra desktop only, at most 2 per cell, within existing 6144 triangle cap without displacing other mapped props. Not surveyed physical likeness. No OSM/physics/network/control changes.
