// Fisika ringan buatan sendiri: kotak/silinder/bola (bisa bergerak) vs pemain kapsul.
import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();
const _qi = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

export class Collider {
  constructor(o) {
    this.type = o.type; // 'box' | 'cyl' | 'sphere'
    this.half = new THREE.Vector3(...(o.half || [0.5, 0.5, 0.5]));
    this.radius = o.radius || 0.5;
    this.hh = o.hh || 0.5; // setengah tinggi silinder
    this.pos = new THREE.Vector3(...(o.pos || [0, 0, 0]));
    this.quat = new THREE.Quaternion();
    if (o.rot) this.quat.setFromEuler(new THREE.Euler(...o.rot));
    this.prevPos = this.pos.clone();
    this.prevQuat = this.quat.clone();
    this.invQuat = this.quat.clone().invert();
    this.motion = o.motion || null;
    this.onUpdate = o.onUpdate || null;
    this.bounce = o.bounce || 0;
    this.stun = o.stun ?? 0.7;
    this.mesh = o.mesh || null;
    this.enabled = true;
    this.onStand = o.onStand || null;
    this.data = o.data;
    this.bound = this.type === 'box' ? this.half.length() : this.type === 'cyl' ? Math.hypot(this.radius, this.hh) : this.radius;
    this.syncMesh();
  }

  update(t) {
    if (!this.motion) return;
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
    this.motion(t, this.pos, this.quat);
    this.invQuat.copy(this.quat).invert();
    this.syncMesh();
    if (this.onUpdate) this.onUpdate(this);
  }

  syncMesh() {
    if (!this.mesh) return;
    this.mesh.position.copy(this.pos);
    this.mesh.quaternion.copy(this.quat);
  }

  // titik dunia yang menempel pada collider: pindahkan dari transform lama ke transform baru
  carry(p, out) {
    _qi.copy(this.prevQuat).invert();
    out.copy(p).sub(this.prevPos).applyQuaternion(_qi).applyQuaternion(this.quat).add(this.pos);
    return out;
  }

  // posisi titik ini pada langkah sebelumnya (untuk menghitung kecepatan permukaan)
  prevPoint(p, out) {
    out.copy(p).sub(this.pos).applyQuaternion(this.invQuat).applyQuaternion(this.prevQuat).add(this.prevPos);
    return out;
  }

  yawDelta() {
    _qd.copy(this.prevQuat).invert().premultiply(this.quat);
    _a.set(0, 0, 1).applyQuaternion(_qd);
    return Math.atan2(_a.x, _a.z);
  }

  // kontak bola (c, r). Mengembalikan kedalaman (>0 jika tabrakan), normal di outN (dunia)
  sphereContact(c, r, outN) {
    if (this.type === 'sphere') {
      _a.copy(c).sub(this.pos);
      const d = _a.length();
      const R = this.radius + r;
      if (d >= R) return 0;
      if (d < 1e-6) outN.set(0, 1, 0); else outN.copy(_a).divideScalar(d);
      return R - d;
    }
    const l = _a.copy(c).sub(this.pos).applyQuaternion(this.invQuat);
    if (this.type === 'box') {
      const h = this.half;
      const cx = Math.max(-h.x, Math.min(h.x, l.x));
      const cy = Math.max(-h.y, Math.min(h.y, l.y));
      const cz = Math.max(-h.z, Math.min(h.z, l.z));
      const dx = l.x - cx, dy = l.y - cy, dz = l.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) return 0;
      let depth;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        outN.set(dx / d, dy / d, dz / d);
        depth = r - d;
      } else {
        const px = h.x - Math.abs(l.x), py = h.y - Math.abs(l.y), pz = h.z - Math.abs(l.z);
        if (py <= px && py <= pz) { outN.set(0, Math.sign(l.y) || 1, 0); depth = py + r; }
        else if (px <= pz) { outN.set(Math.sign(l.x) || 1, 0, 0); depth = px + r; }
        else { outN.set(0, 0, Math.sign(l.z) || 1); depth = pz + r; }
      }
      outN.applyQuaternion(this.quat);
      return depth;
    }
    // silinder (sumbu Y lokal)
    const R = this.radius, H = this.hh;
    const rad = Math.hypot(l.x, l.z);
    if (rad <= R && Math.abs(l.y) <= H) {
      const top = H - l.y, bot = l.y + H, side = R - rad;
      let depth;
      if (top <= bot && top <= side) { outN.set(0, 1, 0); depth = top + r; }
      else if (bot <= side) { outN.set(0, -1, 0); depth = bot + r; }
      else { outN.set(l.x / (rad || 1), 0, l.z / (rad || 1)); depth = side + r; }
      outN.applyQuaternion(this.quat);
      return depth;
    }
    const k = rad > R ? R / rad : 1;
    const cx = l.x * k, cz = l.z * k, cy = Math.max(-H, Math.min(H, l.y));
    const dx = l.x - cx, dy = l.y - cy, dz = l.z - cz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r * r || d2 < 1e-12) return 0;
    const d = Math.sqrt(d2);
    outN.set(dx / d, dy / d, dz / d).applyQuaternion(this.quat);
    return r - d;
  }

  // raycast lurus ke bawah, kembalikan Y permukaan atau -Infinity
  rayDown(o) {
    if (this.type === 'sphere') {
      const dx = o.x - this.pos.x, dz = o.z - this.pos.z;
      const q = this.radius * this.radius - dx * dx - dz * dz;
      if (q < 0) return -Infinity;
      const y = this.pos.y + Math.sqrt(q);
      return y <= o.y ? y : -Infinity;
    }
    if (this.type === 'cyl') {
      const l = _b.copy(o).sub(this.pos).applyQuaternion(this.invQuat);
      if (Math.hypot(l.x, l.z) > this.radius) return -Infinity;
      const y = this.pos.y + this.hh;
      return y <= o.y + 0.01 ? y : -Infinity;
    }
    const lo = _b.copy(o).sub(this.pos).applyQuaternion(this.invQuat);
    const ld = _c.set(0, -1, 0).applyQuaternion(this.invQuat);
    let tmin = 0, tmax = 1e9;
    const h = this.half;
    for (const ax of ['x', 'y', 'z']) {
      if (Math.abs(ld[ax]) < 1e-8) {
        if (lo[ax] < -h[ax] || lo[ax] > h[ax]) return -Infinity;
      } else {
        let t1 = (-h[ax] - lo[ax]) / ld[ax], t2 = (h[ax] - lo[ax]) / ld[ax];
        if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; }
        tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
        if (tmin > tmax) return -Infinity;
      }
    }
    return o.y - tmin;
  }
}

export class World {
  constructor() { this.colliders = []; this.kinematic = []; }
  add(c) { this.colliders.push(c); if (c.motion) this.kinematic.push(c); return c; }
  clear() { this.colliders.length = 0; this.kinematic.length = 0; }
  update(t) { for (const c of this.kinematic) c.update(t); }
  prime(t) { this.update(t); this.update(t); }
  groundY(x, y, z) {
    const o = _c.set(x, y, z);
    const oo = o.clone();
    let best = -Infinity;
    for (const c of this.colliders) {
      if (!c.enabled) continue;
      if (Math.abs(c.pos.x - x) > c.bound + 0.5 || Math.abs(c.pos.z - z) > c.bound + 0.5) continue;
      const g = c.rayDown(oo);
      if (g > best) best = g;
    }
    return best;
  }
}

// --------------------------------------------------------------- Pemain lokal
export const ANIM = { GROUND: 0, AIR: 1, DIVE: 2, STUN: 3 };

export class PlayerController {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.r = 0.45;
    this.H = 1.5;
    this.reset(0, 0, 0, 0);
  }

  reset(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.grounded = false;
    this.ground = null;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.diving = false;
    this.diveT = 0;
    this.slideT = 0;
    this.stun = 0;
    this.lastBounce = 0;
    this.time = 0;
  }

  get anim() {
    if (this.stun > 0) return ANIM.STUN;
    if (this.diving) return ANIM.DIVE;
    return this.grounded ? ANIM.GROUND : ANIM.AIR;
  }

  // inp: { dx, dz (arah dunia, panjang 0..1), jump, dive }, ctl: boleh kontrol
  step(dt, inp, world, ctl, others, events) {
    this.time += dt;
    // terbawa platform yang bergerak
    if (this.grounded && this.ground && this.ground.motion) {
      this.ground.carry(this.pos, _b);
      this.pos.copy(_b);
      this.yaw += this.ground.yawDelta();
    }

    const canMove = ctl && this.stun <= 0 && !this.diving;
    const spd = 7.2;
    const hv = Math.hypot(this.vel.x, this.vel.z);
    if (canMove) {
      const tx = inp.dx * spd, tz = inp.dz * spd;
      const acc = (this.grounded ? 55 : 22) * dt;
      let ex = tx - this.vel.x, ez = tz - this.vel.z;
      const el = Math.hypot(ex, ez);
      if (el > acc) { ex *= acc / el; ez *= acc / el; }
      // di udara jangan memperlambat dorongan pantulan terlalu cepat
      if (!this.grounded && hv > spd && tx * this.vel.x + tz * this.vel.z >= 0 && Math.hypot(tx, tz) < 0.1) { ex = 0; ez = 0; }
      this.vel.x += ex; this.vel.z += ez;
      const il = Math.hypot(inp.dx, inp.dz);
      if (il > 0.1) {
        const target = Math.atan2(inp.dx, inp.dz);
        let d = target - this.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        this.yaw += d * Math.min(1, dt * 14);
      }
    } else if (this.grounded) {
      const f = Math.max(0, 1 - dt * (this.diving ? 2.5 : 6));
      this.vel.x *= f; this.vel.z *= f;
    }

    // lompat
    this.jumpBuf = inp.jump ? 0.13 : this.jumpBuf - dt;
    this.coyote = this.grounded ? 0.1 : this.coyote - dt;
    if (canMove && this.jumpBuf > 0 && this.coyote > 0) {
      this.vel.y = 11.2;
      this.grounded = false;
      this.ground = null;
      this.coyote = 0;
      this.jumpBuf = 0;
      events.push('jump');
    }
    // dive
    if (inp.dive && ctl && !this.diving && this.stun <= 0) {
      this.diving = true;
      this.diveT = 0;
      this.slideT = 0;
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      const keep = Math.max(0, this.vel.x * fx + this.vel.z * fz);
      const s = Math.max(10.5, keep + 2);
      this.vel.x = fx * s; this.vel.z = fz * s;
      this.vel.y = this.grounded ? 5.5 : Math.max(this.vel.y, 3.5);
      this.grounded = false;
      this.ground = null;
      events.push('dive');
    }
    if (this.diving) {
      this.diveT += dt;
      if (this.grounded && this.diveT > 0.15) this.slideT += dt;
      if (this.slideT > 0.45 || this.diveT > 3) this.diving = false;
    }
    if (this.stun > 0) this.stun -= dt;

    this.vel.y = Math.max(this.vel.y - 30 * dt, -45);
    this.pos.addScaledVector(this.vel, dt);

    // tabrakan
    const wasGrounded = this.grounded;
    this.grounded = false;
    this.ground = null;
    const r = this.r;
    const offs = this.diving ? [r] : [r, this.H - r];
    const px = this.pos.x, pz = this.pos.z;
    for (let iter = 0; iter < 2; iter++) {
      for (const c of world.colliders) {
        if (!c.enabled) continue;
        const cy = this.pos.y + 0.75;
        if (Math.abs(c.pos.x - px) > c.bound + 1.5 || Math.abs(c.pos.z - pz) > c.bound + 1.5 || Math.abs(c.pos.y - cy) > c.bound + 1.5) continue;
        for (const oy of offs) {
          _a.set(this.pos.x, this.pos.y + oy, this.pos.z);
          const center = _c.copy(_a);
          const depth = c.sphereContact(center, r, _n);
          if (depth <= 0) continue;
          const n = _n;
          if (n.y > 0.6) {
            // lantai: dorong lurus ke atas agar tidak meluncur di tanjakan
            this.pos.y += Math.min(depth / n.y, depth * 3);
            if (this.vel.y < 0) this.vel.y = 0;
            this.grounded = true;
            this.ground = c;
            if (c.onStand) c.onStand(c);
          } else {
            this.pos.addScaledVector(n, depth);
            const vn = this.vel.dot(n);
            let cvn = 0;
            if (c.motion) {
              c.prevPoint(center, _b);
              _b.subVectors(center, _b).divideScalar(dt);
              cvn = _b.dot(n);
            }
            if (vn < cvn) this.vel.addScaledVector(n, cvn - vn);
            if (n.y < -0.6 && this.vel.y > 0) this.vel.y = 0;
          }
          if (c.bounce && this.time - this.lastBounce > 0.3) {
            this.lastBounce = this.time;
            let hx = n.x, hz = n.z;
            const hl = Math.hypot(hx, hz);
            if (hl < 0.2) { hx = -Math.sin(this.yaw); hz = -Math.cos(this.yaw); } else { hx /= hl; hz /= hl; }
            let sx = 0, sz = 0;
            if (c.motion) { c.prevPoint(center, _b); _b.subVectors(center, _b).divideScalar(dt); sx = _b.x; sz = _b.z; }
            const sl = Math.hypot(sx, sz);
            if (sl > 0.5) { hx = hx * 0.5 + (sx / sl) * 0.5; hz = hz * 0.5 + (sz / sl) * 0.5; }
            const bl = Math.hypot(hx, hz) || 1;
            const power = c.bounce + Math.min(sl, 12) * 0.35;
            this.vel.x = (hx / bl) * power;
            this.vel.z = (hz / bl) * power;
            this.vel.y = Math.max(this.vel.y, 5 + c.bounce * 0.2);
            this.grounded = false;
            this.ground = null;
            this.stun = Math.max(this.stun, c.stun);
            this.diving = false;
            events.push('bump');
          }
        }
      }
    }
    // dorong-dorongan dengan pemain lain
    if (others) {
      for (const o of others) {
        const dx = this.pos.x - o.x, dz = this.pos.z - o.z;
        if (Math.abs(this.pos.y - o.y) > 1.3) continue;
        const d = Math.hypot(dx, dz);
        if (d < 0.85 && d > 1e-4) {
          const push = (0.85 - d) * 0.5;
          this.pos.x += (dx / d) * push;
          this.pos.z += (dz / d) * push;
          if (o.diving && this.stun <= 0 && Math.hypot(o.vx || 0, o.vz || 0) > 5) {
            this.vel.x += (dx / d) * 6; this.vel.z += (dz / d) * 6; this.vel.y = 4; this.stun = 0.6;
            events.push('bump');
          }
        }
      }
    }
    if (!wasGrounded && this.grounded) events.push('land');
  }
}

export { UP };
