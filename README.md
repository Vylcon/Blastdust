# Blastdust

A 3D arcade drift + street-racing game for the browser, inspired by drift games like CarX. Drive the real streets of Houthalen (start: the Rafnusstraat, Laak), chase drift scores, or race a checkpoint loop against the clock. Built with plain HTML, CSS, and JavaScript on Three.js (loaded via CDN import map) — no build step.

> An original game. Not affiliated with CarX Technologies.

## Modes

| Mode | What it is |
| --- | --- |
| **Open World** | Free roam over the real street network of Houthalen-Laak. Collect coins, drift anywhere — grass kills your combo. |
| **Street Race** | Time trial over a ~1 km loop from the Rafnusstraat through Laak. Pass the yellow checkpoint rings in order; best time is saved in your browser. |
| **Drift Circuit** | 3 laps on the closed circuit: pure drift scoring with combo multipliers up to x5. |

## Garage and progression

- Three cars with different power, top speed, grip, and steering feel (browse with ← →).
- Coins earned from drifting, pickups, and races buy upgrades: **Q** engine, **E** grip, **T** tires (5 levels each). Coins and upgrades persist in `localStorage`.
- **G** loads a GPX file: its track becomes a custom checkpoint race (raced in Street Race mode).

## Controls

| Action | Input |
| ------ | ----- |
| Steer | Arrow keys / A D |
| Throttle / brake | Arrow up-down / W S |
| Handbrake (drift!) | Space |
| Reset to road | R |
| Back to garage | Esc |
| Pick mode | 1 - 3 |
| Buy upgrades (garage) | Q / E / T |
| Load GPX route (garage) | G |
| Start | Enter |

## Play

Open `index.html` in a browser (Firefox or Chrome recommended), or serve the folder:

```bash
python3 -m http.server 8000
```

Direct CDN link (jsDelivr, may cache up to 12 h): <https://cdn.jsdelivr.net/gh/Vylcon/Blastdust@main/index.html>

You can also host it yourself with GitHub Pages: repo *Settings → Pages → Deploy from branch → main / root*.

## Tech

- Three.js 0.160 via jsDelivr import map (`three`, `three/addons/`), GLTFLoader for the car.
- Chase camera with look-ahead and crash shake, orbit camera during the countdown.
- Buildings extruded from OSM footprints with vertex-colored walls/roofs; roads are merged texture-mapped ribbons.
- Instanced coins (spinning), instanced skid marks (2400 ring buffer), checkpoint torus rings.
- Minimap drawn on a separate 2D canvas.

## Assets

- Car model: procedural low-poly GLB built with the kiln skill (paint color keyed for tinting).
- Asphalt and grass: seamless materials generated with the loom texture DSL.
- Sound effects and menu music: synthesized with the chirp audio DSL, OGG format — best in Firefox/Chrome.
- See `ART.md` and `AUDIO.md` for the full asset registration.

## Data and licenses

- Map data (streets, building footprints): © OpenStreetMap contributors, ODbL — via the Overpass API (roads and buildings around Rafnusstraat, Houthalen-Helchteren).
- No Google data (including Street View) is used anywhere in this project.
