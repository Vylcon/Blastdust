# Blastdust Drift

An arcade top-down drift racing game for the browser, inspired by drift games like CarX — built from scratch with plain HTML, CSS, and JavaScript. No build step, no dependencies.

> An original fan-made game. Not affiliated with CarX Technologies.

All art in `assets/` (car sprites, asphalt and grass textures) is AI-generated and integrated at runtime: the track is stroked with a real asphalt pattern, the world is tiled with grass, and each car renders as a proper top-down sprite with transparency, plus a drop-shadowed preview in the garage.

## Play

Open `index.html` in any browser, or serve the folder:

```bash
python3 -m http.server 8000
```

## Controls

| Action | Input |
| ------ | ----- |
| Steer | Arrow keys / A D |
| Throttle | Arrow up / W |
| Brake / reverse | Arrow down / S |
| Handbrake (drift!) | Space |
| Reset to track | R |
| Pick car | 1 - 3 |
| Start / back to garage | Enter |

## How it plays

- **Garage**: three cars with different power, top speed, and grip. The loose one drifts hardest.
- **Drift scoring**: slide the rear out to bank drift points; keep the slide alive to grow the combo multiplier up to x5.
- **Grass** kills your pending combo, so stay on the asphalt.
- **3 laps** per race; lap and best-lap timers in the HUD.
- Persistent tire marks stay on the track so you can trace your lines.

## Tech

Single canvas render loop with a skid-mark layer, Catmull-Rom spline track, and a simple longitudinal/lateral grip model for drift physics. Engine hum via the Web Audio API.
