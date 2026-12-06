# Blastdust

An arcade drift + street-racing game for the browser, inspired by drift games like CarX. Drive the real streets of Houthalen (start: the Rafnusstraat, Laak), chase drift scores, or race a checkpoint loop against the clock. Built from scratch with plain HTML, CSS, and JavaScript — no build step, no dependencies.

> An original game. Not affiliated with CarX Technologies.

## Modes

| Mode | What it is |
| --- | --- |
| **Open World** | Free roam over the real street network of Houthalen-Laak. Collect coins, drift anywhere — grass kills your combo. |
| **Street Race** | Time trial over a ~1 km loop from the Rafnusstraat through Laak. Pass the checkpoints in order; best time is saved in your browser. |
| **Drift Circuit** | The closed circuit: pure drift scoring with combo multipliers up to x5. |

## Garage and progression

- Three cars with different power, top speed, grip, and steering feel.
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

## Assets

- Car sprites: AI-generated, chroma-keyed to transparent PNGs.
- Asphalt and grass: seamless materials generated with the loom texture DSL (albedo tiles).
- Sound effects and menu music: synthesized with the chirp audio DSL (engine, skid, crash, UI, countdown, chimes), OGG format — best in Firefox/Chrome.

## Data and licenses

- Map data (streets): © OpenStreetMap contributors, ODbL — via the Overpass API (roads and building footprints around Rafnusstraat, Houthalen-Helchteren).
- No Google data (including Street View) is used anywhere in this project.

## Play

Open `index.html` in a browser (Firefox or Chrome recommended), or serve the folder:

```bash
python3 -m http.server 8000
```
