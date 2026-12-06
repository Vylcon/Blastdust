(() => {
  "use strict";

  const W = 960;
  const H = 600;
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const skidCanvas = document.getElementById("skid");
  const sctx = skidCanvas.getContext("2d");

  const hudSpeed = document.getElementById("hud-speed");
  const hudLap = document.getElementById("hud-lap");
  const hudTime = document.getElementById("hud-time");
  const hudDrift = document.getElementById("hud-drift");
  const hudScore = document.getElementById("hud-score");
  const overlay = document.getElementById("overlay");
  const ovTitle = document.getElementById("ov-title");
  const ovBody = document.getElementById("ov-body");
  const ovHint = document.getElementById("ov-hint");

  const TRACK_WIDTH = 88;
  const LAPS = 3;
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

  const CENTER = catmullRom(CONTROL_POINTS, 24);
  const N = CENTER.length;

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

  const STATE = { GARAGE: 0, COUNTDOWN: 1, RACING: 2, FINISHED: 3 };
  let state = STATE.GARAGE;
  let carIndex = 0;

  const car = { x: 0, y: 0, angle: 0, vx: 0, vy: 0, speedKmh: 0 };
  let lap = 1;
  let lapTime = 0;
  let bestLap = null;
  let lastLap = null;
  let totalScore = 0;
  let pending = 0;
  let multiplier = 1;
  let driftIdle = 0;
  let maxIdx = 0;
  let countdown = 0;
  let engineOsc = null;
  let engineGain = null;

  const keys = {};
  addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) e.preventDefault();
    keys[e.key.toLowerCase()] = true;
    if (e.key === "Enter") {
      if (state === STATE.GARAGE) startRace();
      else if (state === STATE.FINISHED) showGarage();
    }
    if (state === STATE.GARAGE) {
      const num = Number(e.key);
      if (num >= 1 && num <= CARS.length) {
        carIndex = num - 1;
        renderGarage();
      }
    }
    if (e.key.toLowerCase() === "r" && state === STATE.RACING) respawn();
  });
  addEventListener("keyup", (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  function ensureAudio() {
    if (engineOsc || (!window.AudioContext && !window.webkitAudioContext)) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      engineOsc = ac.createOscillator();
      engineGain = ac.createGain();
      engineOsc.type = "sawtooth";
      engineOsc.frequency.value = 60;
      engineGain.gain.value = 0;
      engineOsc.connect(engineGain).connect(ac.destination);
      engineOsc.start();
    } catch (err) {
      engineOsc = null;
    }
  }

  function nearestTrack(x, y) {
    let best = Infinity;
    let bestIdx = 0;
    for (let i = 0; i < N; i += 2) {
      const dx = CENTER[i][0] - x;
      const dy = CENTER[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        bestIdx = i;
      }
    }
    return { dist: Math.sqrt(best), idx: bestIdx };
  }

  function placeAtStart() {
    const p = CENTER[0];
    const q = CENTER[4 % N];
    car.x = p[0];
    car.y = p[1];
    car.angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
    car.vx = 0;
    car.vy = 0;
  }

  function respawn() {
    const info = nearestTrack(car.x, car.y);
    const p = CENTER[info.idx];
    const q = CENTER[(info.idx + 4) % N];
    car.x = p[0];
    car.y = p[1];
    car.angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
    car.vx = 0;
    car.vy = 0;
    pending = 0;
    multiplier = 1;
  }

  function startRace() {
    ensureAudio();
    lap = 1;
    lapTime = 0;
    bestLap = null;
    lastLap = null;
    totalScore = 0;
    pending = 0;
    multiplier = 1;
    maxIdx = 0;
    placeAtStart();
    sctx.clearRect(0, 0, W, H);
    countdown = 3.5;
    state = STATE.COUNTDOWN;
    hideOverlay();
  }

  function finishRace() {
    state = STATE.FINISHED;
    const best = bestLap === null ? "-" : bestLap.toFixed(2);
    ovTitle.textContent = "FINISH";
    ovBody.innerHTML = `<img class="garage-car" src="${CARS[carIndex].sprite}" alt="" />\nTotal drift score: <span class="car">${Math.round(totalScore)}</span>\nBest lap: ${best}s — Last lap: ${lastLap.toFixed(2)}s\n\nWASD / arrows to drive · SPACE handbrake · R reset to track`;
    ovHint.textContent = "Press ENTER for the garage";
    overlay.classList.remove("hidden");
  }

  function showGarage() {
    state = STATE.GARAGE;
    renderGarage();
  }

  function renderGarage() {
    ovTitle.textContent = "BLASTDUST DRIFT";
    const lines = CARS.map(
      (c, i) =>
        `<span class="${i === carIndex ? "car" : ""}">[${i + 1}] ${c.name}</span> — power ${c.power} · top ${c.top} · grip ${c.grip} · ${c.blurb}`
    ).join("\n");
    const sel = CARS[carIndex];
    ovBody.innerHTML = `<img class="garage-car" src="${sel.sprite}" alt="${sel.name}" />\n${lines}\n\nPick a car with 1-${CARS.length} · ${LAPS} laps · drift sideways to score, chains raise the multiplier · grass kills your combo`;
    ovHint.textContent = "Press ENTER to race";
    overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function update(dt) {
    if (state === STATE.COUNTDOWN) {
      countdown -= dt;
      if (countdown <= 0) {
        state = STATE.RACING;
        lapTime = 0;
      }
      return;
    }
    if (state !== STATE.RACING) return;

    lapTime += dt;
    const c = CARS[carIndex];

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

    const track = nearestTrack(car.x, car.y);
    const onTrack = track.dist < TRACK_WIDTH / 2;

    if (throttle && vF < c.top) vF += c.power * dt * (onTrack ? 1 : 0.4);
    if (braking) vF -= 300 * dt;
    if (handbrake) vF -= 120 * dt;
    vF -= vF * 0.35 * dt;

    const speed = Math.hypot(car.vx, car.vy);
    const steerEffect = Math.min(1, Math.abs(vF) / 140);
    car.angle += steerIn * c.steer * steerEffect * dt * (vF < -5 ? -1 : 1);

    let grip = onTrack ? c.grip : c.grip * 0.55;
    if (handbrake) grip *= 0.18;
    vR -= vR * Math.min(1, grip * dt);

    car.vx = fx * vF + rx * vR;
    car.vy = fy * vF + ry * vR;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.x = Math.max(8, Math.min(W - 8, car.x));
    car.y = Math.max(8, Math.min(H - 8, car.y));
    car.speedKmh = Math.abs(vF) * 0.32;

    if (engineGain) {
      engineOsc.frequency.value = 55 + Math.abs(vF) * 0.35;
      engineGain.gain.value = 0.015 + (Math.abs(vF) / c.top) * 0.02;
    }

    const drifting = onTrack && Math.abs(vR) > 55 && speed > 90;
    if (drifting) {
      driftIdle = 0;
      pending += Math.abs(vR) * dt * 0.35;
      multiplier = Math.min(5, multiplier + dt * 0.45);
      drawSkid();
    } else {
      driftIdle += dt;
      if (pending > 0 && (driftIdle > 0.7 || !onTrack)) {
        if (onTrack) totalScore += pending * multiplier;
        pending = 0;
        multiplier = 1;
      }
    }

    if (track.idx > maxIdx) maxIdx = track.idx;
    if (maxIdx > N * 0.8 && track.idx < N * 0.08) {
      lastLap = lapTime;
      if (bestLap === null || lapTime < bestLap) bestLap = lapTime;
      lapTime = 0;
      maxIdx = 0;
      lap++;
      if (lap > LAPS) {
        totalScore += pending * multiplier;
        pending = 0;
        finishRace();
      }
    }
  }

  function drawSkid() {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const rx = -fy;
    const ry = fx;
    const speedLat = Math.abs(car.vx * rx + car.vy * ry);
    const alpha = Math.min(0.5, speedLat / 300);
    sctx.fillStyle = `rgba(12,12,14,${alpha})`;
    for (const side of [-1, 1]) {
      const wx = car.x - fx * 22 + rx * 13 * side;
      const wy = car.y - fy * 22 + ry * 13 * side;
      sctx.beginPath();
      sctx.arc(wx, wy, 3.2, 0, Math.PI * 2);
      sctx.fill();
    }
  }

  function traceTrack() {
    ctx.beginPath();
    ctx.moveTo(CENTER[0][0], CENTER[0][1]);
    for (let i = 1; i < N; i++) ctx.lineTo(CENTER[i][0], CENTER[i][1]);
    ctx.closePath();
  }

  function drawTrack() {
    if (grassPattern) {
      ctx.fillStyle = grassPattern;
      ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = "#16301e";
      ctx.fillRect(0, 0, W, H);
    }
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    ctx.strokeStyle = "#14170f";
    ctx.lineWidth = TRACK_WIDTH + 14;
    traceTrack();
    ctx.stroke();

    ctx.strokeStyle = asphaltPattern || "#2a2e36";
    ctx.lineWidth = TRACK_WIDTH;
    traceTrack();
    ctx.stroke();

    ctx.strokeStyle = "rgba(230,235,242,0.25)";
    ctx.lineWidth = TRACK_WIDTH - 5;
    traceTrack();
    ctx.stroke();

    ctx.strokeStyle = asphaltPattern || "#2a2e36";
    ctx.lineWidth = TRACK_WIDTH - 10;
    traceTrack();
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,209,102,0.45)";
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 18]);
    traceTrack();
    ctx.stroke();
    ctx.setLineDash([]);

    const p0 = CENTER[0];
    const q0 = CENTER[4];
    const ang = Math.atan2(q0[1] - p0[1], q0[0] - p0[0]);
    ctx.save();
    ctx.translate(p0[0], p0[1]);
    ctx.rotate(ang);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#e8ecf4" : "#141414";
      ctx.fillRect(-4, -TRACK_WIDTH / 2 + (i * TRACK_WIDTH) / 8, 8, TRACK_WIDTH / 8);
    }
    ctx.restore();
  }

  function drawCar() {
    const c = CARS[carIndex];
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const img = IMAGES[c.sprite];
    if (img && img.complete && img.naturalWidth > 0) {
      const h = 76;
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

  function drawCountdown() {
    if (state !== STATE.COUNTDOWN) return;
    const n = Math.ceil(countdown - 0.5);
    ctx.fillStyle = "rgba(232,236,244,0.95)";
    ctx.font = "bold 90px 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.fillText(n > 0 ? String(n) : "GO!", W / 2, H / 2 + 30);
    ctx.textAlign = "start";
  }

  function draw() {
    drawTrack();
    ctx.drawImage(skidCanvas, 0, 0);
    drawCar();
    drawCountdown();
  }

  function updateHud() {
    hudSpeed.textContent = `${Math.round(car.speedKmh)} KM/H`;
    hudLap.textContent = `LAP ${Math.min(lap, LAPS)}/${LAPS}`;
    hudTime.textContent = lapTime.toFixed(2);
    hudDrift.textContent = pending > 0 ? `DRIFT +${Math.round(pending)} x${multiplier.toFixed(1)}` : "";
    hudScore.textContent = `DRIFT SCORE ${Math.round(totalScore)}`;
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

  placeAtStart();
  renderGarage();
  requestAnimationFrame(loop);
})();
