(() => {
  "use strict";

  const W = 960;
  const H = 600;
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const hudSpeed = document.getElementById("hud-speed");
  const hudLap = document.getElementById("hud-lap");
  const hudTime = document.getElementById("hud-time");
  const hudDrift = document.getElementById("hud-drift");
  const hudScore = document.getElementById("hud-score");
  const overlay = document.getElementById("overlay");
  const ovTitle = document.getElementById("ov-title");
  const ovBody = document.getElementById("ov-body");
  const ovHint = document.getElementById("ov-hint");
  const gpxFile = document.getElementById("gpx-file");

  const CARS = [
    { name: "SILVER GT", color: "#e8ecf4", sprite: "assets/car-white.png", power: 340, top: 460, grip: 5.5, steer: 2.7, blurb: "Balanced all-rounder" },
    { name: "DUST KING", color: "#ff8b3d", sprite: "assets/car-orange.png", power: 300, top: 420, grip: 3.6, steer: 3.1, blurb: "Loose tail, huge drifts" },
    { name: "NIGHTFOX", color: "#7dd87d", sprite: "assets/car-green.png", power: 400, top: 520, grip: 4.7, steer: 2.4, blurb: "Fast but demanding" },
  ];

  const IMAGES = {};
  let grassPattern = null;
  let asphaltPattern = null;
  for (const c of CARS) {
    const img = new Image();
    img.src = c.sprite;
    IMAGES[c.sprite] = img;
  }
  const texGrass = new Image();
  const texAsphalt = new Image();
  texGrass.src = "assets/grass.jpg";
  texAsphalt.src = "assets/asphalt.jpg";
  texGrass.onload = () => {
    grassPattern = ctx.createPattern(texGrass, "repeat");
  };
  texAsphalt.onload = () => {
    asphaltPattern = ctx.createPattern(texAsphalt, "repeat");
  };

  const SFX = {};
  let audioReady = false;
  for (const n of ["engine", "skid", "crash", "click", "beep", "go", "lap", "bank", "menu"]) {
    const a = new Audio();
    a.src = `assets/audio/${n}.ogg`;
    a.preload = "auto";
    SFX[n] = a;
  }
  function initAudio() {
    if (audioReady) return;
    audioReady = true;
    SFX.menu.loop = true;
    SFX.menu.volume = 0.3;
    SFX.menu.play().catch(() => {});
  }
  function sfx(name, vol = 1) {
    if (!audioReady) return;
    const el = SFX[name].cloneNode();
    el.volume = vol;
    el.play().catch(() => {});
  }

  const STATE = { GARAGE: 0, COUNTDOWN: 1, PLAYING: 2, FINISHED: 3 };
  const MODES = [
    { key: "DRIFT", label: "DRIFT CIRCUIT", desc: "Closed circuit, pure drift scoring" },
    { key: "OPEN", label: "OPEN WORLD", desc: "Free roam the real streets of Houthalen — collect coins, drift anywhere" },
    { key: "RACE", label: "STREET RACE", desc: "Time trial loop from the Rafnusstraat through Laak" },
  ];
  const UPG_DEFS = [
    { key: "power", label: "ENGINE", stat: "Power / top speed" },
    { key: "grip", label: "GRIP", stat: "Cornering grip" },
    { key: "tires", label: "TIRES", stat: "Steering response" },
  ];
  const UPG_MAX = 5;

  let state = STATE.GARAGE;
  let modeIndex = 1;
  let carIndex = 0;
  let gpxCourse = null;

  let coinsBank = Number(localStorage.getItem("bd-coins") || 0);
  let upg = JSON.parse(localStorage.getItem("bd-upg") || '{"power":0,"grip":0,"tires":0}');
  let bestRace = Number(localStorage.getItem("bd-best") || 0);

  const car = { x: 0, y: 0, angle: 0, vx: 0, vy: 0, speedKmh: 0 };
  let world = null;
  let skids = [];
  let particles = [];
  let stars = [];
  for (let i = 0; i < 70; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: 0.3 + Math.random() });

  let lap = 1;
  let lapTime = 0;
  let raceTime = 0;
  let cpIndex = 0;
  let sessionCoins = 0;
  let pending = 0;
  let multiplier = 1;
  let driftIdle = 0;
  let countdown = 0;
  let crashCooldown = 0;
  let shake = 0;
  let cam = { x: 0, y: 0 };

  function carStats() {
    const c = CARS[carIndex];
    return {
      power: c.power * Math.pow(1.07, upg.power),
      top: c.top * Math.pow(1.05, upg.power),
      grip: c.grip * Math.pow(1.06, upg.grip),
      steer: c.steer * Math.pow(1.05, upg.tires),
    };
  }

  function upgCost(lvl) {
    return 150 * Math.pow(2, lvl);
  }

  function saveProgress() {
    localStorage.setItem("bd-coins", String(coinsBank));
    localStorage.setItem("bd-upg", JSON.stringify(upg));
  }

  function catmullRom(pts, samplesPerSeg) {
    const out = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let t = 0; t < samplesPerSeg; t++) {
        const u = t / samplesPerSeg;
        const u2 = u * u;
        const u3 = u2 * u;
        out.push([
          0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
        ]);
      }
    }
    return out;
  }

  const TRACK_WIDTH = 88;
  const CONTROL_POINTS = [
    [160, 300],
    [210, 140],
    [430, 90],
    [650, 125],
    [830, 210],
    [815, 390],
    [640, 480],
    [430, 425],
    [300, 490],
    [165, 465],
  ];
  const CIRCUIT = catmullRom(CONTROL_POINTS, 24);
  const CN = CIRCUIT.length;

  function nearestOnCircuit(x, y) {
    let best = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < CN; i += 2) {
      const dx = CIRCUIT[i][0] - x;
      const dy = CIRCUIT[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        bestIdx = i;
      }
    }
    return { dist: Math.sqrt(best), idx: bestIdx };
  }

  function segDist2(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + dx * t;
    const qy = ay + dy * t;
    return (px - qx) ** 2 + (py - qy) ** 2;
  }

  function buildStreetWorld(course) {
    const roads = MAP.roads;
    const segs = [];
    for (let r = 0; r < roads.length; r++) {
      const p = roads[r].p;
      for (let i = 0; i < p.length - 1; i++) {
        segs.push({ r, i, ax: p[i][0], ay: p[i][1], bx: p[i + 1][0], by: p[i + 1][1], w: roads[r].w });
      }
    }
    const grid = new Map();
    const CELL = 160;
    const addToGrid = (key, item) => {
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(item);
    };
    for (const s of segs) {
      const x0 = Math.min(s.ax, s.bx);
      const x1 = Math.max(s.ax, s.bx);
      const y0 = Math.min(s.ay, s.by);
      const y1 = Math.max(s.ay, s.by);
      for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
        for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
          addToGrid(cx + "," + cy, { type: "seg", s });
        }
      }
    }
    const bgrid = new Map();
    for (let b = 0; b < MAP.buildings.length; b++) {
      const bd = MAP.buildings[b];
      for (let cx = Math.floor(bd.b[0] / CELL); cx <= Math.floor(bd.b[2] / CELL); cx++) {
        for (let cy = Math.floor(bd.b[1] / CELL); cy <= Math.floor(bd.b[3] / CELL); cy++) {
          addToGrid.call(null, cx + "," + cy, { type: "bld", b: bd });
        }
      }
      bd.grid = new Set();
      for (let cx = Math.floor(bd.b[0] / CELL); cx <= Math.floor(bd.b[2] / CELL); cx++) {
        for (let cy = Math.floor(bd.b[1] / CELL); cy <= Math.floor(bd.b[3] / CELL); cy++) {
          bd.grid.add(cx + "," + cy);
        }
      }
    }
    for (const bd of MAP.buildings) delete bd.grid;

    const roadBB = [];
    for (const r of roads) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of r.p) {
        x0 = Math.min(x0, p[0]);
        y0 = Math.min(y0, p[1]);
        x1 = Math.max(x1, p[0]);
        y1 = Math.max(y1, p[1]);
      }
      roadBB.push([x0 - r.w, y0 - r.w, x1 + r.w, y1 + r.w]);
    }

    const coins = [];
    for (const r of roads) {
      let acc = Math.random() * 90;
      for (let i = 0; i < r.p.length - 1; i++) {
        const a = r.p[i];
        const b = r.p[i + 1];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy);
        while (acc + 95 <= len) {
          const t = (acc + 95) / len;
          coins.push([a[0] + dx * t + (Math.random() - 0.5) * 10, a[1] + dy * t + (Math.random() - 0.5) * 10, true]);
          acc += 95;
        }
        acc -= len;
      }
    }

    const start = MAP.start;
    let bestD = Infinity;
    let heading = 0;
    for (const s of segs) {
      const d2 = segDist2(start[0], start[1], s.ax, s.ay, s.bx, s.by);
      if (d2 < bestD) {
        bestD = d2;
        heading = Math.atan2(s.by - s.ay, s.bx - s.ax);
      }
    }

    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const bb of roadBB) {
      bx0 = Math.min(bx0, bb[0]);
      by0 = Math.min(by0, bb[1]);
      bx1 = Math.max(bx1, bb[2]);
      by1 = Math.max(by1, bb[3]);
    }

    return {
      type: "streets",
      segs,
      grid,
      CELL,
      roadBB,
      coins,
      start,
      heading,
      course: course || MAP.course,
      customCourse: !!course,
      bounds: [bx0 - 60, by0 - 60, bx1 + 60, by1 + 60],
    };
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function surfaceStreets(world, x, y) {
    const cx = Math.floor(x / world.CELL);
    const cy = Math.floor(y / world.CELL);
    let best2 = Infinity;
    let bestW = 20;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const cell = world.grid.get(cx + ox + "," + (cy + oy));
        if (!cell) continue;
        for (const it of cell) {
          if (it.type !== "seg") continue;
          const d2 = segDist2(x, y, it.s.ax, it.s.ay, it.s.bx, it.s.by);
          if (d2 < best2) {
            best2 = d2;
            bestW = it.s.w;
          }
        }
      }
    }
    const onRoad = best2 < (bestW / 2 + 4) ** 2;
    let hit = false;
    for (let ox = -1; ox <= 1 && !hit; ox++) {
      for (let oy = -1; oy <= 1 && !hit; oy++) {
        const cell = world.grid.get(cx + ox + "," + (cy + oy));
        if (!cell) continue;
        for (const it of cell) {
          if (it.type !== "bld") continue;
          if (x < it.b.b[0] - 6 || x > it.b.b[2] + 6 || y < it.b.b[1] - 6 || y > it.b.b[3] + 6) continue;
          if (pointInPoly(x, y, it.b.p)) {
            hit = true;
            break;
          }
        }
      }
    }
    return { onRoad, hit, name: "" };
  }

  function surfaceCircuit(x, y) {
    const info = nearestOnCircuit(x, y);
    return { onRoad: info.dist < TRACK_WIDTH / 2, hit: false, name: "" };
  }

  function placeCar() {
    if (world.type === "streets") {
      car.x = world.start[0];
      car.y = world.start[1];
      car.angle = world.heading;
    } else {
      car.x = CIRCUIT[0][0];
      car.y = CIRCUIT[0][1];
      car.angle = Math.atan2(CIRCUIT[4][1] - CIRCUIT[0][1], CIRCUIT[4][0] - CIRCUIT[0][0]);
    }
    car.vx = 0;
    car.vy = 0;
    car.speedKmh = 0;
    cam.x = car.x;
    cam.y = car.y;
  }

  function respawn() {
    if (world.type === "streets") {
      const s = surfaceStreets(world, car.x, car.y);
      let best2 = Infinity;
      let bx = car.x;
      let by = car.y;
      let bang = car.angle;
      const cx = Math.floor(car.x / world.CELL);
      const cy = Math.floor(car.y / world.CELL);
      for (let ox = -2; ox <= 2; ox++) {
        for (let oy = -2; oy <= 2; oy++) {
          const cell = world.grid.get(cx + ox + "," + (cy + oy));
          if (!cell) continue;
          for (const it of cell) {
            if (it.type !== "seg") continue;
            const d2 = segDist2(car.x, car.y, it.s.ax, it.s.ay, it.s.bx, it.s.by);
            if (d2 < best2) {
              best2 = d2;
              const len2 = (it.s.bx - it.s.ax) ** 2 + (it.s.by - it.s.ay) ** 2 || 1;
              let t = ((car.x - it.s.ax) * (it.s.bx - it.s.ax) + (car.y - it.s.ay) * (it.s.by - it.s.ay)) / len2;
              t = Math.max(0, Math.min(1, t));
              bx = it.s.ax + (it.s.bx - it.s.ax) * t;
              by = it.s.ay + (it.s.by - it.s.ay) * t;
              bang = Math.atan2(it.s.by - it.s.ay, it.s.bx - it.s.ax);
            }
          }
        }
      }
      car.x = bx;
      car.y = by;
      car.angle = bang;
    } else {
      const info = nearestOnCircuit(car.x, car.y);
      car.x = CIRCUIT[info.idx][0];
      car.y = CIRCUIT[info.idx][1];
      car.angle = Math.atan2(CIRCUIT[(info.idx + 4) % CN][1] - CIRCUIT[info.idx][1], CIRCUIT[(info.idx + 4) % CN][0] - CIRCUIT[info.idx][0]);
    }
    car.vx = 0;
    car.vy = 0;
    pending = 0;
    multiplier = 1;
  }

  function startRace() {
    initAudio();
    const mode = MODES[modeIndex];
    if (mode.key === "DRIFT") {
      world = { type: "circuit" };
    } else if (mode.key === "OPEN") {
      world = buildStreetWorld(null);
    } else {
      world = buildStreetWorld(gpxCourse);
    }
    placeCar();
    skids = [];
    particles = [];
    lap = 1;
    lapTime = 0;
    raceTime = 0;
    cpIndex = 0;
    sessionCoins = 0;
    pending = 0;
    multiplier = 1;
    score = 0;
    maxIdx = 0;
    countdown = 3.5;
    state = STATE.COUNTDOWN;
    hideOverlay();
    if (audioReady) {
      SFX.menu.volume = 0.14;
      SFX.engine.loop = true;
      SFX.engine.volume = 0;
      SFX.engine.play().catch(() => {});
      SFX.skid.loop = true;
      SFX.skid.volume = 0;
      SFX.skid.play().catch(() => {});
    }
  }

  function backToGarage() {
    if (state === STATE.PLAYING || state === STATE.COUNTDOWN) {
      coinsBank += sessionCoins;
      saveProgress();
      sessionCoins = 0;
    }
    state = STATE.GARAGE;
    world = null;
    renderGarage();
    if (audioReady) {
      SFX.menu.volume = 0.3;
      SFX.engine.pause();
      SFX.skid.pause();
    }
  }

  function finishRace(msg) {
    state = STATE.FINISHED;
    let extra = "";
    if (MODES[modeIndex].key === "RACE") {
      if (!bestRace || raceTime < bestRace) {
        bestRace = raceTime;
        localStorage.setItem("bd-best", String(bestRace));
        extra = "\nNEW BEST TIME!";
      } else {
        extra = `\nBest: ${bestRace.toFixed(2)}s`;
      }
    }
    ovTitle.textContent = msg || "FINISH";
    ovBody.innerHTML = `<img class="garage-car" src="${CARS[carIndex].sprite}" alt="" />\nDrift score: <span class="car">${Math.round(totalScore())}</span>\nCoins collected: <span class="car">+${sessionCoins}</span> (bank ${coinsBank})${extra}`;
    ovHint.textContent = "Press ENTER for the garage";
    overlay.classList.remove("hidden");
    coinsBank += sessionCoins;
    sessionCoins = 0;
    saveProgress();
    if (audioReady) {
      SFX.menu.volume = 0.3;
      SFX.engine.pause();
      SFX.skid.pause();
    }
  }

  function totalScore() {
    return score;
  }

  let score = 0;

  const keys = {};
  addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
    initAudio();
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (state === STATE.GARAGE) {
      if (k === "enter") startRace();
      else garageKey(k);
    } else if (state === STATE.FINISHED) {
      if (k === "enter") backToGarage();
    } else if (k === "r") {
      respawn();
    } else if (k === "escape") {
      backToGarage();
    }
  });
  addEventListener("keyup", (e) => {
    keys[e.key.toLowerCase()] = false;
  });
  canvas.addEventListener("pointerdown", () => {
    initAudio();
    if (state === STATE.GARAGE || state === STATE.FINISHED) {
      if (state === STATE.FINISHED) backToGarage();
      else startRace();
    }
  });
  overlay.addEventListener("pointerdown", () => {
    initAudio();
    if (state === STATE.GARAGE || state === STATE.FINISHED) {
      if (state === STATE.FINISHED) backToGarage();
      else startRace();
    }
  });

  gpxFile.addEventListener("change", () => {
    const f = gpxFile.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const xml = new DOMParser().parseFromString(reader.result, "text/xml");
        const pts = [...xml.getElementsByTagName("trkpt")].map((p) => [
          Number(p.getAttribute("lon")),
          Number(p.getAttribute("lat")),
        ]);
        if (pts.length < 2) throw new Error("no track points");
        const D2M = 111320;
        const latR = Math.cos((MAP.lat0 * Math.PI) / 180);
        const proj = pts.map(([lon, lat]) => [
          (lon - MAP.lon0) * D2M * latR * MAP.scale,
          (MAP.lat0 - lat) * D2M * MAP.scale,
        ]);
        const out = [proj[0]];
        let acc = 0;
        const STEP = 55;
        for (let i = 0; i < proj.length - 1; i++) {
          let a = proj[i];
          const b = proj[i + 1];
          let dx = b[0] - a[0];
          let dy = b[1] - a[1];
          let seg = Math.hypot(dx, dy);
          while (acc + seg >= STEP) {
            const t = (STEP - acc) / seg;
            a = [a[0] + dx * t, a[1] + dy * t];
            out.push([a[0], a[1]]);
            dx = b[0] - a[0];
            dy = b[1] - a[1];
            seg = Math.hypot(dx, dy);
            acc = 0;
          }
          acc += seg;
        }
        out.push(proj[proj.length - 1]);
        gpxCourse = out.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
        renderGarage();
      } catch (err) {
        ovHint.textContent = "GPX import failed — is it a valid track?";
      }
    };
    reader.readAsText(f);
    gpxFile.value = "";
  });

  function garageKey(k) {
    if (k === "arrowleft") {
      carIndex = (carIndex + CARS.length - 1) % CARS.length;
      sfx("click", 0.6);
      renderGarage();
    } else if (k === "arrowright") {
      carIndex = (carIndex + 1) % CARS.length;
      sfx("click", 0.6);
      renderGarage();
    } else if (k === "1" || k === "2" || k === "3") {
      modeIndex = Number(k) - 1;
      sfx("click", 0.6);
      renderGarage();
    } else if (k === "q" || k === "e" || k === "t") {
      const def = UPG_DEFS[{ q: 0, e: 1, t: 2 }[k]];
      const lvl = upg[def.key];
      const cost = upgCost(lvl);
      if (lvl < UPG_MAX && coinsBank >= cost) {
        coinsBank -= cost;
        upg[def.key] = lvl + 1;
        saveProgress();
        sfx("bank", 0.7);
      } else {
        sfx("beep", 0.4);
      }
      renderGarage();
    } else if (k === "g") {
      gpxFile.click();
    }
  }

  function renderGarage() {
    ovTitle.textContent = "BLASTDUST";
    const c = CARS[carIndex];
    const st = carStats();
    const upgLines = UPG_DEFS.map((d) => {
      const lvl = upg[d.key];
      const cost = upgCost(lvl);
      const maxed = lvl >= UPG_MAX;
      return `<span class="car">[${{ power: "Q", grip: "E", tires: "T" }[d.key]}] ${d.label}</span> ${"■".repeat(lvl)}${"□".repeat(UPG_MAX - lvl)} — ${maxed ? "MAX" : `${cost} coins`}`;
    }).join("\n");
    const modeLines = MODES.map((m, i) => `<span class="${i === modeIndex ? "car" : ""}">[${i + 1}] ${m.label}</span> — ${m.desc}`).join("\n");
    const gpxLine = gpxCourse ? `\nGPX route loaded: ${gpxCourse.length} checkpoints (used in Street Race)` : "\n[G] Load a GPX route for custom races";
    ovBody.innerHTML = `<img class="garage-car" src="${c.sprite}" alt="${c.name}" />
<span class="car">←/→</span> ${c.name} — power ${Math.round(st.power)} · top ${Math.round(st.top)} · grip ${st.grip.toFixed(1)} · steer ${st.steer.toFixed(1)} · ${c.blurb}
${upgLines}
Coins: <span class="car">${coinsBank}</span>${bestRace ? ` · Best street race: ${bestRace.toFixed(2)}s` : ""}

${modeLines}${gpxLine}

ENTER race/start · drift sideways to score, chains raise the multiplier`;
    ovHint.textContent = "Pick mode 1-3 and press ENTER";
    overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function update(dt) {
    if (state === STATE.COUNTDOWN) {
      const before = Math.ceil(countdown - 0.5);
      countdown -= dt;
      const after = Math.ceil(countdown - 0.5);
      if (after !== before && after > 0) sfx("beep", 0.5);
      if (countdown <= 0) {
        state = STATE.PLAYING;
        lapTime = 0;
        raceTime = 0;
        sfx("go", 0.6);
      }
      updateParticles(dt);
      return;
    }
    if (state !== STATE.PLAYING) return;

    lapTime += dt;
    raceTime += dt;
    const st = carStats();
    const mode = MODES[modeIndex].key;
    const speedScale = world.type === "circuit" ? 1 : 0.75;
    const top = st.top * speedScale;

    let steerIn = 0;
    let throttle = 0;
    let braking = false;
    if (keys["arrowleft"] || keys["a"]) steerIn -= 1;
    if (keys["arrowright"] || keys["d"]) steerIn += 1;
    if (keys["arrowup"] || keys["w"]) throttle = 1;
    if (keys["arrowdown"] || keys["s"]) braking = true;
    const handbrake = !!keys[" "];

    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rx = -fy;
    const ry = fx;
    let vF = car.vx * fx + car.vy * fy;
    let vR = car.vx * rx + car.vy * ry;

    const surf = world.type === "circuit" ? surfaceCircuit(car.x, car.y) : surfaceStreets(world, car.x, car.y);
    const onRoad = surf.onRoad;

    const px = car.x;
    const py = car.y;
    if (throttle && vF < top) vF += st.power * speedScale * dt * (onRoad ? 1 : 0.45);
    if (braking) vF -= 300 * dt;
    if (handbrake) vF -= 120 * dt;
    vF -= vF * 0.35 * dt;

    const speed = Math.hypot(car.vx, car.vy);
    const steerEffect = Math.min(1, Math.abs(vF) / 140);
    car.angle += steerIn * st.steer * speedScale * steerEffect * dt * (vF < -5 ? -1 : 1);

    let grip = onRoad ? st.grip : st.grip * 0.55;
    if (handbrake) grip *= 0.18;
    vR -= vR * Math.min(1, grip * dt);

    car.vx = fx * vF + rx * vR;
    car.vy = fy * vF + ry * vR;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.speedKmh = Math.abs(vF) * (world.type === "circuit" ? 0.32 : 0.72);

    if (world.type === "streets") {
      const b = world.bounds;
      car.x = Math.max(b[0], Math.min(b[2], car.x));
      car.y = Math.max(b[1], Math.min(b[3], car.y));
      const hit = surfaceStreets(world, car.x, car.y).hit;
      if (hit) {
        car.x = px;
        car.y = py;
        car.vx *= -0.25;
        car.vy *= -0.25;
        if (crashCooldown <= 0) {
          sfx("crash", 0.7);
          crashCooldown = 0.6;
          shake = 12;
          burst(car.x, car.y, "#c8ccd4", 12);
        }
        pending = 0;
        multiplier = 1;
      }
    }
    crashCooldown -= dt;

    if (audioReady) {
      SFX.engine.playbackRate = 0.6 + (Math.abs(vF) / top) * 0.9;
      SFX.engine.volume = 0.35;
      const drifting = onRoad && Math.abs(vR) > 55 && speed > 90;
      SFX.skid.volume = drifting ? Math.min(0.5, Math.abs(vR) / 400) : 0;
      SFX.skid.playbackRate = 0.85 + Math.min(0.4, Math.abs(vR) / 500);
    }

    const drifting = onRoad && Math.abs(vR) > 55 && speed > 90;
    if (drifting) {
      driftIdle = 0;
      pending += Math.abs(vR) * dt * 0.35;
      multiplier = Math.min(5, multiplier + dt * 0.45);
      addSkid();
    } else {
      driftIdle += dt;
      if (pending > 0 && (driftIdle > 0.7 || !onRoad)) {
        if (onRoad) {
          score += pending * multiplier;
          sfx("bank", 0.4);
          sessionCoins += Math.round((pending * multiplier) / 40);
        }
        pending = 0;
        multiplier = 1;
      }
    }

    cam.x += (car.x - cam.x) * Math.min(1, dt * 5);
    cam.y += (car.y - cam.y) * Math.min(1, dt * 5);
    if (world.type === "circuit") {
      cam.x = W / 2;
      cam.y = H / 2;
    }

    if (world.type === "streets") {
      for (const c of world.coins) {
        if (c[2] && (c[0] - car.x) ** 2 + (c[1] - car.y) ** 2 < 22 ** 2) {
          c[2] = false;
          sessionCoins += 10;
          sfx("click", 0.5);
          burst(c[0], c[1], "#ffd166", 8);
        }
      }
      if (mode === "RACE") {
        const cps = world.course;
        const cp = cps[cpIndex % cps.length];
        if ((cp[0] - car.x) ** 2 + (cp[1] - car.y) ** 2 < 68 ** 2) {
          cpIndex++;
          sfx("beep", 0.45);
          if (cpIndex >= cps.length) {
            sfx("lap", 0.7);
            finishRace("FINISH");
          }
        }
      }
    } else if (world.type === "circuit") {
      const info = nearestOnCircuit(car.x, car.y);
      if (info.idx > maxIdx) maxIdx = info.idx;
      if (maxIdx > CN * 0.8 && info.idx < CN * 0.08) {
        lapTime = 0;
        maxIdx = 0;
        lap++;
        sfx("lap", 0.6);
        if (lap > LAPS) {
          score += pending * multiplier;
          pending = 0;
          finishRace("FINISH");
        }
      }
    }

    updateParticles(dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 40);
  }

  const LAPS = 3;
  let maxIdx = 0;

  function updateParticles(dt) {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      p.life -= dt;
    }
    particles = particles.filter((p) => p.life > 0);
  }

  function addSkid() {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rx = -fy;
    const ry = fx;
    const speedLat = Math.abs(car.vx * rx + car.vy * ry);
    const alpha = Math.min(0.5, speedLat / 300);
    for (const side of [-1, 1]) {
      skids.push({ x: car.x - fx * 10 + rx * 6 * side, y: car.y - fy * 10 + ry * 6 * side, a: alpha });
    }
    if (skids.length > 1800) skids.splice(0, skids.length - 1800);
  }

  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 200;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.5, color, size: 1.5 + Math.random() * 2.5 });
    }
  }

  function traceCircuit() {
    ctx.beginPath();
    ctx.moveTo(CIRCUIT[0][0], CIRCUIT[0][1]);
    for (let i = 1; i < CN; i++) ctx.lineTo(CIRCUIT[i][0], CIRCUIT[i][1]);
    ctx.closePath();
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    if (grassPattern) {
      ctx.fillStyle = grassPattern;
      ctx.fillRect(-20, -20, W + 40, H + 40);
    } else {
      ctx.fillStyle = "#16301e";
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    if (!world) {
      ctx.restore();
      return;
    }

    if (world.type === "circuit") {
      drawCircuit();
    } else {
      drawStreets();
    }

    ctx.globalAlpha = 1;
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    drawCar();
    if (world.type === "streets" && MODES[modeIndex].key === "RACE") drawRaceArrow();
    drawMinimap();
    drawCountdown();
    ctx.restore();
  }

  function drawCircuit() {
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = "#14170f";
    ctx.lineWidth = TRACK_WIDTH + 14;
    traceCircuit();
    ctx.stroke();
    ctx.strokeStyle = asphaltPattern || "#2a2e36";
    ctx.lineWidth = TRACK_WIDTH;
    traceCircuit();
    ctx.stroke();
    ctx.strokeStyle = "rgba(230,235,242,0.25)";
    ctx.lineWidth = TRACK_WIDTH - 5;
    traceCircuit();
    ctx.stroke();
    ctx.strokeStyle = asphaltPattern || "#2a2e36";
    ctx.lineWidth = TRACK_WIDTH - 10;
    traceCircuit();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,209,102,0.45)";
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 18]);
    traceCircuit();
    ctx.stroke();
    ctx.setLineDash([]);

    const p0 = CIRCUIT[0];
    const q0 = CIRCUIT[4];
    const ang = Math.atan2(q0[1] - p0[1], q0[0] - p0[0]);
    ctx.save();
    ctx.translate(p0[0], p0[1]);
    ctx.rotate(ang);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#e8ecf4" : "#141414";
      ctx.fillRect(-4, -TRACK_WIDTH / 2 + (i * TRACK_WIDTH) / 8, 8, TRACK_WIDTH / 8);
    }
    ctx.restore();

    drawSkids();
  }

  function drawStreets() {
    const ox = W / 2 - cam.x;
    const oy = H / 2 - cam.y;
    const vx0 = cam.x - W / 2 - 60;
    const vy0 = cam.y - H / 2 - 60;
    const vx1 = cam.x + W / 2 + 60;
    const vy1 = cam.y + H / 2 + 60;

    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (let r = 0; r < MAP.roads.length; r++) {
      const bb = world.roadBB[r];
      if (bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1) continue;
      const p = MAP.roads[r].p;
      const w = MAP.roads[r].w;
      ctx.beginPath();
      ctx.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
      ctx.strokeStyle = "#3f4650";
      ctx.lineWidth = w + 7;
      ctx.stroke();
      ctx.strokeStyle = asphaltPattern || "#2a2e36";
      ctx.lineWidth = w;
      ctx.stroke();
    }

    for (const b of MAP.buildings) {
      if (b.b[2] < vx0 || b.b[0] > vx1 || b.b[3] < vy0 || b.b[1] > vy1) continue;
      ctx.beginPath();
      ctx.moveTo(b.p[0][0], b.p[0][1]);
      for (let i = 1; i < b.p.length; i++) ctx.lineTo(b.p[i][0], b.p[i][1]);
      ctx.closePath();
      ctx.fillStyle = "#4a4f5a";
      ctx.fill();
      ctx.strokeStyle = "#2c313a";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = "#ffd166";
    for (const c of world.coins) {
      if (!c[2] || c[0] < vx0 || c[0] > vx1 || c[1] < vy0 || c[1] > vy1) continue;
      ctx.beginPath();
      ctx.arc(c[0], c[1], 7, 0, Math.PI * 2);
      ctx.fill();
    }

    if (MODES[modeIndex].key === "RACE") {
      const cps = world.course;
      for (let k = 0; k < 4; k++) {
        const cp = cps[(cpIndex + k) % cps.length];
        if (cp[0] < vx0 || cp[0] > vx1 || cp[1] < vy0 || cp[1] > vy1) continue;
        ctx.strokeStyle = k === 0 ? "rgba(255,209,102,0.9)" : "rgba(255,209,102,0.35)";
        ctx.lineWidth = k === 0 ? 5 : 3;
        ctx.beginPath();
        ctx.arc(cp[0], cp[1], k === 0 ? 62 : 50, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    drawSkids();
  }

  function drawSkids() {
    for (const s of skids) {
      ctx.globalAlpha = s.a;
      ctx.fillStyle = "rgba(15,15,17,1)";
      ctx.fillRect(s.x - 2.2, s.y - 2.2, 4.4, 4.4);
    }
    ctx.globalAlpha = 1;
  }

  function drawCar() {
    const c = CARS[carIndex];
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const img = IMAGES[c.sprite];
    if (img && img.complete && img.naturalWidth > 0) {
      const h = world && world.type === "circuit" ? 76 : 34;
      const w = (img.naturalWidth / img.naturalHeight) * h;
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = "#10131a";
      ctx.fillRect(-16, -12, 32, 24);
      ctx.fillStyle = c.color;
      ctx.fillRect(-15, -10, 30, 20);
    }
    ctx.restore();
  }

  function drawRaceArrow() {
    const cps = world.course;
    const cp = cps[cpIndex % cps.length];
    const a = Math.atan2(cp[1] - car.y, cp[0] - car.x);
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(a);
    ctx.translate(46, 0);
    ctx.fillStyle = "rgba(255,209,102,0.85)";
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-6, -7);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  let minimap = null;
  function drawMinimap() {
    if (world.type !== "streets") return;
    if (!minimap) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const r of MAP.roads) {
        for (const p of r.p) {
          x0 = Math.min(x0, p[0]);
          y0 = Math.min(y0, p[1]);
          x1 = Math.max(x1, p[0]);
          y1 = Math.max(y1, p[1]);
        }
      }
      const mw = 170;
      const mh = 120;
      const sc = Math.min((mw - 8) / (x1 - x0), (mh - 8) / (y1 - y0));
      minimap = document.createElement("canvas");
      minimap.width = mw;
      minimap.height = mh;
      const mctx = minimap.getContext("2d");
      mctx.fillStyle = "rgba(8,10,14,0.8)";
      mctx.fillRect(0, 0, mw, mh);
      mctx.strokeStyle = "rgba(190,200,215,0.65)";
      mctx.lineWidth = 1;
      for (const r of MAP.roads) {
        mctx.beginPath();
        mctx.moveTo((r.p[0][0] - x0) * sc + 4, (r.p[0][1] - y0) * sc + 4);
        for (let i = 1; i < r.p.length; i++) mctx.lineTo((r.p[i][0] - x0) * sc + 4, (r.p[i][1] - y0) * sc + 4);
        mctx.stroke();
      }
      minimap._x0 = x0;
      minimap._y0 = y0;
      minimap._sc = sc;
    }
    const mx = W - minimap.width - 12;
    ctx.drawImage(minimap, mx, 12);
    const px = (car.x - minimap._x0) * minimap._sc + 4;
    const py = (car.y - minimap._y0) * minimap._sc + 4;
    ctx.fillStyle = "#ff8b3d";
    ctx.fillRect(mx + px - 2, 12 + py - 2, 4, 4);
    if (MODES[modeIndex].key === "RACE") {
      const cp = world.course[cpIndex % world.course.length];
      const cx = (cp[0] - minimap._x0) * minimap._sc + 4;
      const cy = (cp[1] - minimap._y0) * minimap._sc + 4;
      ctx.fillStyle = "#ffd166";
      ctx.fillRect(mx + cx - 2, 12 + cy - 2, 4, 4);
    }
  }

  function drawCountdown() {
    if (state !== STATE.COUNTDOWN) return;
    const n = Math.ceil(countdown - 0.5);
    ctx.fillStyle = "rgba(232,236,244,0.95)";
    ctx.font = "bold 90px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillText(n > 0 ? String(n) : "GO!", W / 2, H / 2 + 30);
    ctx.textAlign = "start";
  }

  function updateHud() {
    const mode = MODES[modeIndex].key;
    hudSpeed.textContent = `${Math.round(car.speedKmh)} KM/H`;
    if (mode === "RACE") {
      hudLap.textContent = world && world.customCourse ? "GPX RACE" : "RAFNUS LOOP";
      hudTime.textContent = raceTime.toFixed(2);
      hudScore.textContent = world ? `CP ${Math.min(cpIndex + 1, world.course.length)}/${world.course.length}` : "";
      hudDrift.textContent = pending > 0 ? `DRIFT +${Math.round(pending)} x${multiplier.toFixed(1)}` : "";
    } else if (mode === "OPEN") {
      hudLap.textContent = "HOUTHALEN";
      hudTime.textContent = "";
      hudScore.textContent = `COINS ${sessionCoins}`;
      hudDrift.textContent = pending > 0 ? `DRIFT +${Math.round(pending)} x${multiplier.toFixed(1)}` : "";
    } else {
      hudLap.textContent = world ? `LAP ${Math.min(lap, LAPS)}/${LAPS}` : "";
      hudTime.textContent = lapTime.toFixed(2);
      hudScore.textContent = `DRIFT SCORE ${Math.round(score)}`;
      hudDrift.textContent = pending > 0 ? `+${Math.round(pending)} x${multiplier.toFixed(1)}` : "";
    }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    update(dt);
    draw();
    updateHud();
    requestAnimationFrame(loop);
  }

  renderGarage();
  requestAnimationFrame(loop);
})();
