// Karakter "jelly" yang bisa dikustomisasi, termasuk set cosplay admin.
// Bagian statis digabung jadi satu mesh (vertex color) supaya draw call sedikit & ringan.
import * as THREE from 'three';
import { COLORS, SKIN, EMOTES } from '../shared/data.js';

const G = {
  sphere: new THREE.SphereGeometry(1, 12, 9),
  hemi: new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  cone: new THREE.ConeGeometry(1, 1, 8),
  ring: new THREE.TorusGeometry(1, 0.12, 6, 20),
  arc: new THREE.TorusGeometry(1, 0.22, 4, 10, Math.PI),
};
const BODY_GEO = new THREE.CapsuleGeometry(0.45, 0.6, 6, 16);
const LIMB_GEO = new THREE.SphereGeometry(1, 10, 8);
const VC_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
const nonIdx = new WeakMap();
const UPV = new THREE.Vector3(0, 1, 0);

// ---- penggabung geometri sederhana
class Parts {
  constructor() { this.list = []; }
  add(geo, color, pos, scale, rot) {
    const q = rot instanceof THREE.Quaternion ? rot : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0])));
    const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...s));
    this.list.push({ geo, color: new THREE.Color(color), m });
    return this;
  }
  build() { return mergeColored(this.list); }
}

export function mergeColored(list) {
  let total = 0;
  const geos = list.map((p) => {
    let g = nonIdx.get(p.geo);
    if (!g) { g = p.geo.index ? p.geo.toNonIndexed() : p.geo; nonIdx.set(p.geo, g); }
    total += g.attributes.position.count;
    return g;
  });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let o = 0;
  list.forEach((p, i) => {
    const g = geos[i];
    const P = g.attributes.position, N = g.attributes.normal;
    nm.getNormalMatrix(p.m);
    for (let k = 0; k < P.count; k++, o++) {
      v.fromBufferAttribute(P, k).applyMatrix4(p.m);
      pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
      v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize();
      nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z;
      col[o * 3] = p.color.r; col[o * 3 + 1] = p.color.g; col[o * 3 + 2] = p.color.b;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// ---- pemetaan tinggi badan (relatif pusat) ke koordinat tekstur kapsul
const TOTAL = Math.PI * 0.45 + 0.6;
function vOfY(y) {
  if (y >= 0.3) return (Math.PI / 4 * 0.9 + 0.6 + 0.45 * Math.asin(Math.min(1, (y - 0.3) / 0.45))) / TOTAL;
  if (y <= -0.3) return (0.45 * (Math.PI / 2 - Math.asin(Math.min(1, (-0.3 - y) / 0.45)))) / TOTAL;
  return (Math.PI / 4 * 0.9 + (y + 0.3)) / TOTAL;
}
const TS = 128;
const cy = (y) => (1 - vOfY(y)) * TS; // y badan -> piksel kanvas
// u: 0.25 = depan (+z), 0.75 = belakang
const cu = (u) => u * TS;

const texCache = new Map();
function makeTex(key, draw) {
  let t = texCache.get(key);
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = TS;
  const g = c.getContext('2d');
  draw(g);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

function band(g, col, y1, y2) { g.fillStyle = col; g.fillRect(0, cy(y1), TS, cy(y2) - cy(y1)); }
function frontRect(g, col, u1, u2, y1, y2) { g.fillStyle = col; g.fillRect(cu(u1), cy(y1), cu(u2) - cu(u1), cy(y2) - cy(y1)); }

function patternTex(look) {
  const c1 = COLORS[look.color], c2 = COLORS[look.color2];
  return makeTex(`p:${look.color}:${look.color2}:${look.pattern}`, (g) => {
    g.fillStyle = c1; g.fillRect(0, 0, TS, TS);
    g.fillStyle = c2;
    switch (look.pattern) {
      case 'stripes': for (let y = cy(0.2); y < TS; y += 18) g.fillRect(0, y, TS, 8); break;
      case 'dots':
        for (let y = cy(0.15) + 6, r = 0; y < TS; y += 16, r++) for (let x = (r % 2) * 8; x < TS + 8; x += 16) { g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); }
        break;
      case 'half': g.fillRect(0, cy(-0.05), TS, TS); break;
      case 'zigzag':
        g.beginPath();
        g.moveTo(0, cy(-0.1));
        for (let x = 0; x <= TS; x += 16) { g.lineTo(x + 8, cy(0.05)); g.lineTo(x + 16, cy(-0.1)); }
        g.lineTo(TS, cy(-0.25));
        for (let x = TS; x >= 0; x -= 16) { g.lineTo(x - 8, cy(-0.1)); g.lineTo(x - 16, cy(-0.25)); }
        g.fill();
        break;
      case 'stars':
        for (let i = 0; i < 14; i++) {
          const x = (i * 37) % TS, y = cy(0.15) + ((i * 53) % (TS - cy(0.15)));
          star(g, x, y, 6);
        }
        break;
      case 'belly': g.beginPath(); g.ellipse(cu(0.25), cy(-0.2), 20, 26, 0, 0, 7); g.fill(); break;
      case 'check':
        for (let y = 0; y < TS; y += 16) for (let x = 0; x < TS; x += 16) if (((x + y) / 16) % 2) g.fillRect(x, y, 16, 16);
        break;
    }
  });
}
function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.fill();
}

// ---- definisi set cosplay (gaya karakter anime yang terkenal, versi "jelly")
const NECK = 0.2; // garis leher: di atas ini kulit
const COSTUME = {
  shinobi: {
    arm: '#ff7a1a', foot: '#1d2a5c',
    tex: (g) => { band(g, '#ff7a1a', -0.75, NECK); band(g, '#1b1b26', NECK - 0.12, NECK); frontRect(g, '#1b1b26', 0.2, 0.3, -0.1, NECK); band(g, '#1b1b26', -0.42, -0.36); },
    parts(p) {
      hairCap(p, '#ffd400', -0.55);
      for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; spike(p, '#ffd400', dirFrom(a, 0.75 - (Math.cos(a) > 0.3 ? 0.15 : 0)), 0.34, 0.11); }
      p.add(G.cyl, '#26408f', [0, 0.5, 0], [0.465, 0.1, 0.465]);
      p.add(G.box, '#c9cfd8', [0, 0.5, 0.455], [0.24, 0.1, 0.03]);
      p.add(G.box, '#26408f', [0.06, 0.38, -0.5], [0.06, 0.3, 0.02], [0.2, 0, 0.15]);
      p.add(G.box, '#26408f', [-0.06, 0.38, -0.5], [0.06, 0.3, 0.02], [0.2, 0, -0.15]);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.add(G.box, '#5a3b2b', [s * 0.27, 0.24 - i * 0.035, 0.37], [0.11, 0.012, 0.01], [0, s * -0.55, s * (i - 1) * -0.15]);
    },
  },
  aura: {
    arm: '#ff8a1c', foot: '#2a3fae', pupil: '#16b4a8', brows: true, aura: '#ffe14d',
    tex: (g) => { band(g, '#ff8a1c', -0.75, NECK); band(g, '#2a3fae', NECK - 0.13, NECK); frontRect(g, '#2a3fae', 0.18, 0.32, -0.05, NECK); band(g, '#2a3fae', -0.32, -0.24); },
    parts(p) {
      hairCap(p, '#ffe14d', -0.6);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; spike(p, '#ffe14d', dirFrom(a, 0.55), 0.5, 0.14); }
      spike(p, '#ffe14d', new THREE.Vector3(0, 1, -0.15).normalize(), 0.6, 0.16);
      spike(p, '#ffe14d', new THREE.Vector3(0.15, 0.75, 0.55).normalize(), 0.25, 0.05);
      for (const s of [-1, 1]) p.add(G.cyl, '#2a3fae', [s * 0.47, -0.1, 0], [0.11, 0.07, 0.11]);
    },
  },
  haori: {
    arm: '#2f8f5b', foot: '#222',
    tex: (g) => {
      band(g, '#22222c', -0.75, NECK);
      const y0 = cy(NECK), y1 = cy(-0.5);
      for (let y = y0; y < y1; y += 10) for (let x = 0; x < TS; x += 10) { g.fillStyle = ((x + y - y0) / 10) % 2 ? '#1b1b1b' : '#2f8f5b'; g.fillRect(x, y, 10, Math.min(10, y1 - y)); }
      frontRect(g, '#22222c', 0.21, 0.29, -0.5, NECK);
      band(g, '#e9e9e9', -0.52, -0.47);
    },
    parts(p) {
      hairCap(p, '#5a1313', -0.5);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; spike(p, '#7a1c1c', dirFrom(a, 0.95), 0.25, 0.12); }
      for (const s of [-1, 1]) { p.add(G.box, '#ffffff', [s * 0.46, 0.17, 0.04], [0.02, 0.12, 0.09]); p.add(G.sphere, '#d62828', [s * 0.472, 0.17, 0.04], [0.01, 0.035, 0.035]); }
      p.add(G.box, '#8b1e1e', [-0.17, 0.52, 0.42], [0.1, 0.035, 0.02], [0, 0, 0.4]);
      // pedang di pinggang
      p.add(G.box, '#1a1a1a', [-0.5, -0.25, 0.25], [0.05, 0.05, 0.4], [0.3, 0.5, 0]);
      p.add(G.box, '#c0c6cf', [-0.42, -0.38, -0.25], [0.035, 0.04, 0.9], [0.3, 0.5, 0]);
      p.add(G.cyl, '#d4a017', [-0.48, -0.29, 0.12], [0.07, 0.02, 0.07], [Math.PI / 2 + 0.3, 0.5, 0]);
    },
  },
  pirate: {
    arm: SKIN, foot: '#8a5a3c',
    tex: (g) => {
      band(g, '#d7263d', -0.75, NECK);
      frontRect(g, SKIN, 0.19, 0.31, -0.2, NECK);
      band(g, '#2453a8', -0.75, -0.3);
      band(g, '#f2c14e', -0.3, -0.22);
    },
    parts(p) {
      hairCap(p, '#1a1a1a', -0.45);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.3; spike(p, '#1a1a1a', dirFrom(a, 1.25), 0.16, 0.09); }
      p.add(G.cyl, '#f2d16b', [0, 0.6, 0], [0.68, 0.035, 0.68], [-0.08, 0, 0]);
      p.add(G.cyl, '#f2d16b', [0, 0.74, -0.01], [0.36, 0.26, 0.36], [-0.08, 0, 0]);
      p.add(G.cyl, '#d7263d', [0, 0.66, -0.005], [0.365, 0.07, 0.365], [-0.08, 0, 0]);
      p.add(G.box, '#8b1e1e', [-0.15, 0.22, 0.425], [0.08, 0.012, 0.01], [0, 0, 0.6]);
    },
  },
  blindfold: {
    arm: '#1c2340', foot: '#111',
    tex: (g) => { band(g, '#1c2340', -0.75, NECK); frontRect(g, '#2b3563', 0.24, 0.26, -0.7, NECK - 0.02); },
    parts(p) {
      hairCap(p, '#f2f6ff', -0.35);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; spike(p, '#f2f6ff', dirFrom(a, 0.45 + (i % 2) * 0.25), 0.42, 0.12); }
      spike(p, '#f2f6ff', new THREE.Vector3(0, 1, 0.1).normalize(), 0.45, 0.14);
      p.add(G.cyl, '#0d0d12', [0, 0.34, 0], [0.462, 0.14, 0.462]);
      p.add(G.cyl, '#1c2340', [0, NECK + 0.04, 0], [0.47, 0.13, 0.47]);
    },
    noEyes: true,
  },
  sailor: {
    arm: SKIN, foot: '#d7263d', pupil: '#2f6bff', eyes: 'cute',
    tex: (g) => {
      band(g, '#ffffff', -0.15, NECK);
      band(g, '#1f4fd1', NECK - 0.1, NECK);
      g.fillStyle = '#1f4fd1';
      g.beginPath(); g.moveTo(cu(0.15), cy(NECK)); g.lineTo(cu(0.25), cy(-0.05)); g.lineTo(cu(0.35), cy(NECK)); g.fill();
      band(g, '#1f4fd1', -0.75, -0.15);
      band(g, '#e8e8e8', -0.2, -0.15);
    },
    parts(p) {
      hairCap(p, '#ffd84a', -0.5);
      p.add(G.sphere, '#ffd84a', [0, 0.62, 0.18], [0.32, 0.12, 0.25], [0.5, 0, 0]);
      for (const s of [-1, 1]) {
        p.add(G.sphere, '#ffd84a', [s * 0.3, 0.68, -0.05], 0.15);
        p.add(G.sphere, '#ffd84a', [s * 0.55, 0.05, -0.18], [0.1, 0.55, 0.1], [0, 0, s * -0.18]);
        p.add(G.sphere, '#e63946', [s * 0.36, 0.6, 0.05], 0.045);
      }
      p.add(G.ring, '#f4c430', [0, 0.52, 0.01], [0.46, 0.46, 0.15], [Math.PI / 2, 0, 0]);
      p.add(G.sphere, '#e63946', [0, 0.53, 0.455], 0.045);
      p.add(G.cone, '#e63946', [-0.09, 0.08, 0.45], [0.06, 0.13, 0.04], [0, 0, Math.PI / 2]);
      p.add(G.cone, '#e63946', [0.09, 0.08, 0.45], [0.06, 0.13, 0.04], [0, 0, -Math.PI / 2]);
      p.add(G.sphere, '#e63946', [0, 0.08, 0.46], 0.045);
    },
  },
  reaper: {
    arm: '#16161c', foot: '#eee',
    tex: (g) => {
      band(g, '#16161c', -0.75, NECK);
      g.fillStyle = '#f0f0f0';
      g.beginPath(); g.moveTo(cu(0.19), cy(NECK)); g.lineTo(cu(0.25), cy(-0.1)); g.lineTo(cu(0.31), cy(NECK)); g.fill();
      band(g, '#f0f0f0', -0.3, -0.25);
    },
    parts(p) {
      hairCap(p, '#ff8a1c', -0.45);
      for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; spike(p, '#ff8a1c', dirFrom(a, 0.7), 0.3, 0.12); }
      p.add(G.box, '#1b1b1b', [0.05, 0.05, -0.52], [0.26, 1.5, 0.04], [0, 0, -0.5]);
      p.add(G.box, '#d9dde3', [0.12, 0.1, -0.53], [0.08, 1.45, 0.045], [0, 0, -0.5]);
      p.add(G.cyl, '#e9e9e9', [-0.3, 0.72, -0.5], [0.04, 0.4, 0.04], [0, 0, -0.5]);
      p.add(G.box, '#d1d1d1', [-0.22, 0.58, -0.5], [0.2, 0.05, 0.06], [0, 0, -0.5]);
    },
  },
};

const HEAD_C = new THREE.Vector3(0, 0.3, 0);
function dirFrom(a, tilt) { // a: sudut di sekeliling kepala, tilt: 0=tegak ke atas
  return new THREE.Vector3(Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt) - 0.25).normalize();
}
function spike(p, color, dir, len, rad) {
  const pos = HEAD_C.clone().addScaledVector(dir, 0.4 + len * 0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(UPV, dir);
  p.add(G.cone, color, pos.toArray(), [rad, len, rad], q);
}
function hairCap(p, color, tilt) { p.add(G.hemi, color, [0, 0.31, -0.01], [0.475, 0.47, 0.475], [tilt, 0, 0]); }

// ---- topi & aksesoris biasa
function addHat(p, id, c2) {
  switch (id) {
    case 'cap': p.add(G.hemi, c2, [0, 0.32, 0], 0.475, [-0.55, 0, 0]); p.add(G.box, c2, [0, 0.5, 0.42], [0.5, 0.035, 0.38], [0.12, 0, 0]); break;
    case 'beanie': p.add(G.hemi, c2, [0, 0.32, -0.01], [0.48, 0.5, 0.48], [-0.45, 0, 0]); p.add(G.sphere, '#ffffff', [0, 0.86, -0.12], 0.11); break;
    case 'cat': for (const s of [-1, 1]) { p.add(G.cone, c2, [s * 0.25, 0.75, 0], [0.13, 0.3, 0.1], [0, 0, s * -0.35]); p.add(G.cone, '#ffb3c7', [s * 0.245, 0.74, 0.04], [0.07, 0.2, 0.05], [0, 0, s * -0.35]); } break;
    case 'bunny': for (const s of [-1, 1]) { p.add(G.sphere, c2, [s * 0.15, 0.98, -0.02], [0.09, 0.33, 0.06], [0, 0, s * -0.15]); p.add(G.sphere, '#ffb3c7', [s * 0.15, 0.98, 0.015], [0.05, 0.25, 0.04], [0, 0, s * -0.15]); } break;
    case 'propeller': p.add(G.hemi, c2, [0, 0.32, 0], 0.475, [-0.55, 0, 0]); p.add(G.cyl, '#555', [0, 0.84, -0.05], [0.025, 0.12, 0.025]); break;
    case 'cowboy': p.add(G.cyl, '#8a5a3c', [0, 0.63, 0], [0.72, 0.035, 0.72]); p.add(G.cyl, '#8a5a3c', [0, 0.8, 0], [0.32, 0.32, 0.32]); p.add(G.cyl, c2, [0, 0.7, 0], [0.325, 0.07, 0.325]); break;
    case 'tophat': p.add(G.cyl, '#1b1b22', [0, 0.66, 0], [0.5, 0.035, 0.5]); p.add(G.cyl, '#1b1b22', [0, 0.92, 0], [0.3, 0.5, 0.3]); p.add(G.cyl, c2, [0, 0.74, 0], [0.305, 0.08, 0.305]); break;
    case 'chef': p.add(G.cyl, '#ffffff', [0, 0.72, 0], [0.33, 0.3, 0.33]); p.add(G.sphere, '#ffffff', [0, 0.92, 0], [0.42, 0.22, 0.42]); break;
    case 'halo': p.add(G.ring, '#ffd23f', [0, 1.0, 0], [0.3, 0.3, 0.6], [Math.PI / 2, 0, 0]); break;
    case 'horns': for (const s of [-1, 1]) p.add(G.cone, '#d62828', [s * 0.22, 0.76, 0.05], [0.08, 0.28, 0.08], [0, 0, s * -0.5]); break;
    case 'flower': {
      const cx = 0.27, cyy = 0.66, cz = 0.12;
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; p.add(G.sphere, c2, [cx + Math.cos(a) * 0.09, cyy + Math.sin(a) * 0.09, cz], [0.07, 0.07, 0.03]); }
      p.add(G.sphere, '#ffd23f', [cx, cyy, cz + 0.02], 0.055);
      break;
    }
  }
}
function addExtra(p, id, c2) {
  switch (id) {
    case 'glasses': for (const s of [-1, 1]) p.add(G.ring, '#222', [s * 0.15, 0.33, 0.47], [0.13, 0.15, 0.2]); p.add(G.box, '#222', [0, 0.35, 0.47], [0.08, 0.02, 0.02]); break;
    case 'shades': for (const s of [-1, 1]) p.add(G.box, '#111', [s * 0.15, 0.34, 0.47], [0.22, 0.13, 0.03]); p.add(G.box, '#111', [0, 0.37, 0.47], [0.12, 0.03, 0.03]); break;
    case 'mustache': for (const s of [-1, 1]) p.add(G.sphere, '#4a2c1a', [s * 0.07, 0.2, 0.44], [0.08, 0.035, 0.03], [0, 0, s * 0.3]); break;
    case 'blush': for (const s of [-1, 1]) p.add(G.sphere, '#ff7fa8', [s * 0.26, 0.22, 0.38], [0.06, 0.035, 0.02], [0, s * 0.6, 0]); break;
    case 'scarf': p.add(G.ring, c2, [0, 0.12, 0], [0.45, 0.45, 0.9], [Math.PI / 2, 0, 0]); p.add(G.box, c2, [0.18, -0.08, 0.42], [0.12, 0.3, 0.05], [0.1, 0, 0.15]); break;
    case 'cape': p.add(G.box, c2, [0, -0.15, -0.5], [0.75, 1.0, 0.03], [0.12, 0, 0]); break;
    case 'bowtie': p.add(G.cone, c2, [-0.08, 0.12, 0.45], [0.06, 0.14, 0.04], [0, 0, Math.PI / 2]); p.add(G.cone, c2, [0.08, 0.12, 0.45], [0.06, 0.14, 0.04], [0, 0, -Math.PI / 2]); p.add(G.sphere, c2, [0, 0.12, 0.46], 0.04); break;
  }
}

function addEyes(p, style, bodyCol, pupilCol = '#151520', brows = false) {
  const W = '#ffffff';
  const eye = (x, big) => {
    p.add(G.sphere, W, [x, 0.33, 0.41], big ? [0.135, 0.165, 0.06] : [0.12, 0.15, 0.06]);
    p.add(G.sphere, pupilCol, [x, 0.32, 0.455], big ? [0.085, 0.105, 0.03] : [0.06, 0.08, 0.03]);
    if (big) p.add(G.sphere, W, [x + 0.03, 0.36, 0.48], 0.025);
  };
  const arc = (x) => p.add(G.arc, '#151520', [x, 0.31, 0.44], [0.075, 0.075, 0.1]);
  switch (style) {
    case 'cute': eye(-0.15, true); eye(0.15, true); break;
    case 'happy': arc(-0.15); arc(0.15); break;
    case 'sleepy':
      eye(-0.15); eye(0.15);
      for (const s of [-1, 1]) p.add(G.sphere, bodyCol, [s * 0.15, 0.37, 0.425], [0.13, 0.09, 0.06]);
      break;
    case 'angry': eye(-0.15); eye(0.15); brows = true; break;
    case 'wink': eye(-0.15); arc(0.15); break;
    default: eye(-0.15); eye(0.15);
  }
  if (brows) for (const s of [-1, 1]) p.add(G.box, '#151520', [s * 0.15, 0.47, 0.43], [0.15, 0.035, 0.03], [0, 0, s * 0.35]);
  // mulut kecil
  p.add(G.arc, '#151520', [0, 0.19, 0.44], [0.06, 0.05, 0.08], [0, 0, Math.PI]);
}

// ---- name tag
function nameSprite(name, admin) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 30px system-ui, sans-serif';
  const label = admin ? `★ ${name}` : name;
  const w = Math.min(250, g.measureText(label).width + 24);
  g.fillStyle = admin ? 'rgba(80,40,0,0.75)' : 'rgba(0,0,0,0.5)';
  roundRect(g, 128 - w / 2, 10, w, 44, 20); g.fill();
  g.fillStyle = admin ? '#ffd23f' : '#ffffff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, 128, 33, 240);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(2, 0.5, 1);
  s.position.y = 2.05;
  s.renderOrder = 10;
  return s;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

function emoteSprite(e) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.beginPath(); g.arc(48, 44, 40, 0, 7); g.fill();
  g.beginPath(); g.moveTo(38, 80); g.lineTo(48, 95); g.lineTo(58, 80); g.fill();
  g.font = '50px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(EMOTES[e] || '❓', 48, 47);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true }));
  s.scale.set(0.9, 0.9, 1);
  s.renderOrder = 11;
  return s;
}

export class Character {
  constructor(look, name = '', admin = false, showName = true) {
    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.pivot.position.y = 0.75;
    this.root.add(this.pivot);
    this.phase = 0;
    this.t = Math.random() * 10;
    this.lean = 0; this.diveAmt = 0; this.stunAmt = 0; this.airAmt = 0;
    this.showName = showName;
    this.setLook(look);
    if (showName) this.setName(name, admin);
  }

  setLook(look) {
    this.look = look;
    this.disposeParts();
    const costume = look.costume && look.costume !== 'none' ? COSTUME[look.costume] : null;
    const c1 = COLORS[look.color] || COLORS[0], c2 = COLORS[look.color2] || COLORS[1];
    const tex = costume
      ? makeTex(`c:${look.costume}`, (g) => { g.fillStyle = SKIN; g.fillRect(0, 0, TS, TS); costume.tex(g); })
      : patternTex(look);
    this.bodyMat = new THREE.MeshLambertMaterial({ map: tex });
    this.body = new THREE.Mesh(BODY_GEO, this.bodyMat);
    this.pivot.add(this.body);

    const p = new Parts();
    if (costume) {
      if (!costume.noEyes) addEyes(p, costume.eyes || 'normal', SKIN, costume.pupil, costume.brows);
      else p.add(G.arc, '#151520', [0, 0.19, 0.44], [0.06, 0.05, 0.08], [0, 0, Math.PI]);
      costume.parts(p);
    } else {
      addEyes(p, look.eyes, c1);
      addHat(p, look.hat, c2);
      addExtra(p, look.extra, c2);
    }
    this.deco = new THREE.Mesh(p.build(), VC_MAT);
    this.pivot.add(this.deco);

    const armCol = costume ? costume.arm : c1;
    const footCol = costume ? costume.foot : new THREE.Color(c1).multiplyScalar(0.7);
    this.limbMat = new THREE.MeshLambertMaterial({ color: armCol });
    this.footMat = new THREE.MeshLambertMaterial({ color: footCol });
    this.arms = [-1, 1].map((s) => {
      const m = new THREE.Mesh(LIMB_GEO, this.limbMat);
      m.scale.setScalar(0.14);
      m.position.set(s * 0.5, -0.05, 0.02);
      this.pivot.add(m);
      return m;
    });
    this.feet = [-1, 1].map((s) => {
      const m = new THREE.Mesh(LIMB_GEO, this.footMat);
      m.scale.set(0.15, 0.1, 0.2);
      m.position.set(s * 0.18, 0.08, 0.03);
      this.root.add(m);
      return m;
    });
    // bagian dinamis
    this.prop = null; this.aura = null;
    if (!costume && look.hat === 'propeller') {
      const pm = new THREE.Mesh(G.box, new THREE.MeshLambertMaterial({ color: c1 }));
      pm.scale.set(0.75, 0.025, 0.1);
      pm.position.set(0, 0.9, -0.05);
      this.pivot.add(pm);
      this.prop = pm;
    }
    if (costume && costume.aura) {
      const am = new THREE.Mesh(G.sphere, new THREE.MeshBasicMaterial({ color: costume.aura, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
      am.scale.set(0.85, 1.25, 0.85);
      am.renderOrder = 5;
      this.pivot.add(am);
      this.aura = am;
    }
  }

  setName(name, admin) {
    if (!this.showName) return;
    if (this.nameTag) { this.root.remove(this.nameTag); this.nameTag.material.map.dispose(); this.nameTag.material.dispose(); }
    this.nameTag = nameSprite(name, admin);
    this.root.add(this.nameTag);
  }

  showEmote(e) {
    if (this.emote) { this.root.remove(this.emote); this.emote.material.map.dispose(); this.emote.material.dispose(); }
    this.emote = emoteSprite(e);
    this.emote.position.y = 2.7;
    this.emoteT = 2.2;
    this.root.add(this.emote);
  }

  disposeParts() {
    if (!this.body) return;
    for (const m of [this.body, this.deco, ...this.arms]) this.pivot.remove(m);
    for (const m of this.feet) this.root.remove(m);
    if (this.prop) { this.pivot.remove(this.prop); this.prop.material.dispose(); }
    if (this.aura) { this.pivot.remove(this.aura); this.aura.material.dispose(); }
    this.deco.geometry.dispose();
    this.bodyMat.dispose(); this.limbMat.dispose(); this.footMat.dispose();
  }

  dispose() {
    this.disposeParts();
    if (this.nameTag) { this.nameTag.material.map.dispose(); this.nameTag.material.dispose(); }
    if (this.emote) { this.emote.material.map.dispose(); this.emote.material.dispose(); }
    this.root.removeFromParent();
  }

  // st: { speed, anim (0 darat,1 udara,2 dive,3 pusing) }
  update(dt, st) {
    this.t += dt;
    const k = Math.min(1, dt * 12);
    const anim = st.anim | 0;
    const ground = anim === 0;
    const spd = Math.min(st.speed || 0, 9);
    this.phase += dt * (4 + spd * 1.6) * (ground ? 1 : 0.3);
    const run = ground ? Math.min(spd / 5, 1) : 0;
    this.diveAmt += ((anim === 2 ? 1 : 0) - this.diveAmt) * k;
    this.stunAmt += ((anim === 3 ? 1 : 0) - this.stunAmt) * k;
    this.airAmt += ((anim === 1 ? 1 : 0) - this.airAmt) * k;
    this.lean += (run * 0.18 - this.lean) * k;

    const s = Math.sin(this.phase);
    const pv = this.pivot;
    pv.position.y = 0.75 + Math.abs(s) * 0.06 * run - this.diveAmt * 0.3;
    pv.position.z = this.diveAmt * 0.25;
    pv.rotation.x = this.lean + this.diveAmt * 1.35;
    pv.rotation.z = this.stunAmt * Math.sin(this.t * 14) * 0.35;
    pv.rotation.y = this.stunAmt * this.t * 6;
    const breathe = 1 + Math.sin(this.t * 3) * 0.015 * (1 - run);
    pv.scale.set(1 / Math.sqrt(breathe), breathe, 1 / Math.sqrt(breathe));

    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const a = this.arms[i];
      a.position.z = 0.02 + s * side * 0.2 * run;
      a.position.y = -0.05 + this.airAmt * 0.35 + this.diveAmt * 0.3 + this.stunAmt * 0.3;
      a.position.x = side * (0.5 + this.airAmt * 0.06);
      const f = this.feet[i];
      f.position.z = 0.03 - s * side * 0.22 * run + this.diveAmt * -0.5;
      f.position.y = 0.08 + Math.max(0, s * side) * 0.12 * run + this.airAmt * 0.12 + this.diveAmt * 0.25;
    }
    if (this.prop) this.prop.rotation.y += dt * (10 + spd * 3);
    if (this.aura) {
      const pulse = 1 + Math.sin(this.t * 9) * 0.06 + Math.sin(this.t * 23) * 0.03;
      this.aura.scale.set(0.85 * pulse, 1.25 * pulse, 0.85 * pulse);
      this.aura.material.opacity = 0.18 + Math.sin(this.t * 13) * 0.06;
    }
    if (this.emote) {
      this.emoteT -= dt;
      this.emote.position.y = 2.7 + Math.sin(this.t * 4) * 0.05;
      if (this.emoteT <= 0) { this.root.remove(this.emote); this.emote.material.map.dispose(); this.emote.material.dispose(); this.emote = null; }
    }
  }
}
