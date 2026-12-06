# ART.md — asset registration (Blastdust 3D)

All art is original. Nothing is copied from CarX, Blast-and-Dust, or any other game.

## 3D car model

| File | Tool | Content | Checks |
| --- | --- | --- | --- |
| `assets/models/car.glb` | kiln (procedural GLB builder) | Low-poly drift car: body, cabin, 4 wheels (wheelbase ±1.4 m, track ±0.93 m), keyed paint color `#dfe3ea` so the garage can tint it per car | 472 triangles, 38,612 bytes, loads via GLTFLoader; procedural fallback box car if the GLB fails |

## Textures (loom, seamless)

| File | Size | Tiling | Used for |
| --- | --- | --- | --- |
| `assets/asphalt.jpg` | 4,832 bytes, 512×512 | repeat every 3 m along roads (UV v = length/3) | road ribbons |
| `assets/grass.jpg` | 32,440 bytes, 512×512 | repeat 600×600 over the 9000 m ground plane | terrain |

Seamlessness checked by tiling the albedo edge-to-edge (no visible seams).

## Map data (not art, but geometry source)

- `assets/map.js` — roads (109) + building footprints (649) + race loop (93 checkpoints) + coin route (46), projected around Rafnusstraat (51.0455470, 5.3924296) at 5 px/m.
- Source: © OpenStreetMap contributors (ODbL), fetched via the Overpass API.

## Removed with the 2D version

- `assets/car-white.png`, `car-orange.png`, `car-green.png` (AI-generated 2D sprites) — replaced by the 3D model.
