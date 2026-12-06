import * as THREE from './assets/vendor/three.module.js';
import { GLTFLoader } from './assets/vendor/GLTFLoader.js';
import { Sky } from './assets/vendor/Sky.js';
import { mergeGeometries } from './assets/vendor/BufferGeometryUtils.js';

const V = 'v1';
const $ = (id) => document.getElementById(id);
const errBox = $('err');
function fail(msg) { errBox.textContent = 'Fout: ' + msg; }

function glWorks() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    return !!gl;
  } catch (e) { return false; }
}

if (!glWorks()) {
  fail('WebGL werkt niet op deze browser. Update Chrome of gebruik Safari.');
} else {
  boot().catch(e => fail(e && e.message ? e.message : String(e)));
}

const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const PORTRAIT_START = innerHeight > innerWidth;

async function boot() {
  const canvas = $('gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch (e) {
    fail('WebGL start niet: ' + e.message);
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xe8c6a0, 0.00045);

  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 4000);

  const sunDir = new THREE.Vector3().setFromSphericalCoords(
    1, THREE.MathUtils.degToRad(90 - 14), THREE.MathUtils.degToRad(127));

  const sky = new Sky();
  sky.scale.setScalar(45000);
  const su = sky.material.uniforms;
  su.turbidity.value = 2.8;
  su.rayleigh.value = 1.8;
  su.mieCoefficient.value = 0.005;
  su.mieDirectionalG.value = 0.8;
  su.sunPosition.value.copy(sunDir);
  scene.add(sky);

  const sun = new THREE.DirectionalLight(0xffebd6, 5.0);
  sun.position.copy(sunDir).multiplyScalar(400);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 800;
  const S = 120;
  sun.shadow.camera.left = -S; sun.shadow.camera.right = S;
  sun.shadow.camera.top = S; sun.shadow.camera.bottom = -S;
  sun.shadow.bias = -0.0015;
  scene.add(sun);
  scene.add(sun.target);
  scene.add(new THREE.HemisphereLight(0xc4d8ee, 0x6b6a3a, 0.18));

  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(sky).texture;
    pmrem.dispose();
  } catch (e) { /* omgevingsreflecties zijn optioneel */ }

  $('loadmsg').textContent = 'Straatkaart Houthalen laden…';
  const data = await (await fetch('assets/houthalen.json?v=1')).json();

  buildWorld(scene, data);

  $('loadmsg').textContent = 'Auto laden…';
  const car = await loadCar(scene);
  const start = findStart(data);
  const st = {
    x: start.x, z: start.z, yaw: start.yaw,
    vf: 0, vlatx: 0, vlatz: 0, drifting: false, offroad: false,
    street: ''
  };
  placeCar(car, st);

  const keys = { left: false, right: false, gas: false, brake: false, drift: false };
  bindTouch(keys);
  bindKeys(keys);

  window.BD = {
    version: V,
    start: () => startGame(),
    press(name, on) { if (name in keys) keys[name] = !!on; },
    state() {
      return { x: +st.x.toFixed(1), z: +st.z.toFixed(1), yaw: +st.yaw.toFixed(2),
        speed: Math.round(Math.abs(st.vf) * 3.6), drift: st.drifting,
        w: innerWidth, h: innerHeight, touch: IS_TOUCH };
    }
  };

  let started = false;
  function startGame() {
    if (started) return;
    started = true;
    $('overlay').style.display = 'none';
    $('hud').style.display = 'flex';
    $('touch').style.display = 'flex';
  }
  const startBtn = $('start');
  startBtn.addEventListener('click', startGame);
  startBtn.addEventListener('pointerup', () => startGame());

  startBtn.disabled = false;
  $('loadmsg').textContent = 'Klaar. Tik op START om te rijden.';

  let last = performance.now();
  let streetTimer = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (started) {
      step(st, keys, dt, data);
      placeCar(car, st);
      updateCamera(camera, st, dt);
      streetTimer -= dt;
      if (streetTimer <= 0) {
        streetTimer = 0.5;
        const name = nearestStreet(data, st);
        $('street').textContent = name;
        $('speed').innerHTML = Math.round(Math.abs(st.vf) * 3.6) + '<span> km/u</span>';
      }
    } else {
      orbitMenu(camera, now / 1000, st);
      placeCar(car, st);
    }
    sun.position.set(st.x + sunDir.x * 400, sunDir.y * 400, st.z + sunDir.z * 400);
    sun.target.position.set(st.x, 0, st.z);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
}

function buildWorld(scene, data) {
  const grassCv = document.createElement('canvas');
  grassCv.width = grassCv.height = 128;
  const g = grassCv.getContext('2d');
  g.fillStyle = '#74855a';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const t = Math.random() * 0.14 - 0.07;
    g.fillStyle = t > 0 ? `rgba(255,255,220,${t})` : `rgba(20,30,10,${-t})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const grassTex = new THREE.CanvasTexture(grassCv);
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(120, 120);
  grassTex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1800),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const asphalt = new THREE.Color(0x3b3e44);
  const path = new THREE.Color(0x8a8578);
  const pos = [], col = [];
  for (const r of data.roads) {
    const c = (r.k === 'footway' || r.k === 'path' || r.k === 'pedestrian' || r.k === 'cycleway') ? path : asphalt;
    const hw = r.w / 2;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x1, z1] = r.p[i], [x2, z2] = r.p[i + 1];
      let dx = x2 - x1, dz = z2 - z1;
      const L = Math.hypot(dx, dz) || 1;
      dx /= L; dz /= L;
      const px = -dz * hw, pz = dx * hw;
      pos.push(x1 + px, 0, z1 + pz, x2 + px, 0, z2 + pz, x1 - px, 0, z1 - pz,
               x1 - px, 0, z1 - pz, x2 + px, 0, z2 + pz, x2 - px, 0, z2 - pz);
      for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  rg.computeVertexNormals();
  const roadsMesh = new THREE.Mesh(rg,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 }));
  roadsMesh.position.y = 0.02;
  roadsMesh.receiveShadow = true;
  scene.add(roadsMesh);

  const PALETTE = ['#9b6a4f', '#a8968a', '#7d6a5c', '#b0a294', '#8a5a44',
    '#c0b3a3', '#8f807e', '#e8e2d8', '#95705a'];
  const geos = [];
  data._bboxes = [];
  data.buildings.forEach((b, bi) => {
    if (b.p.length < 3) return;
    const shape = new THREE.Shape(b.p.map(p => new THREE.Vector2(p[0], -p[1])));
    let geo;
    try { geo = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false }); }
    catch (e) { return; }
    geo.rotateX(-Math.PI / 2);
    const c = new THREE.Color(PALETTE[bi % PALETTE.length]);
    addColor(geo, c);
    geos.push(geo);
  let cx = 0, cz = 0, minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
  for (const p of b.p) {
    cx += p[0]; cz += p[1];
    if (p[0] < minx) minx = p[0]; if (p[0] > maxx) maxx = p[0];
    if (p[1] < minz) minz = p[1]; if (p[1] > maxz) maxz = p[1];
  }
  cx /= b.p.length; cz /= b.p.length;
  data._bboxes.push([minx, minz, maxx, maxz]);
  const w = maxx - minx, d = maxz - minz;
  if (w > 1 && d > 1) {
    const roof = new THREE.BoxGeometry(Math.min(w + 0.5, w * 1.05), 0.3, Math.min(d + 0.5, d * 1.05)).toNonIndexed();
    roof.translate(cx, b.h + 0.1, cz);
    addColor(roof, c.clone().multiplyScalar(0.5));
    geos.push(roof);
  }
  });
  const merged = mergeGeometries(geos, false);
  const buildingsMesh = new THREE.Mesh(merged,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
  buildingsMesh.castShadow = true;
  buildingsMesh.receiveShadow = true;
  scene.add(buildingsMesh);

  addTrees(scene, data);
}

function addColor(geo, c) {
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(arr, 3));
}

async function addTrees(scene, data) {
  try {
    const loader = new GLTFLoader();
    const [t1, t2] = await Promise.all([
      loader.loadAsync('assets/vendor-pack/araucaria.glb?v=1'),
      loader.loadAsync('assets/vendor-pack/ipe_amarelo.glb?v=1')
    ]);
    const protos = [t1.scene, t2.scene].map(p => {
      const m = p.clone(true);
      m.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      return m;
    });
    const spots = [];
    for (const r of data.roads) {
      if (r.k !== 'residential' && r.k !== 'tertiary' && r.k !== 'unclassified') continue;
      for (let i = 0; i < r.p.length - 1; i += 2) {
        if (Math.random() < 0.6) continue;
        const [x1, z1] = r.p[i], [x2, z2] = r.p[i + 1];
        let dx = x2 - x1, dz = z2 - z1;
        const L = Math.hypot(dx, dz) || 1;
        dx /= L; dz /= L;
        const side = Math.random() < 0.5 ? 1 : -1;
        const off = r.w / 2 + 2.2;
        spots.push([x1 - dz * off * side, z1 + dx * off * side]);
        if (spots.length >= 46) break;
      }
      if (spots.length >= 46) break;
    }
    for (const [x, z] of spots) {
      const t = protos[Math.random() < 0.5 ? 0 : 1].clone(true);
      const s = 3.6 + Math.random() * 2.4;
      t.scale.setScalar(s);
      t.position.set(x, 0, z);
      t.rotation.y = Math.random() * Math.PI * 2;
      scene.add(t);
    }
  } catch (e) { /* bomen zijn decoratie; overslaan mag */ }
}

function loadCar(scene) {
  const loader = new GLTFLoader();
  return loader.loadAsync('assets/models/car.glb?v=1').then(g => {
    const car = g.scene;
    const box = new THREE.Box3().setFromObject(car);
    const size = box.getSize(new THREE.Vector3());
    const s = 4.3 / Math.max(size.x, size.z);
    car.scale.setScalar(s);
    if (size.x > size.z) car.rotation.y = Math.PI / 2;
    const box2 = new THREE.Box3().setFromObject(car);
    car.position.y = -box2.min.y;
    car.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true;
        const m = o.material;
        if (m && m.name === 'sage') {
          m.color.set(0xc23b22);
          m.metalness = 0.55;
          m.roughness = 0.32;
        } else if (m && m.name === 'glass') {
          m.metalness = 0.9;
          m.roughness = 0.15;
        }
      }
    });
    scene.add(car);
    return car;
  });
}

function findStart(data) {
  let best = null;
  for (const r of data.roads) {
    if (r.n === 'Rafnusstraat' && r.p.length > (best ? best.p.length : 3)) best = r;
  }
  if (!best) best = data.roads[0];
  const [x1, z1] = best.p[0], [x2, z2] = best.p[1];
  return { x: (x1 + x2) / 2, z: (z1 + z2) / 2, yaw: Math.atan2(x2 - x1, z2 - z1) };
}

function nearestStreet(data, st) {
  let bestName = '', bestD = 14;
  for (const r of data.roads) {
    if (!r.n) continue;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x1, z1] = r.p[i], [x2, z2] = r.p[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const L2 = dx * dx + dz * dz || 1;
      let t = ((st.x - x1) * dx + (st.z - z1) * dz) / L2;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(st.x - (x1 + dx * t), st.z - (z1 + dz * t));
      if (d < bestD) { bestD = d; bestName = r.n; }
    }
  }
  return bestName;
}

function onRoad(data, x, z) {
  for (const r of data.roads) {
    if (r.k === 'footway' || r.k === 'path' || r.k === 'cycleway') continue;
    const hw = r.w / 2 + 0.6;
    for (let i = 0; i < r.p.length - 1; i++) {
      const [x1, z1] = r.p[i], [x2, z2] = r.p[i + 1];
      const dx = x2 - x1, dz = z2 - z1;
      const L2 = dx * dx + dz * dz || 1;
      let t = ((x - x1) * dx + (z - z1) * dz) / L2;
      if (t < -0.05 || t > 1.05) continue;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(x - (x1 + dx * t), z - (z1 + dz * t));
      if (d < hw) return true;
    }
  }
  return false;
}

function collide(data, x, z, r) {
  if (!data._bboxes) return null;
  for (const bb of data._bboxes) {
    if (!bb) continue;
    if (x > bb[0] - r && x < bb[2] + r && z > bb[1] - r && z < bb[3] + r) {
      const dl = x - (bb[0] - r), dr = (bb[2] + r) - x;
      const dt = z - (bb[1] - r), db = (bb[3] + r) - z;
      const m = Math.min(dl, dr, dt, db);
      if (m === dl) return [-m, 0];
      if (m === dr) return [m, 0];
      if (m === dt) return [0, -m];
      return [0, m];
    }
  }
  return null;
}

function step(st, keys, dt, data) {
  const steer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
  const maxF = st.offroad ? 16 : 52;
  const accel = st.offroad ? 5 : 9.5;

  if (keys.gas) st.vf += accel * dt * (st.vf < 0 ? 2 : 1);
  if (keys.brake) st.vf -= 24 * dt;
  st.vf *= 1 - (keys.gas ? 0.02 : 0.5) * dt;
  if (keys.drift) st.vf *= 1 - 0.9 * dt;
  st.vf = Math.max(-10, Math.min(maxF, st.vf));

  const sp = Math.abs(st.vf);
  st.drifting = keys.drift && sp > 6;

  const steerPower = 2.3 / (1 + sp * 0.045);
  const dYaw = steer * steerPower * Math.min(1, sp / 7) * (st.drifting ? 1.55 : 1) * dt * (st.vf < 0 ? -1 : 1);
  st.yaw += dYaw;

  const sy = Math.sin(st.yaw), cy = Math.cos(st.yaw);
  let fx = sy, fz = cy;
  let vx = fx * st.vf + st.vlatx, vz = fz * st.vf + st.vlatz;

  const grip = st.drifting ? 1.6 : (st.offroad ? 3.5 : 6.0);
  const rot = Math.cos(dYaw), rotS = Math.sin(dYaw);
  let lx = st.vlatx * rot + st.vlatz * rotS;
  let lz = -st.vlatx * rotS + st.vlatz * rot;
  const damp = Math.max(0, 1 - grip * dt);
  st.vlatx = lx * damp;
  st.vlatz = lz * damp;

  let nx = st.x + (fx * st.vf + st.vlatx) * dt;
  let nz = st.z + (fz * st.vf + st.vlatz) * dt;

  const hit = collide(data, nx, nz, 1.1);
  if (hit) {
    nx += hit[0]; nz += hit[1];
    st.vf *= 0.35;
    st.vlatx *= 0.3; st.vlatz *= 0.3;
  }
  st.x = nx; st.z = nz;
  st.offroad = !onRoad(data, st.x, st.z);
}

function placeCar(car, st) {
  car.position.x = st.x;
  car.position.z = st.z;
  car.rotation.y = st.yaw + Math.PI;
  const lat = Math.hypot(st.vlatx, st.vlatz);
  car.rotation.z = -Math.max(-0.12, Math.min(0.12, (st.vlatx * Math.cos(st.yaw) - st.vlatz * Math.sin(st.yaw)) * 0.02));
  car.rotation.x = Math.max(-0.05, Math.min(0.05, lat * 0.004 * (st.drifting ? 1 : 0)));
}

function updateCamera(camera, st, dt) {
  const sp = Math.abs(st.vf);
  const portrait = innerHeight > innerWidth;
  const dist = (7.5 + sp * 0.06) * (portrait ? 1.35 : 1);
  const h = (3.1 + sp * 0.02) * (portrait ? 1.5 : 1);
  const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
  const tx = st.x - fx * dist, tz = st.z - fz * dist;
  const k = 1 - Math.exp(-6 * dt);
  camera.position.x += (tx - camera.position.x) * k;
  camera.position.y += (h - camera.position.y) * k;
  camera.position.z += (tz - camera.position.z) * k;
  camera.lookAt(st.x + fx * 7, 1.1, st.z + fz * 7);
  const fov = 62 + Math.min(14, sp * 0.28);
  if (Math.abs(camera.fov - fov) > 0.1) {
    camera.fov += (fov - camera.fov) * k;
    camera.updateProjectionMatrix();
  }
}

function orbitMenu(camera, t, st) {
  const a = t * 0.12;
  camera.position.set(st.x + Math.sin(a) * 16, 7 + Math.sin(t * 0.3) * 1.5, st.z + Math.cos(a) * 16);
  camera.lookAt(st.x, 1, st.z);
}

function bindTouch(keys) {
  const map = { 't-left': 'left', 't-right': 'right', 't-gas': 'gas', 't-brake': 'brake', 't-drift': 'drift' };
  for (const [id, key] of Object.entries(map)) {
    const el = $(id);
    if (!el) continue;
    const on = (e) => { e.preventDefault(); keys[key] = true; el.classList.add('pressed'); };
    const off = (e) => { e.preventDefault(); keys[key] = false; el.classList.remove('pressed'); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
}

function bindKeys(keys) {
  const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'gas', ArrowDown: 'brake',
    a: 'left', d: 'right', w: 'gas', s: 'brake', ' ': 'drift' };
  addEventListener('keydown', e => { const k = map[e.key] || map[e.key.toLowerCase()]; if (k) keys[k] = true; });
  addEventListener('keyup', e => { const k = map[e.key] || map[e.key.toLowerCase()]; if (k) keys[k] = false; });
}
