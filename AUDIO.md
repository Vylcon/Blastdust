# AUDIO.md — asset registration (Blastdust)

All sounds are synthesized with the chirp audio DSL (original, no samples, no external libraries). Format: OGG Vorbis, converted from WAV, peaks checked — no clipping.

| File | Bytes | Sound | Used for |
| --- | --- | --- | --- |
| `assets/audio/engine.ogg` | 10,428 | looped engine rumble | playback rate follows speed while driving |
| `assets/audio/skid.ogg` | 18,098 | looped tire skid | volume follows drift intensity |
| `assets/audio/crash.ogg` | 11,034 | impact crash | building collision (0.7 s cooldown) |
| `assets/audio/click.ogg` | 6,463 | UI click | garage navigation, respawn, Esc |
| `assets/audio/beep.ogg` | 7,052 | countdown beep / checkpoint blip | 3-2-1 countdown, street-race checkpoints, denied upgrade |
| `assets/audio/go.ogg` | 10,637 | start chime | countdown end |
| `assets/audio/lap.ogg` | 8,177 | lap chime | drift-circuit lap complete |
| `assets/audio/bank.ogg` | 6,819 | coin pickup | coin collection, bought upgrade |
| `assets/audio/menu.ogg` | 67,001 | 8-bar menu song, looped | garage screen |

## Mixing

- Menu song loops at 0.30 volume in the garage; paused during a race.
- Engine loops at 0.18 volume, rate 0.6–1.5× mapped to speed/top-speed ratio.
- Skid loops at up to 0.50 volume, scaled by lateral slip.
