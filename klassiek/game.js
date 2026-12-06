// Blastdust 3D — drift racing on the real streets of Houthalen (OSM data)
// Map data © OpenStreetMap contributors (ODbL). No Google / Street View data used.
// Car model: kiln (original). Textures: loom (original). Audio: chirp (original).
import * as THREE from "./assets/vendor/three.module.js";
import { GLTFLoader } from "./assets/vendor/GLTFLoader.js";
import { Sky } from "./assets/vendor/Sky.js";

(() => {
  "use strict";

  const PX = 5; // map pixels per meter
  const canvas = document.getElementById("game");
  const minimap = document.getElementById("minimap");
  const mmCtx = minimap.getContext("2d");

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
    { name: "SILVER GT", color: 0xe8ecf4, hex: "#e8ecf4", power: 340, top: 460, grip: 5.5, steer: 2.7, blurb: "Balanced all-rounder" },
    { name: "DUST KING", color: 0xff8b3d, hex: "#ff8b3d", power: 300, top: 420, grip: 3.6, steer: 3.1, blurb: "Loose tail, huge drifts" },
    { name: "NIGHTFOX", color: 0x7dd87d, hex: "#7dd87d", power: 400, top: 520, grip: 4.7, steer: 2.4, blurb: "Fast but demanding" },
  ];
  const UPG_DEFS = [
    { key: "power", label: "POWER", k: "Q" },
    { key: "grip", label: "GRIP", k: "E" },
    { key: "tires", label: "TIRES", k: "T" },
  ];
  const UPG_MAX = 5;
  const MODES = [
    { id: "drift", label: "DRIFT CIRCUIT", laps: 3 },
    { id: "open", label: "OPEN WORLD" },
    { id: "race", label: "STREET RACE" },
  ];

  const M = window.MAP;
  const toM = (p) => [p[0] / PX, p[1] / PX];
  const COURSE = M.course.map(toM);
  const COINS = M.coinsRoute.map(toM);
  const ROADS = M.roads.map((r) => ({ p: r.p.map(toM), w: r.w / PX, n: r.n }));
  const BUILDINGS = M.buildings.map((b) => ({ p: b.p.map(toM), b: b.b.map((v) => v / PX) }));

  let mapMin = [Infinity, Infinity];
  let mapMax = [-Infinity, -Infinity];
  for (const r of ROADS) {
    for (const [x, z] of r.p) {
      mapMin[0] = Math.min(mapMin[0], x);
      mapMin[1] = Math.min(mapMin[1], z);
      mapMax[0] = Math.max(mapMax[0], x);
      mapMax[1] = Math.max(mapMax[1], z);
    }
  }

  // ---------------------------------------------------------------- renderer
  // GT7 tone mapping — ported from LibreCorsa (AGPL-3.0), src/lib/render/gt7-curve.ts
  // and gt7-tone-mapping.ts. Operator: Polyphony Digital's SIGGRAPH 2025 GT7 Color
  // Volume Mapping (MIT reference). Blastdust is distributed AGPL-3.0-or-later.
  const gt7F = (x) => {
    const s = x.toPrecision(9);
    return /[.e]/.test(s) ? s : s + ".0";
  };
  const GT7_ALPHA = 0.25, GT7_MID = 0.538, GT7_LINSEC = 0.444, GT7_TOE = 1.28;
  const GT7_PEAK = 2.5, GT7_CORRECTION = 0.4, GT7_INPUT_SCALE = 1.75;
  const GT7_BLEND = 0.6, GT7_FADE_START = 0.98, GT7_FADE_END = 1.16;
  const gt7K = (GT7_LINSEC - 1) / (GT7_ALPHA - 1);
  const GT7_KA = GT7_PEAK * GT7_LINSEC + GT7_PEAK * gt7K;
  const GT7_KB = -GT7_PEAK * gt7K * Math.exp(GT7_LINSEC / gt7K);
  const GT7_KC = -1 / (gt7K * GT7_PEAK);
  const GT7_M1 = 2610 / 16384, GT7_M2 = (2523 / 4096) * 128;
  const GT7_C1 = 3424 / 4096, GT7_C2 = (2413 / 4096) * 32, GT7_C3 = (2392 / 4096) * 32;
  const GT7_TARGET_UCS = (() => {
    const y = Math.max(0, GT7_PEAK) * 0.01;
    const ym = Math.pow(y, GT7_M1);
    return Math.pow((GT7_C1 + GT7_C2 * ym) / (1 + GT7_C3 * ym), GT7_M2);
  })();
  const gt7Mat = (m) => `mat3(${[m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]].map(gt7F).join(", ")})`;
  const GT7_GLSL = `
const float GT7_PEAK_FB = ${gt7F(GT7_PEAK)};
const float GT7_SDR_CORRECTION = ${gt7F(GT7_CORRECTION)};
const float GT7_INPUT_SCALE = ${gt7F(GT7_INPUT_SCALE)};
const float GT7_MID_POINT = ${gt7F(GT7_MID)};
const float GT7_LINEAR_LIMIT = ${gt7F(GT7_LINSEC)};
const float GT7_TOE_STRENGTH = ${gt7F(GT7_TOE)};
const float GT7_KA = ${gt7F(GT7_KA)};
const float GT7_KB = ${gt7F(GT7_KB)};
const float GT7_KC = ${gt7F(GT7_KC)};
const float GT7_TARGET_UCS = ${gt7F(GT7_TARGET_UCS)};
const float GT7_BLEND_RATIO = ${gt7F(GT7_BLEND)};
const float GT7_FADE_START = ${gt7F(GT7_FADE_START)};
const float GT7_FADE_END = ${gt7F(GT7_FADE_END)};
const float GT7_PQ_M1 = ${gt7F(GT7_M1)};
const float GT7_PQ_M2 = ${gt7F(GT7_M2)};
const float GT7_PQ_INV_M1 = ${gt7F(1 / GT7_M1)};
const float GT7_PQ_INV_M2 = ${gt7F(1 / GT7_M2)};
const float GT7_PQ_C1 = ${gt7F(GT7_C1)};
const float GT7_PQ_C2 = ${gt7F(GT7_C2)};
const float GT7_PQ_C3 = ${gt7F(GT7_C3)};
const float GT7_FB_TO_PQ = 0.01;
const float GT7_PQ_TO_FB = 100.0;
const mat3 GT7_REC709_TO_REC2020 = ${gt7Mat([0.627404, 0.329282, 0.0433136, 0.069097, 0.91954, 0.0113612, 0.0163916, 0.0880132, 0.895595])};
const mat3 GT7_REC2020_TO_REC709 = ${gt7Mat([1.660491, -0.5876411, -0.0728499, -0.1245505, 1.1328999, -0.0083494, -0.0181508, -0.1005789, 1.1187297])};
const mat3 GT7_REC2020_TO_LMS = ${gt7Mat([1688 / 4096, 2146 / 4096, 262 / 4096, 683 / 4096, 2951 / 4096, 462 / 4096, 99 / 4096, 309 / 4096, 3688 / 4096])};
const mat3 GT7_LMS_TO_REC2020 = ${gt7Mat([3.4366066943330793, -2.5064521186562705, 0.0698454243231915, -0.7913295555989289, 1.9836004517922909, -0.192270896193362, -0.0259498996905927, -0.0989137147117265, 1.1248636144023192])};
vec3 gt7SafePow(vec3 v, float p) {
  return pow(max(v, vec3(1e-10)), vec3(p)) * step(vec3(1e-10), v);
}
vec3 gt7PqEncode(vec3 fb) {
  vec3 y = max(fb, vec3(0.0)) * GT7_FB_TO_PQ;
  vec3 ym = gt7SafePow(y, GT7_PQ_M1);
  return pow((GT7_PQ_C1 + GT7_PQ_C2 * ym) / (1.0 + GT7_PQ_C3 * ym), vec3(GT7_PQ_M2)) * step(vec3(1e-10), y);
}
vec2 gt7PqEncode(vec2 fb) {
  vec2 y = max(fb, vec2(0.0)) * GT7_FB_TO_PQ;
  vec2 ym = pow(max(y, vec2(1e-10)), vec2(GT7_PQ_M1)) * step(vec2(1e-10), y);
  return pow((GT7_PQ_C1 + GT7_PQ_C2 * ym) / (1.0 + GT7_PQ_C3 * ym), vec2(GT7_PQ_M2)) * step(vec2(1e-10), y);
}
vec3 gt7PqDecode(vec3 n) {
  vec3 nm = gt7SafePow(n, GT7_PQ_INV_M2);
  vec3 num = max(nm - GT7_PQ_C1, vec3(0.0));
  vec3 den = max(GT7_PQ_C2 - GT7_PQ_C3 * nm, vec3(1e-7));
  return gt7SafePow(num / den, GT7_PQ_INV_M1) * GT7_PQ_TO_FB;
}
float gt7EvaluateCurve(float x) {
  if (x <= 0.0) return 0.0;
  if (x >= GT7_MID_POINT && x < GT7_LINEAR_LIMIT) return x;
  if (x < GT7_LINEAR_LIMIT) {
    float wLinear = smoothstep(0.0, GT7_MID_POINT, x);
    float toeMapped = (x > 1e-10) ? (GT7_MID_POINT * pow(x / GT7_MID_POINT, GT7_TOE_STRENGTH)) : 0.0;
    return mix(toeMapped, x, wLinear);
  }
  return GT7_KA + GT7_KB * exp(x * GT7_KC);
}
vec3 gt7ToneMapSdr(vec3 linearRec709) {
  vec3 safeIn = max(linearRec709, vec3(0.0));
  vec3 rgb2020 = GT7_REC709_TO_REC2020 * (safeIn * GT7_INPUT_SCALE);
  vec3 lmsP = gt7PqEncode(GT7_REC2020_TO_LMS * rgb2020);
  float intensity = 0.5 * (lmsP.x + lmsP.y);
  vec3 skewed = vec3(
    gt7EvaluateCurve(rgb2020.r),
    gt7EvaluateCurve(rgb2020.g),
    gt7EvaluateCurve(rgb2020.b)
  );
  vec2 skewedLmP = gt7PqEncode((GT7_REC2020_TO_LMS * skewed).xy);
  float skewedIntensity = 0.5 * (skewedLmP.x + skewedLmP.y);
  float chromaScale = 1.0 - smoothstep(GT7_FADE_START, GT7_FADE_END, intensity / GT7_TARGET_UCS);
  vec3 scaled = GT7_LMS_TO_REC2020 * gt7PqDecode(vec3(skewedIntensity) + chromaScale * (lmsP - vec3(intensity)));
  vec3 blended = mix(skewed, scaled, GT7_BLEND_RATIO);
  vec3 out2020 = GT7_SDR_CORRECTION * min(blended, vec3(GT7_PEAK_FB));
  return clamp(GT7_REC2020_TO_REC709 * out2020, 0.0, 1.0);
}
`;
  {
    const stub = "vec3 CustomToneMapping( vec3 color ) { return color; }";
    const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
    if (!chunk.includes("gt7ToneMapSdr") && chunk.includes(stub)) {
      THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(
        stub,
        `${GT7_GLSL}\nvec3 CustomToneMapping( vec3 color ) { return gt7ToneMapSdr( color * toneMappingExposure ); }`
      );
    }
  }
  let renderer;
  let glWorks = true;
  try {
    const glTest = document.createElement("canvas");
    glWorks = !!(glTest.getContext("webgl2") || glTest.getContext("webgl"));
  } catch (err) {
    glWorks = false;
  }
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.CustomToneMapping;
    renderer.toneMappingExposure = 1.0;
  } catch (err) {
    renderer = {
      domElement: canvas,
      shadowMap: {},
      render() {},
      setSize() {},
      setPixelRatio() {},
    };
  }

  const scene = new THREE.Scene();

  // Golden-hour lighting — calibrated values from LibreCorsa (AGPL-3.0),
  // src/lib/render/golden-hour-environment.ts (sun 14 deg / 127 deg, turbidity 2.8).
  scene.fog = new THREE.FogExp2(0xe8c6a0, 0.00035);
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2200);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(
    1,
    THREE.MathUtils.degToRad(90 - 14),
    THREE.MathUtils.degToRad(127)
  );
  const sky = new Sky();
  const skyU = sky.material.uniforms;
  skyU.turbidity.value = 2.8;
  skyU.rayleigh.value = 1.8;
  skyU.mieCoefficient.value = 0.005;
  skyU.mieDirectionalG.value = 0.8;
  skyU.sunPosition.value.copy(sunDir);
  sky.material.fog = false;
  sky.material.fragmentShader =
    "uniform float skyRadianceScale;\n" +
    sky.material.fragmentShader
      .replace(
        "L0 += ( vSunE * 19000.0 * Fex ) * sundisk;",
        "L0 += min( vSunE * 19000.0 * Fex, 50000.0 ) * sundisk;"
      )
      .replace(
        "gl_FragColor = vec4( retColor, 1.0 );",
        "gl_FragColor = vec4( retColor * skyRadianceScale, 1.0 );"
      );
  sky.material.uniforms.skyRadianceScale = { value: 0.15 };
  sky.scale.setScalar(4500);
  scene.add(sky);
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const skyScene = new THREE.Scene();
    skyScene.add(sky);
    const env = pmrem.fromScene(skyScene);
    scene.environment = env.texture;
    skyScene.remove(sky);
    pmrem.dispose();
  } catch (err) {
    scene.background = new THREE.Color(0xe8c6a0);
  }

  scene.add(new THREE.HemisphereLight(0xc4d8ee, 0x6b6a3a, 0.13));
  const sun = new THREE.DirectionalLight(0xffebd6, 5.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 420;
  sun.shadow.camera.left = -110;
  sun.shadow.camera.right = 110;
  sun.shadow.camera.top = 110;
  sun.shadow.camera.bottom = -110;
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 4;
  scene.add(sun);
  scene.add(sun.target);

  // ---------------------------------------------------------------- textures
  const texLoader = new THREE.TextureLoader();
  function loadTex(url, rx, ry) {
    const t = texLoader.load(url, undefined, undefined, undefined);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const grassTex = loadTex("assets/grass.jpg", 600, 600);
  const asphaltTex = loadTex("assets/asphalt.jpg", 1, 1);

  // ---------------------------------------------------------------- geometry helpers
  function mergeGeoms(list) {
    const pos = [], norm = [], uv = [], col = [], idx = [];
    let off = 0;
    for (const g of list) {
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        norm.push(n.getX(i), n.getY(i), n.getZ(i));
        uv.push(u.getX(i), u.getY(i));
        col.push(c.getX(i), c.getY(i), c.getZ(i));
      }
      if (g.index) {
        for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
      } else {
        for (let i = 0; i < p.count; i++) idx.push(i + off);
      }
      off += p.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  }

  function quad(a, b, width, y, vScale, color) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const px = (-dz / len) * width / 2;
    const pz = (dx / len) * width / 2;
    const v = len / vScale;
    const pos = [
      a[0] + px, y, a[1] + pz,
      a[0] - px, y, a[1] - pz,
      b[0] + px, y, b[1] + pz,
      b[0] - px, y, b[1] - pz,
    ];
    const nor = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    const uvs = [0, 0, 1, 0, 0, v, 1, v];
    const c = [color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b, color.r, color.g, color.b];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    geo.setIndex([0, 2, 1, 1, 2, 3]);
    return geo;
  }

  function hash(n) {
    let x = Math.sin(n * 127.1) * 43758.5453;
    return x - Math.floor(x);
  }
  function polyArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) / 2;
  }

  // ---------------------------------------------------------------- world
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000),
    new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((mapMin[0] + mapMax[0]) / 2, -0.02, (mapMin[1] + mapMax[1]) / 2);
  ground.receiveShadow = true;
  scene.add(ground);

  const roadGeos = [], lineGeos = [];
  const roadColor = new THREE.Color(0.5, 0.5, 0.52);
  const lineColor = new THREE.Color(1, 1, 0.65);
  for (const r of ROADS) {
    for (let i = 0; i < r.p.length - 1; i++) {
      roadGeos.push(quad(r.p[i], r.p[i + 1], r.w, 0.02, 3, roadColor));
      lineGeos.push(quad(r.p[i], r.p[i + 1], 0.35, 0.045, 3, lineColor));
    }
  }
  const roadMesh = new THREE.Mesh(
    mergeGeoms(roadGeos),
    new THREE.MeshStandardMaterial({ map: asphaltTex, vertexColors: true, roughness: 0.93, metalness: 0 })
  );
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);
  scene.add(new THREE.Mesh(mergeGeoms(lineGeos), new THREE.MeshBasicMaterial({ vertexColors: true })));

  const WALL_COLORS = [0xc8b49a, 0xb5a08a, 0xd6cabb, 0xa8917c, 0xc27f66, 0x9aa3ab, 0xd8cfc0, 0xb98f6e];
  const ROOF_COLORS = [0x6d5b4c, 0x7a4a3a, 0x5c5148, 0x66594f];
  const bGeos = [];
  const wallC = new THREE.Color();
  const roofC = new THREE.Color();
  for (let bi = 0; bi < BUILDINGS.length; bi++) {
    const b = BUILDINGS[bi];
    const area = polyArea(b.p);
    if (area < 12) continue;
    const hh = hash(bi + 1);
    const h = area > 400 ? 7 + hh * 5 : 3.4 + hh * 3.4;
    const shape = new THREE.Shape(b.p.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    wallC.setHex(WALL_COLORS[bi % WALL_COLORS.length]);
    roofC.setHex(ROOF_COLORS[bi % ROOF_COLORS.length]);
    const pos = geo.attributes.position, nor = geo.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const c = nor.getY(i) > 0.5 ? roofC : wallC;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const uvAttr = new Float32Array(pos.count * 2);
    geo.setAttribute("uv", new THREE.BufferAttribute(uvAttr, 2));
    bGeos.push(geo);
  }
  const cityMesh = new THREE.Mesh(mergeGeoms(bGeos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }));
  cityMesh.castShadow = true;
  cityMesh.receiveShadow = true;
  scene.add(cityMesh);

  // building collision grid
  const CELL = 160;
  const grid = new Map();
  const key = (cx, cz) => cx + "," + cz;
  BUILDINGS.forEach((b, bi) => {
    if (polyArea(b.p) < 12) return;
    for (let cx = Math.floor(b.b[0] / CELL); cx <= Math.floor(b.b[2] / CELL); cx++) {
      for (let cz = Math.floor(b.b[1] / CELL); cz <= Math.floor(b.b[3] / CELL); cz++) {
        const k = key(cx, cz);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(bi);
      }
    }
  });
  function pointInPoly(x, z, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }
  function inBuilding(x, z) {
    const list = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return false;
    for (const bi of list) {
      if (x < BUILDINGS[bi].b[0] || x > BUILDINGS[bi].b[2] || z < BUILDINGS[bi].b[1] || z > BUILDINGS[bi].b[3]) continue;
      if (pointInPoly(x, z, BUILDINGS[bi].p)) return true;
    }
    return false;
  }
  function onRoadAt(x, z) {
    for (const r of ROADS) {
      const half = r.w / 2 + 0.6;
      for (let i = 0; i < r.p.length - 1; i++) {
        if (segDist2(x, z, r.p[i], r.p[i + 1]) < half * half) return true;
      }
    }
    return false;
  }
  function segDist2(px, pz, a, b) {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const l2 = dx * dx + dz * dz || 1;
    let t = ((px - a[0]) * dx + (pz - a[1]) * dz) / l2;
    t = Math.max(0, Math.min(1, t));
    const qx = a[0] + dx * t - px, qz = a[1] + dz * t - pz;
    return qx * qx + qz * qz;
  }

  // ---------------------------------------------------------------- trees
  function buildTreeGeometry() {
    const trunk = new THREE.CylinderGeometry(0.14, 0.2, 1.6, 5);
    trunk.translate(0, 0.8, 0);
    const c1 = new THREE.ConeGeometry(1.5, 2.6, 7);
    c1.translate(0, 2.6, 0);
    const c2 = new THREE.ConeGeometry(1.05, 2.0, 7);
    c2.translate(0, 4.0, 0);
    const parts = [[trunk, new THREE.Color(0x5e4326)], [c1, new THREE.Color(0x3d7a3a)], [c2, new THREE.Color(0x4f9440)]];
    const pos = [], norm = [], col = [], idx = [];
    let off = 0;
    for (const [g, c] of parts) {
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        norm.push(n.getX(i), n.getY(i), n.getZ(i));
        col.push(c.r, c.g, c.b);
      }
      const gi = g.index;
      for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + off);
      off += p.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  }
  const treeSpots = [];
  {
    let seedI = 0;
    const rnd = () => hash(++seedI * 3.7);
    for (const r of ROADS) {
      for (let i = 0; i < r.p.length - 1; i++) {
        const a = r.p[i], b = r.p[i + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        for (let d = rnd() * 16; d < len; d += 16) {
          const side = rnd() > 0.5 ? 1 : -1;
          const off = r.w / 2 + 2.5 + rnd() * 5.5;
          const x = a[0] + dir[0] * d - dir[1] * off * side;
          const z = a[1] + dir[1] * d + dir[0] * off * side;
          if (inBuilding(x, z) || onRoadAt(x, z) || treeSpots.length >= 900) continue;
          treeSpots.push([x, z, rnd()]);
        }
      }
    }
  }
  const treeMesh = new THREE.InstancedMesh(
    buildTreeGeometry(),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
    Math.max(1, treeSpots.length)
  );
  {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const tint = new THREE.Color();
    const treeUp = new THREE.Vector3(0, 1, 0);
    treeSpots.forEach(([x, z, rv], i) => {
      q.setFromAxisAngle(treeUp, rv * Math.PI * 2);
      const sc = 0.8 + rv * 0.9;
      s.set(sc, sc, sc);
      m.compose(new THREE.Vector3(x, 0, z), q, s);
      treeMesh.setMatrixAt(i, m);
      treeMesh.setColorAt(i, tint.setScalar(0.82 + rv * 0.36));
    });
    treeMesh.castShadow = true;
    treeMesh.instanceMatrix.needsUpdate = true;
  }
  scene.add(treeMesh);

  // ---------------------------------------------------------------- smoke
  const SMOKE_MAX = 44;
  const smokeTexData = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = (x - 31.5) / 31.5, dy = (y - 31.5) / 31.5;
      const d = Math.max(0, 1 - Math.hypot(dx, dy));
      const o = (y * 64 + x) * 4;
      smokeTexData[o] = smokeTexData[o + 1] = smokeTexData[o + 2] = 235;
      smokeTexData[o + 3] = Math.round(d * d * 255);
    }
  }
  const smokeTex = new THREE.DataTexture(smokeTexData, 64, 64);
  smokeTex.needsUpdate = true;
  const smokeMat = new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0, depthWrite: false, color: 0xcfd2d6 });
  const smokePool = [];
  for (let i = 0; i < SMOKE_MAX; i++) {
    const sp = new THREE.Sprite(smokeMat.clone());
    sp.visible = false;
    scene.add(sp);
    smokePool.push({ sp, life: 0, vx: 0, vz: 0 });
  }
  let smokeHead = 0;
  function spawnSmoke(x, z) {
    const p = smokePool[smokeHead];
    smokeHead = (smokeHead + 1) % SMOKE_MAX;
    p.life = 1;
    p.vx = (Math.random() - 0.5) * 1.4;
    p.vz = (Math.random() - 0.5) * 1.4;
    p.sp.position.set(x, 0.35, z);
    p.sp.scale.set(1.1, 1.1, 1);
    p.sp.visible = true;
  }
  function updateSmoke(dt) {
    for (const p of smokePool) {
      if (p.life <= 0) continue;
      p.life -= dt / 1.15;
      if (p.life <= 0) {
        p.sp.visible = false;
        continue;
      }
      p.sp.position.x += p.vx * dt;
      p.sp.position.z += p.vz * dt;
      p.sp.position.y += dt * 1.1;
      const grow = 1.1 + (1 - p.life) * 2.6;
      p.sp.scale.set(grow, grow, 1);
      p.sp.material.opacity = 0.42 * Math.pow(p.life, 1.4);
    }
  }

  // ---------------------------------------------------------------- coins
  const coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.12, 16);
  coinGeo.rotateX(Math.PI / 2);
  const coinsMesh = new THREE.InstancedMesh(
    coinGeo,
    new THREE.MeshLambertMaterial({ color: 0xffc93c, emissive: 0x8a6a10 }),
    COINS.length
  );
  coinsMesh.frustumCulled = false;
  scene.add(coinsMesh);
  const coinTaken = new Array(COINS.length).fill(false);
  const coinMats = new Array(COINS.length).fill(null).map(() => new THREE.Matrix4());
  function syncCoins(t) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const zero = new THREE.Vector3(0, 0, 0);
    for (let i = 0; i < COINS.length; i++) {
      if (coinTaken[i]) {
        m.compose(zero, q, zero);
      } else {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 2.6 + i);
        m.compose(new THREE.Vector3(COINS[i][0], 1.1, COINS[i][1]), q, s);
      }
      coinsMesh.setMatrixAt(i, m);
      coinMats[i].copy(m);
    }
    coinsMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- skids
  const SKID_MAX = 2400;
  const skidGeo = new THREE.PlaneGeometry(0.34, 1.4);
  skidGeo.rotateX(-Math.PI / 2);
  const skidMesh = new THREE.InstancedMesh(
    skidGeo,
    new THREE.MeshBasicMaterial({ color: 0x121212, transparent: true, opacity: 0.5, depthWrite: false }),
    SKID_MAX
  );
  skidMesh.frustumCulled = false;
  scene.add(skidMesh);
  let skidHead = 0;
  const skidM = new THREE.Matrix4();
  const skidQ = new THREE.Quaternion();
  const skidS = new THREE.Vector3(1, 1, 1);
  const skidP = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  function addSkid(x, z, angle) {
    skidQ.setFromAxisAngle(UP, Math.atan2(Math.cos(angle), Math.sin(angle)));
    skidP.set(x, 0.06, z);
    skidM.compose(skidP, skidQ, skidS);
    skidMesh.setMatrixAt(skidHead, skidM);
    skidHead = (skidHead + 1) % SKID_MAX;
    skidMesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- checkpoints
  // Arch gate: ported from raceGPS (Apache-2.0), packages/renderer-3d-lite checkpointGates.ts
  function buildArchGeometry() {
    const positions = [], indices = [];
    const width = 10, height = 5, thickness = 0.4, segments = 16;
    let idx = 0;
    for (const sx of [-width / 2, width / 2 - thickness]) {
      for (let y = 0; y <= height; y += height / 4) {
        positions.push(
          sx, y, -thickness / 2,
          sx, y, thickness / 2,
          sx + thickness, y, thickness / 2,
          sx + thickness, y, -thickness / 2
        );
        indices.push(idx, idx + 1, idx + 2, idx, idx + 2, idx + 3);
        idx += 4;
      }
    }
    for (let i = 0; i <= segments; i++) {
      const a = Math.PI * (i / segments);
      const cx = Math.cos(a) * (width / 2 - thickness / 2);
      const cy = height + Math.sin(a) * 2;
      positions.push(cx - thickness / 2, cy, -thickness / 2);
      positions.push(cx + thickness / 2, cy, -thickness / 2);
      positions.push(cx + thickness / 2, cy, thickness / 2);
      positions.push(cx - thickness / 2, cy, thickness / 2);
      if (i < segments) {
        indices.push(
          idx, idx + 1, idx + 2, idx, idx + 2, idx + 3,
          idx + 4, idx + 6, idx + 5, idx + 4, idx + 7, idx + 6
        );
      }
      idx += 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  const archGeo = buildArchGeometry();
  const archMat = new THREE.MeshBasicMaterial({
    color: 0x30e070,
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const gates = [];
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(archGeo, archMat);
    r.visible = false;
    scene.add(r);
    gates.push(r);
  }
  let routeMesh = null;
  function rebuildRouteRibbon() {
    if (routeMesh) {
      scene.remove(routeMesh);
      routeMesh.geometry.dispose();
      routeMesh = null;
    }
    if (course.length < 2) return;
    const geos = [];
    const c = new THREE.Color(0.2, 0.8, 1.0);
    for (let i = 0; i < course.length - 1; i++) geos.push(quad(course[i], course[i + 1], 1.6, 0.08, 3, c));
    routeMesh = new THREE.Mesh(
      mergeGeoms(geos),
      new THREE.MeshBasicMaterial({ color: 0x20c8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    routeMesh.frustumCulled = false;
    scene.add(routeMesh);
  }
  function updateRings() {
    const show = mode && (mode.id === "drift" || mode.id === "race") && state === S.PLAYING;
    if (routeMesh) routeMesh.visible = show;
    for (let i = 0; i < gates.length; i++) {
      const r = gates[i];
      if (!show || !course.length) { r.visible = false; continue; }
      const ci = (cpIndex + i) % course.length;
      const cp = course[ci];
      const prev = course[(ci - 1 + course.length) % course.length];
      const dir = mode.id === "race" && ci === 0
        ? [cp[0] - prev[0], cp[1] - prev[1]]
        : [course[(ci + 1) % course.length][0] - cp[0], course[(ci + 1) % course.length][1] - cp[1]];
      r.position.set(cp[0], 0, cp[1]);
      r.rotation.y = Math.atan2(dir[0], dir[1]);
      r.visible = true;
    }
  }

  // ---------------------------------------------------------------- car
  const carGroup = new THREE.Group();
  scene.add(carGroup);
  const PAINT = 0xdfe3ea;
  function tintCar(root, color) {
    root.traverse((o) => {
      if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === PAINT) {
        o.material = o.material.clone();
        o.material.color.setHex(color);
        o.castShadow = true;
      } else if (o.isMesh) {
        o.castShadow = true;
      }
    });
  }
  function buildFallbackCar() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.86, 0.55, 4.2),
      new THREE.MeshStandardMaterial({ color: PAINT, metalness: 0.55, roughness: 0.38 })
    );
    body.position.y = 0.55;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 1.9), new THREE.MeshStandardMaterial({ color: 0x22262b, metalness: 0.2, roughness: 0.25 }));
    cabin.position.set(0, 1.02, -0.25);
    g.add(body, cabin);
    const wg = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 12);
    wg.rotateZ(Math.PI / 2);
    const wm = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.85 });
    for (const [wx, wz] of [[-0.93, 1.4], [0.93, 1.4], [-0.93, -1.4], [0.93, -1.4]]) {
      const w = new THREE.Mesh(wg, wm);
      w.position.set(wx, 0.33, wz);
      g.add(w);
    }
    return g;
  }
  let carMesh = buildFallbackCar();
  carGroup.add(carMesh);

  // ---------------------------------------------------------------- audio
  const SFX = {};
  let audioReady = false;
  const AUD_EXT = (function () {
    try {
      const t = new Audio().canPlayType('audio/ogg; codecs="vorbis"');
      return t ? "ogg" : "wav";
    } catch (err) {
      return "wav";
    }
  })();
  for (const n of ["engine", "skid", "crash", "click", "beep", "go", "lap", "bank", "menu"]) {
    const a = new Audio();
    a.src = `assets/audio/${n}.${AUD_EXT}`;
    a.preload = "auto";
    SFX[n] = a;
  }
  function initAudio() {
    if (audioReady) return;
    audioReady = true;
    SFX.menu.loop = true;
    SFX.menu.volume = 0.3;
    SFX.menu.play().catch(() => {});
    SFX.engine.loop = true;
    SFX.engine.volume = 0;
    SFX.engine.play().catch(() => {});
    SFX.skid.loop = true;
    SFX.skid.volume = 0;
    SFX.skid.play().catch(() => {});
  }
  function sfx(name, vol = 1) {
    if (!audioReady) return;
    const a = SFX[name];
    a.volume = vol;
    a.currentTime = 0;
    a.play().catch(() => {});
  }

  // ---------------------------------------------------------------- state
  const S = { GARAGE: 0, COUNTDOWN: 1, PLAYING: 2, FINISHED: 3 };
  let state = S.GARAGE;
  let carIndex = 0;
  let modeIndex = 1;
  let mode = MODES[modeIndex];
  let course = [];
  function lsGet(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v === null || v === undefined ? d : v;
    } catch (err) {
      return d;
    }
  }
  function lsSet(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch (err) {}
  }
  let coinsBank = Number(lsGet("bd-coins", 0));
  let upg = JSON.parse(lsGet("bd-upg", '{"power":0,"grip":0,"tires":0}'));
  let bestRace = Number(lsGet("bd-best", 0));
  let bestDrift = Number(lsGet("bd-drift", 0));

  const car = { x: M.start[0] / PX, z: M.start[1] / PX, angle: 0, vx: 0, vz: 0, speedKmh: 0, latSlip: 0 };
  const keys = {};
  let lap = 1;
  let lapTime = 0;
  let raceTime = 0;
  let cpIndex = 0;
  let sessionCoins = 0;
  let pending = 0;
  let multiplier = 1;
  let driftScore = 0;
  let driftIdle = 0;
  let countdown = 0;
  let crashCooldown = 0;
  let shake = 0;
  let skidAcc = 0;
  let smokeAcc = 0;
  let gpxCourse = null;

  function carStats() {
    const c = CARS[carIndex];
    return {
      power: (c.power * Math.pow(1.07, upg.power)) / 34,
      top: (c.top * Math.pow(1.05, upg.power)) / 10,
      grip: c.grip * Math.pow(1.06, upg.grip),
      steer: c.steer * Math.pow(1.05, upg.tires),
    };
  }
  function upgCost(lvl) {
    return 150 * Math.pow(2, lvl);
  }
  function saveProgress() {
    lsSet("bd-coins", String(coinsBank));
    lsSet("bd-upg", JSON.stringify(upg));
  }
  const IS_TOUCH = "ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0;

  try {
    new GLTFLoader().load(
      "assets/models/car.glb",
      (gltf) => {
        carGroup.remove(carMesh);
        carMesh = gltf.scene;
        carGroup.add(carMesh);
        tintCar(carMesh, CARS[carIndex].color);
      },
      undefined,
      () => tintCar(carMesh, CARS[carIndex].color)
    );
  } catch (err) {
    tintCar(carMesh, CARS[carIndex].color);
  }

  function facingAngle(from, to) {
    return Math.atan2(to[1] - from[1], to[0] - from[0]);
  }
  function placeCar() {
    carGroup.position.set(car.x, 0, car.z);
    carGroup.rotation.y = Math.atan2(Math.cos(car.angle), Math.sin(car.angle));
  }
  function respawn() {
    const target = course.length ? course[Math.min(cpIndex, course.length - 1)] : [car.x, car.z];
    car.x = target[0];
    car.z = target[1];
    const nxt = course.length ? course[(cpIndex + 1) % course.length] : null;
    car.angle = nxt ? facingAngle(target, nxt) : car.angle;
    car.vx = car.vz = 0;
    pending = 0;
    multiplier = 1;
    placeCar();
  }

  function startRace() {
    mode = MODES[modeIndex];
    course = mode.id === "race" && gpxCourse ? gpxCourse : COURSE;
    rebuildRouteRibbon();
    coinTaken.fill(false);
    sessionCoins = 0;
    pending = 0;
    multiplier = 1;
    driftScore = 0;
    lap = 1;
    lapTime = 0;
    raceTime = 0;
    cpIndex = 0;
    countdown = 3.6;
    state = S.COUNTDOWN;
    overlay.classList.remove("hidden");
    overlay.classList.add("clear");
    if (audioReady) {
      SFX.menu.pause();
    }
    respawn();
    ovTitle.textContent = "";
    ovBody.innerHTML = "";
    ovHint.textContent = "";
  }
  function backToGarage() {
    state = S.GARAGE;
    overlay.classList.remove("hidden");
    overlay.classList.remove("clear");
    modeIndex = MODES.indexOf(mode);
    if (audioReady) {
      SFX.engine.volume = 0;
      SFX.skid.volume = 0;
      SFX.menu.play().catch(() => {});
    }
    renderGarage();
  }
  function finishRace() {
    state = S.FINISHED;
    overlay.classList.remove("hidden");
    overlay.classList.remove("clear");
    if (audioReady) {
      SFX.engine.volume = 0;
      SFX.skid.volume = 0;
    }
    const score = Math.round(totalScore());
    let extra = "";
    if (mode.id === "drift") {
      if (score > bestDrift) {
        bestDrift = score;
        localStorage.setItem("bd-drift", String(bestDrift));
        extra = `<br>New best drift!`;
      }
    } else if (mode.id === "race") {
      if (!bestRace || raceTime < bestRace) {
        bestRace = raceTime;
        localStorage.setItem("bd-best", String(bestRace));
        extra = `<br>New best time!`;
      }
    }
    saveProgress();
    ovTitle.textContent = mode.id === "drift" ? "DRIFT DONE" : mode.id === "race" ? "FINISH" : "RESULT";
    ovBody.innerHTML =
      (mode.id === "drift"
        ? `Drift score: <span class="car">${score}</span>`
        : mode.id === "race"
        ? `Time: <span class="car">${fmtTime(raceTime)}</span>`
        : `Coins: <span class="car">+${sessionCoins}</span> — drift ${score}`) + extra;
    ovHint.textContent = IS_TOUCH ? "Tik ergens om terug naar de garage te gaan" : "Press ENTER for the garage";
  }
  function totalScore() {
    return driftScore + Math.round(pending * multiplier);
  }
  function fmtTime(t) {
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${m}:${s.toFixed(1).padStart(4, "0")}`;
  }

  // ---------------------------------------------------------------- garage
  function statBar(v, max) {
    const pct = Math.max(8, Math.min(100, Math.round((v / max) * 100)));
    return `<span class="bar"><span style="width:${pct}%"></span></span>`;
  }
  function renderGarage() {
    const c = CARS[carIndex];
    const st = carStats();
    const upgHtml = UPG_DEFS.map((d, i) => {
      const lvl = upg[d.key];
      const cost = upgCost(lvl);
      const can = lvl < UPG_MAX && coinsBank >= cost;
      return `<div class="upg"><span class="tlink" data-act="upg-${d.k}"><b>[${d.k}] ${d.label}</b> ${"■".repeat(lvl)}${"□".repeat(UPG_MAX - lvl)}</span> ${
        lvl < UPG_MAX ? `<span class="${can ? "afford" : "cost"}">${cost} c</span>` : "<span class='max'>MAX</span>"
      }</div>`;
    }).join("");
    const modeHtml = MODES.map(
      (m, i) => `<span class="tlink ${i === modeIndex ? "sel" : ""}" data-act="mode-${i + 1}">${i === modeIndex ? "▸" : "&nbsp;&nbsp;"}[${i + 1}] ${m.label}</span>`
    ).join("<br>");
    ovTitle.textContent = "BLASTDUST";
    ovBody.innerHTML = `
      <div class="garage-car"><span class="tlink" data-act="car-prev">◀</span><span class="swatch" style="background:${c.hex}"></span><b class="car">${c.name}</b> — ${c.blurb}<span class="tlink" data-act="car-next">▶</span></div>
      <div class="garage-stats">
        <div>Power ${statBar(st.power * 34, 520)}</div>
        <div>Top speed ${statBar(st.top * 10, 560)}</div>
        <div>Grip ${statBar(st.grip, 8)}</div>
        <div>Steering ${statBar(st.steer, 4)}</div>
      </div>
      <div class="garage-modes">${modeHtml}</div>
      <div class="garage-upg">${upgHtml}</div>
      <div class="garage-bank">Coins: <span class="car">${coinsBank}</span> · Best drift <span class="car">${bestDrift}</span> · Best race <span class="car">${bestRace ? fmtTime(bestRace) : "—"}</span></div>
      <div class="garage-gpx"><span class="tlink" data-act="gpx">GPX track for Street Race${gpxCourse ? " (loaded ✓)" : ""}</span></div>
      <button class="tstart" data-act="start">START ▶</button>`;
    ovHint.textContent = IS_TOUCH
      ? "Tik op START om te rijden — tik ◀ ▶ voor een andere auto"
      : "← → car · 1/2/3 mode · Q/E/T upgrade · ENTER drive";
    saveProgress();
  }

  function garageTap(e) {
    const t = e.target;
    const act = t && t.getAttribute ? t.getAttribute("data-act") : null;
    if (!act || state !== S.GARAGE) return;
    initAudio();
    if (act === "start") {
      sfx("click", 0.8);
      startRace();
    } else if (act === "car-prev") {
      garageKey("arrowleft");
    } else if (act === "car-next") {
      garageKey("arrowright");
    } else if (act.startsWith("mode-")) {
      garageKey(act.slice(5));
    } else if (act.startsWith("upg-")) {
      garageKey(act.slice(4).toLowerCase());
    } else if (act === "gpx") {
      garageKey("g");
    }
  }
  ovBody.addEventListener("click", (e) => {
    const t = e.target;
    if (t && t.__bdTapped) return;
    garageTap(e);
  });
  ovBody.addEventListener(
    "pointerup",
    (e) => {
      const t = e.target;
      const act = t && t.getAttribute ? t.getAttribute("data-act") : null;
      if (!act) return;
      t.__bdTapped = true;
      setTimeout(() => {
        t.__bdTapped = false;
      }, 600);
      garageTap(e);
    },
    { passive: true }
  );
  window.addEventListener("pointerdown", () => {
    if (state === S.FINISHED) backToGarage();
  });

  function garageKey(k) {
    if (k === "arrowleft") {
      carIndex = (carIndex + CARS.length - 1) % CARS.length;
      sfx("click", 0.6);
      retint();
      renderGarage();
    } else if (k === "arrowright") {
      carIndex = (carIndex + 1) % CARS.length;
      sfx("click", 0.6);
      retint();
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
        sfx("bank", 0.8);
        renderGarage();
      } else {
        sfx("beep", 0.5);
      }
    } else if (k === "g") {
      gpxFile.click();
    }
  }
  function retint() {
    tintCar(carMesh, CARS[carIndex].color);
  }

  // ---------------------------------------------------------------- gpx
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
        const latR = Math.cos((M.lat0 * Math.PI) / 180);
        const proj = pts.map(([lon, lat]) => [
          ((lon - M.lon0) * D2M * latR * PX) / PX,
          ((M.lat0 - lat) * D2M * PX) / PX,
        ]);
        const out = [proj[0]];
        let acc = 0;
        const STEP = 11;
        for (let i = 0; i < proj.length - 1; i++) {
          let a = proj[i];
          const b = proj[i + 1];
          let dx = b[0] - a[0];
          let dz = b[1] - a[1];
          let seg = Math.hypot(dx, dz);
          while (acc + seg >= STEP) {
            const t = (STEP - acc) / seg;
            a = [a[0] + dx * t, a[1] + dz * t];
            out.push([a[0], a[1]]);
            dx = b[0] - a[0];
            dz = b[1] - a[1];
            seg = Math.hypot(dx, dz);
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

  // ---------------------------------------------------------------- input
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    initAudio();
    if (state === S.GARAGE) {
      if (k === "enter") {
        sfx("click", 0.8);
        startRace();
      } else {
        garageKey(k);
      }
      return;
    }
    if (state === S.FINISHED) {
      if (k === "enter") backToGarage();
      return;
    }
    if (k === "r") {
      sfx("click", 0.6);
      respawn();
      return;
    }
    if (k === "escape") {
      sfx("click", 0.6);
      backToGarage();
      return;
    }
    keys[k] = true;
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => {
    keys[e.key.toLowerCase()] = false;
  });
  window.addEventListener("pointerdown", initAudio, { once: true });
  window.addEventListener(
    "touchmove",
    (e) => e.preventDefault(),
    { passive: false }
  );

  const TOUCH_KEYS = { "t-left": "arrowleft", "t-right": "arrowright", "t-gas": "arrowup", "t-brake": "arrowdown", "t-hand": " " };
  for (const [id, k] of Object.entries(TOUCH_KEYS)) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener(
      "pointerdown",
      (e) => {
        e.preventDefault();
        initAudio();
        keys[k] = true;
      },
      { passive: false }
    );
    const off = (e) => {
      e.preventDefault();
      keys[k] = false;
    };
    el.addEventListener("pointerup", off);
    el.addEventListener("pointercancel", off);
    el.addEventListener("pointerleave", off);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- physics
  function physics(dt) {
    const st = carStats();
    const speedScale = mode.id === "drift" ? 1 : 0.75;
    const top = st.top * speedScale;
    const fx = Math.cos(car.angle), fz = Math.sin(car.angle);
    const rx = -fz, rz = fx;
    const onRoad = onRoadAt(car.x, car.z);

    let vF = car.vx * fx + car.vz * fz;
    let vR = car.vx * rx + car.vz * rz;
    const throttle = keys["arrowup"] || keys["w"];
    const braking = keys["arrowdown"] || keys["s"];
    const handbrake = keys[" "];
    const steerIn = (keys["arrowleft"] || keys["a"] ? 1 : 0) - (keys["arrowright"] || keys["d"] ? 1 : 0);

    if (throttle && vF < top) vF += st.power * speedScale * dt * (onRoad ? 1 : 0.45);
    if (braking) vF -= 20 * dt;
    if (handbrake) vF -= 24 * dt;
    vF -= vF * 0.35 * dt;
    if (vF < -8) vF = -8;

    const steerEffect = Math.min(1, Math.abs(vF) / 14);
    car.angle += steerIn * st.steer * speedScale * steerEffect * dt * (vF < -1 ? -1 : 1);

    const grip = st.grip * (handbrake ? 0.32 : 1) * (onRoad ? 1 : 0.62);
    vR -= vR * Math.min(1, grip * dt);

    car.vx = fx * vF + rx * vR;
    car.vz = fz * vF + rz * vR;
    car.latSlip = vR;

    const nx = car.x + car.vx * dt;
    const nz = car.z + car.vz * dt;
    if (inBuilding(nx, car.z)) {
      car.vx *= -0.25;
      crash();
    } else {
      car.x = nx;
    }
    if (inBuilding(car.x, nz)) {
      car.vz *= -0.25;
      crash();
    } else {
      car.z = nz;
    }
    const pad = 120;
    car.x = Math.max(mapMin[0] - pad, Math.min(mapMax[0] + pad, car.x));
    car.z = Math.max(mapMin[1] - pad, Math.min(mapMax[1] + pad, car.z));

    car.speedKmh = Math.abs(vF) * 3.6;
    const speed = Math.hypot(car.vx, car.vz);

    // drift scoring + skid marks
    const drifting = onRoad && Math.abs(vR) > 11 && speed > 18;
    if (drifting) {
      pending += Math.abs(vR) * dt * 1.75;
      multiplier = Math.min(5, 1 + Math.floor(pending / 1200));
      driftIdle = 0;
      skidAcc += speed * dt;
      const bx = car.x - fx * 1.4, bz = car.z - fz * 1.4;
      if (skidAcc > 1.1) {
        skidAcc = 0;
        addSkid(bx + rx * 0.93, bz + rz * 0.93, car.angle);
        addSkid(bx - rx * 0.93, bz - rz * 0.93, car.angle);
      }
      smokeAcc += dt;
      if (smokeAcc > 0.09) {
        smokeAcc = 0;
        spawnSmoke(bx + rx * 0.93, bz + rz * 0.93);
        spawnSmoke(bx - rx * 0.93, bz - rz * 0.93);
      }
    } else if (pending > 0) {
      driftIdle += dt;
      if (driftIdle > 0.8) {
        const gained = Math.round(pending * multiplier);
        driftScore += gained;
        coinsBank += Math.round(gained / 20);
        pending = 0;
        multiplier = 1;
      }
    }
    if (crashCooldown > 0) crashCooldown -= dt;
    if (shake > 0) shake = Math.max(0, shake - dt * 3);

    // coins
    for (let i = 0; i < COINS.length; i++) {
      if (coinTaken[i]) continue;
      const dx = COINS[i][0] - car.x, dz = COINS[i][1] - car.z;
      if (dx * dx + dz * dz < 4.4 * 4.4) {
        coinTaken[i] = true;
        sessionCoins++;
        coinsBank += 10;
        sfx("bank", 0.7);
      }
    }

    // checkpoints / laps / finish
    if (course.length && (mode.id === "drift" || mode.id === "race")) {
      const nxt = course[(cpIndex + 1) % course.length];
      const dx = nxt[0] - car.x, dz = nxt[1] - car.z;
      if (dx * dx + dz * dz < 14 * 14) {
        cpIndex++;
        if (cpIndex >= course.length) {
          cpIndex = 0;
          if (mode.id === "drift") {
            lap++;
            sfx("lap", 0.8);
            lapTime = 0;
            if (lap > mode.laps) {
              finishRace();
              return;
            }
          } else {
            finishRace();
            return;
          }
        } else if (mode.id === "race") {
          sfx("beep", 0.4);
        }
      }
    }

    lapTime += dt;
    raceTime += dt;

    if (audioReady) {
      SFX.engine.playbackRate = 0.6 + (Math.abs(vF) / Math.max(top, 1)) * 0.9;
      SFX.engine.volume = 0.18;
      SFX.skid.volume = drifting ? Math.min(0.5, Math.abs(vR) / 30) : 0;
      SFX.skid.playbackRate = 0.85 + Math.min(0.4, Math.abs(vR) / 40);
    }
  }
  function crash() {
    if (crashCooldown > 0) return;
    crashCooldown = 0.7;
    shake = 1;
    pending = 0;
    multiplier = 1;
    sfx("crash", 0.8);
  }

  // ---------------------------------------------------------------- camera
  const camPos = new THREE.Vector3(0, 6, -12);
  const camTgt = new THREE.Vector3();
  let camRoll = 0;
  function updateCamera(dt) {
    const fx = Math.cos(car.angle), fz = Math.sin(car.angle);
    if (state === S.COUNTDOWN) {
      const a = performance.now() * 0.0012;
      camPos.set(car.x + Math.cos(a) * 11, 4.2, car.z + Math.sin(a) * 11);
      camera.position.lerp(camPos, Math.min(1, dt * 5));
      camTgt.set(car.x, 1, car.z);
      camera.lookAt(camTgt);
      camera.fov = 62;
      camera.updateProjectionMatrix();
      return;
    }
    const speed = Math.hypot(car.vx, car.vz);
    const dist = 8.2 + Math.min(4, speed * 0.09);
    const height = 3.2 + Math.min(1.4, speed * 0.03);
    camPos.set(car.x - fx * dist, height, car.z - fz * dist);
    camera.position.lerp(camPos, Math.min(1, dt * 4.5));
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.5;
      camera.position.y += (Math.random() - 0.5) * shake * 0.35;
    }
    camTgt.set(car.x + fx * 7, 1.1, car.z + fz * 7);
    camera.lookAt(camTgt);
    // speed FOV and buffet shake — ramp values from LibreCorsa camera-feel.ts (AGPL-3.0)
    const kt = Math.min(1, Math.max(0, (car.speedKmh - 60) / (320 - 60)));
    const sr = kt * kt * (3 - 2 * kt);
    camera.fov += (62 + 12 * sr - camera.fov) * Math.min(1, dt * 5);
    camera.updateProjectionMatrix();
    const bt = performance.now() * 0.001;
    const bv = Math.min(1, car.speedKmh / 340);
    const buffet = bv * bv * 0.6 + shake * 0.8;
    const rollT =
      Math.sin(bt * 2 * Math.PI * 15.1 + 2.1) * 0.55 + Math.sin(bt * 2 * Math.PI * 23.9 + 0.4) * 0.45;
    const driftRoll = Math.max(-1, Math.min(1, (car.latSlip || 0) / 45)) * 0.05;
    camRoll += (driftRoll - camRoll) * Math.min(1, dt * 4);
    camera.rotateZ(rollT * buffet * 0.008 + camRoll);
  }

  // ---------------------------------------------------------------- minimap
  function drawMinimap() {
    const w = minimap.width, h = minimap.height;
    mmCtx.clearRect(0, 0, w, h);
    mmCtx.fillStyle = "rgba(10,14,20,0.72)";
    mmCtx.fillRect(0, 0, w, h);
    const spanX = mapMax[0] - mapMin[0], spanZ = mapMax[1] - mapMin[1];
    const sc = Math.min((w - 14) / spanX, (h - 14) / spanZ);
    const ox = 7 - mapMin[0] * sc + (w - 14 - spanX * sc) / 2;
    const oy = 7 - mapMin[1] * sc + (h - 14 - spanZ * sc) / 2;
    const tx = (p) => ox + p[0] * sc;
    const ty = (p) => oy + p[1] * sc;
    mmCtx.strokeStyle = "#4a5260";
    for (const r of ROADS) {
      mmCtx.lineWidth = Math.max(1, r.w * sc);
      mmCtx.beginPath();
      mmCtx.moveTo(tx(r.p[0]), ty(r.p[0]));
      for (let i = 1; i < r.p.length; i++) mmCtx.lineTo(tx(r.p[i]), ty(r.p[i]));
      mmCtx.stroke();
    }
    if (course.length) {
      mmCtx.strokeStyle = "#ffd23c";
      mmCtx.lineWidth = 1.4;
      mmCtx.beginPath();
      mmCtx.moveTo(tx(course[0]), ty(course[0]));
      for (let i = 1; i < course.length; i++) mmCtx.lineTo(tx(course[i]), ty(course[i]));
      if (mode.id === "drift") mmCtx.closePath();
      mmCtx.stroke();
    }
    mmCtx.fillStyle = "#ff5a3c";
    mmCtx.beginPath();
    mmCtx.arc(tx([car.x, car.z]), ty([car.x, car.z]), 3, 0, Math.PI * 2);
    mmCtx.fill();
  }

  // ---------------------------------------------------------------- hud
  function updateHud() {
    hudSpeed.textContent = `${Math.round(car.speedKmh)} KM/H`;
    if (mode.id === "drift") {
      hudLap.textContent = `LAP ${Math.min(lap, mode.laps)}/${mode.laps}`;
      hudTime.textContent = fmtTime(lapTime);
    } else if (mode.id === "race") {
      hudLap.textContent = `CP ${Math.min(cpIndex + 1, course.length)}/${course.length}`;
      hudTime.textContent = fmtTime(raceTime);
    } else {
      hudLap.textContent = "";
      hudTime.textContent = "";
    }
    hudDrift.textContent = pending > 0 ? `DRIFT ${Math.round(pending * multiplier)} x${multiplier}` : "";
    hudScore.textContent = `🪙 ${coinsBank + sessionCoins}`;
  }

  // ---------------------------------------------------------------- loop
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state === S.COUNTDOWN) {
      const prev = Math.ceil(countdown);
      countdown -= dt;
      const cur = Math.ceil(countdown);
      if (cur !== prev && cur > 0) sfx("beep", 0.7);
      if (countdown <= 0) {
        state = S.PLAYING;
        sfx("go", 0.9);
        overlay.classList.add("hidden");
        overlay.classList.remove("clear");
        ovTitle.textContent = "";
      } else {
        ovTitle.textContent = String(cur);
      }
    } else if (state === S.PLAYING) {
      physics(dt);
      updateRings();
      updateHud();
      drawMinimap();
      ovTitle.textContent = "";
    }
    placeCar();
    syncCoins(now * 0.001);
    updateSmoke(dt);
    sun.position.set(car.x + sunDir.x * 140, sunDir.y * 140, car.z + sunDir.z * 140);
    sun.target.position.set(car.x, 0, car.z);
    sun.target.updateMatrixWorld();
    updateCamera(dt);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  if ("ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0) {
    const touchBar = document.getElementById("touch");
    if (touchBar) touchBar.classList.add("force");
  }

  renderGarage();

  if (!glWorks) {
    ovHint.textContent = "WebGL werkt niet op deze telefoon \u2014 update Chrome/iOS en probeer opnieuw";
  }

  // debug hooks (used by automated smoke tests)
  window.__bdLoaded = true;
  window.BD = {
    diag() {
      return {
        v: "v11",
        screen: window.innerWidth + "x" + window.innerHeight,
        dpr: window.devicePixelRatio,
        gl: glWorks,
        touch: IS_TOUCH,
        ua: navigator.userAgent.slice(0, 60),
        state,
      };
    },
    teleport(x, z, angle) {
      car.x = x;
      car.z = z;
      car.angle = angle;
      car.vx = car.vz = 0;
      placeCar();
    },
    drive(keysOn) {
      Object.assign(keys, keysOn);
    },
    state() {
      return {
        state,
        mode: mode.id,
        cpIndex,
        lap,
        kmh: car.speedKmh,
        coins: sessionCoins,
        bank: coinsBank,
        pending,
        score: Math.round(pending * multiplier),
      };
    },
  };
})();
