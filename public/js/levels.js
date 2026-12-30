// Peta-peta permainan. Semua rintangan bergerak deterministik berdasarkan waktu server,
// jadi semua pemain melihat gerakan yang sama tanpa perlu mengirim data rintangan.
import * as THREE from 'three';
import { Collider } from './physics.js';
import { mergeColored } from './character.js';
import { FINAL_LAYERS, FINAL_RINGS, TILE_DELAY } from '../shared/data.js';

const UNIT = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 24),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 12),
  hex: new THREE.CylinderGeometry(1, 1, 1, 6),
  sphere: new THREE.SphereGeometry(1, 18, 12),
};
const matCache = new Map();
const mat = (c) => { let m = matCache.get(c); if (!m) { m = new THREE.MeshLambertMaterial({ color: c }); matCache.set(c, m); } return m; };

function stripeTex(a, b, n = 8) {
  const key = `s:${a}:${b}:${n}`;
  let m = matCache.get(key);
  if (m) return m;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = a; g.fillRect(0, 0, 64, 64);
  g.fillStyle = b;
  for (let i = -64; i < 128; i += 64 / n * 2) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64 / n, 0); g.lineTo(i + 64 / n - 64, 64); g.lineTo(i - 64, 64); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 1);
  m = new THREE.MeshLambertMaterial({ map: t });
  matCache.set(key, m);
  return m;
}
function checkerMat() {
  let m = matCache.get('checker');
  if (m) return m;
  const c = document.createElement('canvas'); c.width = 64; c.height = 16;
  const g = c.getContext('2d');
  for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1);
  m = new THREE.MeshLambertMaterial({ map: t });
  matCache.set('checker', m);
  return m;
}

const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const mod = (a, n) => ((a % n) + n) % n;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const E = new THREE.Euler();

// ------------------------------------------------------------------ builder
class Builder {
  constructor(scene, world) {
    this.world = world;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.statics = []; // untuk digabung
    this.updaters = [];
  }
  _mesh(geo, material, pos, scale, rot) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(...pos); m.scale.set(...scale);
    if (rot) m.rotation.set(...rot);
    this.group.add(m);
    return m;
  }
  // kotak: pos = pusat, size = ukuran penuh
  box(pos, size, color, o = {}) {
    const moving = !!o.motion;
    const half = size.map((v) => v / 2);
    if (!moving && !o.material && !o.noMerge) {
      const q = new THREE.Quaternion().setFromEuler(E.set(...(o.rot || [0, 0, 0])));
      this.statics.push({ geo: UNIT.box, color: new THREE.Color(color), m: new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...size)) });
      if (o.deco) return null;
      return this.world.add(new Collider({ type: 'box', half, pos, rot: o.rot, bounce: o.bounce, stun: o.stun }));
    }
    const mesh = new THREE.Mesh(UNIT.box, o.material || mat(color));
    const inner = new THREE.Group();
    mesh.scale.set(...size);
    inner.add(mesh);
    this.group.add(inner);
    if (o.deco) { inner.position.set(...pos); if (o.rot) inner.rotation.set(...o.rot); return inner; }
    return this.world.add(new Collider({ type: 'box', half, pos, rot: o.rot, motion: o.motion, bounce: o.bounce, stun: o.stun, mesh: inner, onUpdate: o.onUpdate }));
  }
  floor(x, z, w, d, color, top = 0, thick = 1.2, o = {}) { return this.box([x, top - thick / 2, z], [w, thick, d], color, o); }
  cyl(pos, r, h, color, o = {}) {
    const geo = o.segs === 6 ? UNIT.hex : r < 1 ? UNIT.cylLo : UNIT.cyl;
    if (!o.motion && !o.material && !o.noMerge) {
      this.statics.push({ geo, color: new THREE.Color(color), m: new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion(), new THREE.Vector3(r, h, r)) });
      if (o.deco) return null;
      return this.world.add(new Collider({ type: 'cyl', radius: o.colR || r, hh: h / 2, pos, bounce: o.bounce, stun: o.stun, onStand: o.onStand, data: o.data }));
    }
    const inner = new THREE.Group();
    const mesh = new THREE.Mesh(geo, o.material || mat(color));
    mesh.scale.set(r, h, r);
    inner.add(mesh);
    this.group.add(inner);
    if (o.deco) { inner.position.set(...pos); return inner; }
    return this.world.add(new Collider({ type: 'cyl', radius: o.colR || r, hh: h / 2, pos, motion: o.motion, bounce: o.bounce, stun: o.stun, mesh: inner, onStand: o.onStand, onUpdate: o.onUpdate }));
  }
  ball(pos, r, color, o = {}) {
    const inner = new THREE.Group();
    const mesh = new THREE.Mesh(UNIT.sphere, o.material || mat(color));
    mesh.scale.setScalar(r);
    inner.add(mesh);
    this.group.add(inner);
    if (o.deco) { inner.position.set(...pos); return inner; }
    return this.world.add(new Collider({ type: 'sphere', radius: r, pos, motion: o.motion, bounce: o.bounce, stun: o.stun, mesh: inner, onUpdate: o.onUpdate }));
  }
  ramp(x, z0, y0, z1, y1, w, color) {
    const len = Math.hypot(z1 - z0, y1 - y0);
    const ang = Math.atan2(y1 - y0, z1 - z0);
    const th = 1;
    // pusat: titik tengah permukaan dikurangi setengah tebal searah normal
    const nx = 0, ny = Math.cos(ang), nz = -Math.sin(ang);
    const cx = x, cyy = (y0 + y1) / 2 - ny * th / 2, cz = (z0 + z1) / 2 - nz * th / 2;
    return this.box([cx + nx, cyy, cz], [w, th, len + 0.4], color, { rot: [-ang, 0, 0] });
  }
  finishArch(z, y, w) {
    for (const s of [-1, 1]) this.box([s * (w / 2 + 0.6), y + 3, z], [1.2, 6, 1.2], '#ffffff');
    this.box([0, y + 6.4, z], [w + 2.4, 1.4, 1.2], '#fff', { material: checkerMat(), noMerge: true });
    this.box([0, y + 0.02, z], [w, 0.06, 1.2], '#fff', { material: checkerMat(), deco: true, noMerge: true });
  }
  update(fn) { this.updaters.push(fn); }
  finalize() {
    if (this.statics.length) {
      const m = new THREE.Mesh(mergeColored(this.statics), new THREE.MeshLambertMaterial({ vertexColors: true }));
      this.group.add(m);
    }
    return this.group;
  }
}

// gerakan berulang
const spinY = (cx, cy, cz, speedFn) => (t, p, q) => { p.set(cx, cy, cz); q.setFromEuler(E.set(0, speedFn(t), 0)); };

function decorSky(b, z0, z1) {
  // awan & pulau dekorasi (tanpa collider)
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const z = z0 + (z1 - z0) * hash(i, 3);
    const x = side * (28 + hash(i, 5) * 25);
    const y = -6 + hash(i, 7) * 18;
    const col = ['#ffffff', '#ffe3f1', '#e7f3ff'][i % 3];
    b.statics.push({ geo: UNIT.sphere, color: new THREE.Color(col), m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(4 + hash(i) * 5, 1.6 + hash(i, 2), 3 + hash(i, 9) * 3)) });
  }
}

// =================================================================== PETA
export const LEVELS = {};

// ---------- pratinjau menu
LEVELS.preview = (b) => {
  b.cyl([0, -0.25, 0], 1.6, 0.5, '#ffffff');
  b.cyl([0, -0.65, 0], 1.9, 0.3, '#ff5fa2');
  return { spawn: () => ({ x: 0, y: 0.1, z: 0, yaw: 0 }), camYaw: 0, killY: -20 };
};

// ---------- lobby
LEVELS.lobby = (b) => {
  b.cyl([0, -0.6, 0], 16, 1.2, '#8fd6ff');
  b.cyl([0, -0.55, 0], 12, 1.2, '#b9e8ff', { deco: true });
  b.cyl([0, -1.6, 0], 16.5, 1, '#ff5fa2', { deco: true });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    b.cyl([Math.cos(a) * 9, 0.6, Math.sin(a) * 9], 0.9, 1.2, '#ffd23f', { bounce: 10, stun: 0.4 });
  }
  // palang putar mini
  b.cyl([0, 0.6, -9], 0.4, 1.2, '#444');
  b.box([0, 0.45, -9], [8, 0.45, 0.45], '#ff4d4d', { material: stripeTex('#ffd23f', '#222'), motion: spinY(0, 0.45, -9, (t) => t * 1.2), bounce: 6, stun: 0.4 });
  // tangga ke panggung
  b.box([0, 0.5, 8], [5, 1, 3], '#a66bff');
  b.box([0, 1, 10.5], [7, 2, 3], '#c69bff');
  b.box([0, 1.5, 12.8], [9, 3, 2.4], '#a66bff');
  for (let i = 0; i < 4; i++) b.box([(i - 1.5) * 2.2, 3.15, 12.8], [0.3, 0.3, 0.3], ['#ff5fa2', '#ffd23f', '#3ec1ff', '#6fe36b'][i], { deco: true });
  decorSky(b, -40, 40);
  return {
    spawn: () => ({ x: (Math.random() - 0.5) * 8, y: 0.5, z: (Math.random() - 0.5) * 8, yaw: Math.PI }),
    respawn: () => ({ x: (Math.random() - 0.5) * 6, y: 4, z: (Math.random() - 0.5) * 6, yaw: Math.PI }),
    camYaw: 0, killY: -15,
  };
};

function raceSpawn(i, z0 = 1) {
  const col = i % 5, row = Math.floor(i / 5);
  return { x: (col - 2) * 2.6 + (row % 2) * 1.2, y: 0.2, z: z0 + row * 2.3, yaw: 0 };
}
function startArea(b) {
  b.floor(0, 0.5, 18, 21, '#7ed6ff');
  b.box([0, 1, -10.5], [18, 2, 1], '#5bb8e8');
  for (let i = 0; i < 6; i++) b.box([-7.5 + i * 3, 2.2, -10.5], [1, 0.4, 1], i % 2 ? '#ffd23f' : '#ff5fa2', { deco: true });
  for (const s of [-1, 1]) b.box([s * 9.6, 0.4, 0.5], [1.2, 0.8, 21], '#5bb8e8');
}
function checkpointRespawn(cps) {
  return (maxZ) => {
    let cp = cps[0];
    for (const c of cps) if (maxZ >= c.z + 0.5) cp = c;
    return { x: (Math.random() - 0.5) * cp.w, y: cp.y + 2.5, z: cp.z + 1.5, yaw: 0 };
  };
}

// ---------- Balapan A: Bukit Ricuh
LEVELS.race_a = (b) => {
  startArea(b);
  // 1. platform geser
  [14, 20, 26, 32].forEach((z, row) => {
    for (const side of [-1, 1]) {
      b.box([0, -0.5, z], [5, 1, 4], row % 2 ? '#ffd23f' : '#ffb347', {
        motion: (t, p, q) => { p.set(side * 4.5 + 3.5 * Math.sin(t * 1.1 + row * 1.3), -0.5, z); q.identity(); },
      });
    }
  });
  // 2. lantai palang putar
  b.floor(0, 50, 18, 30, '#ff9ccf');
  [[42, 1.4], [55, -1.7]].forEach(([z, sp]) => {
    b.cyl([0, 0.8, z], 0.55, 1.6, '#3a3a4a');
    b.box([0, 0.45, z], [18, 0.55, 0.55], '#fff', { material: stripeTex('#ffd23f', '#222'), motion: spinY(0, 0.45, z, (t) => t * sp), bounce: 8, stun: 0.6 });
  });
  // 3. jembatan bandul
  b.floor(0, 80, 5, 30, '#a66bff');
  b.box([0, 10.4, 79], [20, 0.6, 0.6], '#555', { deco: true });
  for (const s of [-1, 1]) b.box([s * 10, 4.5, 79], [0.8, 12, 0.8], '#555', { deco: true });
  [71, 79, 87].forEach((z, i) => {
    const L = 8.5, P = new THREE.Vector3(0, 10, z);
    const rope = b.box([0, 0, 0], [0.12, L, 0.12], '#333', { deco: true, noMerge: true });
    const ang = (t) => 1.05 * Math.sin(t * 1.7 + i * 1.4);
    b.ball([0, 1.5, z], 1.3, '#ff4d4d', {
      bounce: 13, stun: 0.9,
      motion: (t, p) => { const a = ang(t); p.set(Math.sin(a) * L, 10 - Math.cos(a) * L, z); },
    });
    b.update((t) => { const a = ang(t); rope.position.set(Math.sin(a) * L / 2, P.y - Math.cos(a) * L / 2, z); rope.rotation.set(0, 0, a); });
  });
  // 4. lantai pendorong
  b.floor(0, 110, 18, 30, '#6fe36b');
  [100, 106, 112, 118].forEach((z, i) => {
    const side = i % 2 ? 1 : -1;
    b.box([side * 12.5, 1, z], [3, 2.4, 3.4], '#2f7d32', { deco: true });
    b.box([side * 12, 0.8, z], [6, 1.6, 2.4], '#fff', {
      material: stripeTex('#ff4d4d', '#ffffff', 4), bounce: 9, stun: 0.7,
      motion: (t, p, q) => { const e = clamp(Math.sin(t * 1.5 + i * 1.9) * 1.8, 0, 1); p.set(side * (12 - 7 * e), 0.8, z); q.identity(); },
    });
  });
  // 5. tanjakan bola gelinding
  const z0 = 125, z1 = 157, y1 = 8.6;
  b.ramp(0, z0, 0, z1, y1, 14, '#ffd23f');
  b.box([0, -0.6, 124.5], [14, 0.3, 1.2], '#5a2d82', { deco: true });
  const L = Math.hypot(z1 - z0, y1), dirY = -y1 / L, dirZ = -(z1 - z0) / L;
  const nY = (z1 - z0) / L, nZ = -y1 / L;
  const NB = 7, PER = 7;
  for (let i = 0; i < NB; i++) {
    b.ball([0, -50, 0], 1.1, ['#3ec1ff', '#ff5fa2', '#a66bff'][i % 3], {
      bounce: 10, stun: 0.8,
      motion: (t, p) => {
        const tt = t + i * PER / NB;
        const cyc = Math.floor(tt / PER);
        const s = mod(tt, PER) / PER * (L + 4);
        const x = (hash(i, cyc) - 0.5) * 10;
        if (s > L) { p.set(x, 1.1 - (s - L) * 3, z0); return; }
        p.set(x, y1 + dirY * s + nY * 1.15, z1 + dirZ * s + nZ * 1.15);
      },
    });
  }
  // finish
  b.floor(0, 166, 18, 19, '#ffffff', y1);
  b.finishArch(163, y1, 16);
  decorSky(b, -10, 180);
  const cps = [{ z: 0, y: 0, w: 10 }, { z: 36, y: 0, w: 10 }, { z: 66, y: 0, w: 2.5 }, { z: 96, y: 0, w: 10 }, { z: 158, y: y1, w: 10 }];
  return { spawn: (i) => raceSpawn(i), respawn: checkpointRespawn(cps), camYaw: Math.PI, killY: -12, finishZ: 163, finishY: y1 - 1 };
};

// ---------- Balapan B: Jembatan Goyang
LEVELS.race_b = (b) => {
  startArea(b);
  // 1. piringan berputar
  [[17, 0.6], [28, -0.8], [39, 0.7]].forEach(([z, sp], i) => {
    b.cyl([0, -0.5, z], 5, 1, i % 2 ? '#ffd23f' : '#ff9ccf', { motion: spinY(0, -0.5, z, (t) => t * sp) });
    for (const k of [0, 1]) {
      b.cyl([0, 0.75, z], 0.5, 1.5, '#ff4d4d', {
        bounce: 7, stun: 0.5,
        motion: (t, p, q) => { const a = t * sp + k * Math.PI + i; p.set(Math.sin(a) * 3, 0.75, z + Math.cos(a) * 3); q.identity(); },
      });
    }
  });
  b.cyl([0, 0.6, 28], 0.35, 1.2, '#333');
  b.box([0, 0.45, 28], [9, 0.45, 0.45], '#fff', { material: stripeTex('#ffd23f', '#222'), motion: spinY(0, 0.45, 28, (t) => -t * 1.9), bounce: 7, stun: 0.5 });
  b.floor(0, 50, 16, 10, '#7ed6ff');
  // 2. jungkat-jungkit
  [[60.5, -2], [70.5, 2], [80.5, -2]].forEach(([z, x], i) => {
    b.box([x, -0.3, z], [6, 0.6, 9], ['#a66bff', '#3ec1ff', '#a66bff'][i], {
      motion: (t, p, q) => { p.set(x, -0.3, z); q.setFromEuler(E.set(0, 0, 0.3 * Math.sin(t * 1.25 + i * 2))); },
    });
    b.cyl([x, -1.8, z], 0.4, 2.4, '#444', { deco: true });
  });
  b.floor(0, 89, 14, 6, '#ff9ccf');
  // 3. palu putar
  b.floor(0, 107, 6, 30, '#ffd23f');
  [[97, 4.2, 1.6], [105, -4.2, -1.7], [113, 4.2, 1.8]].forEach(([z, x, sp], i) => {
    b.cyl([x, 1, z], 0.45, 4, '#3a3a4a');
    b.box([x, 0.9, z], [6.8, 0.6, 0.6], '#fff', {
      material: stripeTex('#ff4d4d', '#ffffff', 4), bounce: 9, stun: 0.7,
      motion: (t, p, q) => { const a = t * sp + i; p.set(x + Math.cos(a) * 3.4, 0.9, z - Math.sin(a) * 3.4); q.setFromEuler(E.set(0, a, 0)); },
    });
  });
  // 4. pilar naik-turun
  b.floor(0, 121, 8, 2, '#ffd23f');
  for (let row = 0; row < 5; row++) for (let col = 0; col < 3; col++) {
    const x = (col - 1) * 3.2, z = 125 + row * 3.5, ph = hash(row, col) * 6.28;
    b.cyl([x, -3, z], 1.3, 6, ['#6fe36b', '#3ec1ff', '#ff9ccf'][(row + col) % 3], {
      motion: (t, p, q) => { p.set(x, -3.5 + 1.6 * Math.sin(t * 1.3 + ph), z); q.identity(); },
    });
  }
  // 5. dinding geser
  b.floor(0, 156, 16, 30, '#7ed6ff');
  [147, 154, 161].forEach((z, i) => {
    const g = (t) => 4.5 * Math.sin(t * 0.9 + i * 1.7);
    for (const s of [-1, 1]) {
      b.box([0, 1.25, z], [16, 2.5, 1], s < 0 ? '#ff5fa2' : '#a66bff', {
        motion: (t, p, q) => { p.set(g(t) + s * (1.9 + 8), 1.25, z); q.identity(); },
      });
    }
  });
  b.floor(0, 175, 16, 8, '#ffffff');
  b.finishArch(166, 0, 14);
  decorSky(b, -10, 180);
  const cps = [{ z: 0, y: 0, w: 10 }, { z: 45, y: 0, w: 10 }, { z: 86, y: 0, w: 8 }, { z: 119, y: 0, w: 4 }, { z: 141, y: 0, w: 10 }];
  return { spawn: (i) => raceSpawn(i), respawn: checkpointRespawn(cps), camYaw: Math.PI, killY: -12, finishZ: 166, finishY: -1 };
};

// ---------- Bertahan: Sapu Maut
LEVELS.survival = (b) => {
  b.cyl([0, -0.5, 0], 13, 1, '#7ed6ff');
  b.cyl([0, -0.45, 0], 9, 1, '#a7e3ff', { deco: true });
  b.cyl([0, -0.4, 0], 4, 1, '#c9efff', { deco: true });
  b.cyl([0, -1.4, 0], 13.4, 0.8, '#ff5fa2', { deco: true });
  b.cyl([0, 1.5, 0], 1.1, 3, '#3a3a4a');
  const a1 = (t) => (t < 0 ? 0 : 0.8 * t + 0.011 * t * t);
  const a2 = (t) => (t < 0 ? 0 : -(0.55 * t + 0.007 * t * t));
  b.box([0, 0.45, 0], [26, 0.55, 0.55], '#fff', { material: stripeTex('#ffd23f', '#222', 10), motion: spinY(0, 0.45, 0, a1), bounce: 8, stun: 0.6 });
  b.box([0, 1.45, 0], [26, 0.5, 0.5], '#fff', { material: stripeTex('#ff4d4d', '#ffffff', 10), motion: spinY(0, 1.45, 0, a2), bounce: 8, stun: 0.6 });
  decorSky(b, -40, 40);
  return {
    spawn: (i, n) => {
      const k = i % 2, j = Math.floor(i / 2), m = Math.ceil(Math.max(n, 1) / 2);
      const a = (k ? Math.PI : 0) + 0.45 + (j + 0.5) / m * (Math.PI - 0.9);
      return { x: Math.cos(a) * 8.5, y: 0.2, z: Math.sin(a) * 8.5, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) };
    },
    camYaw: 0, killY: -6,
  };
};

// ---------- Final: Lantai Runtuh
export function hexCells(rings) {
  const cells = [];
  for (let q = -rings; q <= rings; q++) for (let r = Math.max(-rings, -q - rings); r <= Math.min(rings, -q + rings); r++) cells.push([q, r]);
  return cells;
}
LEVELS.final = (b, ctx) => {
  const size = 1.3;
  const cells = hexCells(FINAL_RINGS);
  const total = cells.length * FINAL_LAYERS;
  const layerY = [0, -7, -14];
  const colors = [['#ff5fa2', '#ff8cc0'], ['#ffd23f', '#ffe27a'], ['#3ec1ff', '#7fd8ff']];
  const inst = new THREE.InstancedMesh(UNIT.hex, new THREE.MeshLambertMaterial(), total);
  b.group.add(inst);
  const tiles = [];
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 6, 0));
  const col = new THREE.Color();
  for (let L = 0; L < FINAL_LAYERS; L++) {
    cells.forEach(([q, r], k) => {
      const i = L * cells.length + k;
      const x = size * Math.sqrt(3) * (q + r / 2), z = size * 1.5 * r;
      const y = layerY[L] - 0.3;
      const base = new THREE.Color(colors[L][(q - r + 30) % 2]);
      const tile = { i, x, y, z, base, fallAt: 0, gone: false };
      tile.collider = b.world.add(new Collider({ type: 'cyl', radius: size * 0.93, hh: 0.3, pos: [x, y, z], onStand: () => ctx.onTileTouch(i) }));
      tiles.push(tile);
      m4.compose(new THREE.Vector3(x, y, z), q0, new THREE.Vector3(size * 0.97, 0.6, size * 0.97));
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, base);
    });
  }
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // dasar dekorasi
  b.cyl([0, -26, 0], 30, 1, '#ff5fa2', { deco: true });
  decorSky(b, -40, 40);
  const tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3();
  const level = {
    camYaw: 0, killY: -21, tiles,
    spawn: (i, n) => {
      const a = (i / Math.max(n, 1)) * Math.PI * 2;
      const rr = n > 1 ? 5.5 : 0;
      return { x: Math.cos(a) * rr, y: 0.3, z: Math.sin(a) * rr, yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) };
    },
    setTile(i, at) {
      const t = tiles[i];
      if (!t) return;
      if (!t.fallAt || at < t.fallAt) t.fallAt = at;
    },
    update(now) {
      let dirty = false;
      for (const t of tiles) {
        if (!t.fallAt || t.gone) continue;
        const left = t.fallAt - now;
        if (left > 0) {
          const k = 1 - left / TILE_DELAY;
          col.copy(t.base).lerp(new THREE.Color('#ffffff'), Math.max(0, k) * 0.8);
          inst.setColorAt(t.i, col);
          const j = Math.max(0, k) * 0.06;
          m4.compose(tmpV.set(t.x + (Math.random() - 0.5) * j, t.y + (Math.random() - 0.5) * j, t.z), q0, tmpS.set(size * 0.97, 0.6, size * 0.97));
          inst.setMatrixAt(t.i, m4);
        } else {
          t.collider.enabled = false;
          const f = -left / 1000;
          if (f > 1.5) { t.gone = true; m4.makeScale(0, 0, 0); }
          else m4.compose(tmpV.set(t.x, t.y - 12 * f * f, t.z), q0, tmpS.set(size * 0.97 * (1 - f / 1.6), 0.6, size * 0.97 * (1 - f / 1.6)));
          inst.setMatrixAt(t.i, m4);
        }
        dirty = true;
      }
      if (dirty) { inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true; }
    },
  };
  return level;
};

// ------------------------------------------------------------------ loader
export function buildLevel(key, scene, world, ctx) {
  const b = new Builder(scene, world);
  const def = LEVELS[key](b, ctx);
  b.finalize();
  def.key = key;
  def.group = b.group;
  const ups = b.updaters;
  const inner = def.update;
  def.update = (now, t) => { for (const u of ups) u(t); if (inner) inner(now, t); };
  def.dispose = () => {
    scene.remove(b.group);
    b.group.traverse((o) => { if (o.isMesh && o.geometry && !Object.values(UNIT).includes(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
  };
  return def;
}
