# Blastdust

Autospel voor de browser: **drift en race door de echte straten van Houthalen**, start in de Rafnusstraat. Gebouwd voor telefoon (iPhone, Chrome/Safari), speelbaar in portret en landschap.

**Speel: [https://vylcon.github.io/Blastdust/](https://vylcon.github.io/Blastdust/)**

## Besturing (telefoon)

- Links onder: ◀ ▶ sturen
- Rechts onder: **GAS**, **DRIFT** (handrem), **BRAKE**
- Op desktop: pijltjes/WASD + spatie voor drift

## Roadmap (stap voor stap)

1. ✅ **v1 — rijdbare wereld**: echte Houthalen-straten, gebouwen, bomen, drift-fysica, touch-besturing
2. ✅ **v2 — drift-gevoel**: quick-reset, bandensporen, bandenrook, driftscore + bestscore, motorgeluid (WebAudio), wind
3. ✅ **v3 — grafiek-upgrade**: asfalt- en betontexturen, stoepkanten, wegmarkeringen, ramen en deuren op de gevels, lantaarnpalen
4. Race- en drift-modi met checkpoint-routes, munten
5. Tuning/garage en betere automodellen

## Handover-card v3 (automatische check)

Getest in een headless iPhone-browser (WebKit, 390×844, touch), inclusief close-upverificatie:

| Check | Resultaat |
|---|---|
| Menu laadt zonder fouten, START in beeld | ✅ |
| Asfalttextuur zichtbaar op de wegen | ✅ (pixelcontrole) |
| Stoepkanten langs de weg | ✅ (lichte rand zichtbaar) |
| Middenmarkeringen (streepjeslijn) | ✅ zichtbaar |
| Ramen + deuren op gevels (verlichte ramen 's avonds) | ✅ (raster donker glas + gele ramen op close-up; 18 136 quads) |
| Lantaarnpalen langs woonstraten | ✅ (herkenbare paal op close-up) |
| Rijden + drift + skidmarks + rook na de grafiek-upgrade | ✅ (52 sporen, 21 puffs, ketting telt) |
| Score bannen + bestscore + reset | ✅ (terug op startpositie) |
| Geen console- of paginafouten | ✅ (0 fouten) |

**Nog niet gespeeld door een echt persoon.** Framerate op een echte iPhone is onbekend
(de sandbox rendert met software-GL); daar is jouw feedback voor.

## Handover-card v2 (automatische check)

Getest in een headless iPhone-browser (WebKit, 390×844, touch) met een scripted run:

| Check | Resultaat |
|---|---|
| Menu laadt zonder fouten, START in beeld | ✅ |
| START-tik → rijden, snelheid opgebouwd | ✅ (44 km/u na 3 s) |
| DRIFT inhouden → slide, ketting telt op | ✅ (drift waar, ketting 23) |
| Bandensporen op het asfalt | ✅ (58 sporen, zichtbaar op screenshot) |
| Bandenrook bij de wielen | ✅ (21 puffs actief, zichtbaar in A/B-vergelijking) |
| Score bannen na loslaten + bestscore bewaard | ✅ (score 25, best 25) |
| Reset-knop → terug op de straat, juiste richting | ✅ (snelheid 0, yaw = weg-richting) |
| Motorgeluid/WebAudio gestart | ✅ (audioContext running) |
| Geen console- of paginafouten | ✅ (0 fouten) |

**Nog niet gespeeld door een echt persoon.** Geluidsvolume, drift-gevoel en framerate op een
echte iPhone zijn niet gemeten — daar is jouw feedback voor.

## Licenties en credits

- **Kaartdata**: © [OpenStreetMap](https://www.openstreetmap.org/copyright)-bijdragers (ODbL). Wegen en gebouwen rond Houthalen/Laak, vers opgehaald bij elke build.
- **Automodel**: [renderahouse.com](https://www.renderahouse.com/blog/free-car-3d-model) — gratis voor persoonlijk en commercieel gebruik, geen attributie vereist (herschalen/lakkleur aangepast in game).
- **Boommodellen + lantaarnpaal**: [Kit Cidade Low Poly](https://github.com/kayquer/kit-cidade-lowpoly) door kayquer — **CC0 1.0**.
- **Texturen (asfalt, beton)**: [ambientCG](https://ambientcg.com) — **CC0 1.0**.
- **three.js**: MIT — lokaal meegeleverd (`assets/vendor/`), geen CDN.
- **Code van dit project**: AGPL-3.0 (zie `LICENSE`).

Geen Google-data (inclusief Street View) en geen betaalde API's worden gebruikt.
