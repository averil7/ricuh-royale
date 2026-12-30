// Mesin game: render, kamera, fisika pemain lokal, interpolasi pemain lain.
import * as THREE from 'three';
import { World, PlayerController, ANIM } from './physics.js';
import { Character } from './character.js';
import { buildLevel } from './levels.js';

const STEP = 1 / 120;
const INTERP_MS = 120;

export class Game {
  constructor(canvas, input, net) {
    this.canvas = canvas;
    this.input = input;
    this.net = net;
    this.quality = localStorage.getItem('rr_quality') || (input && matchMedia('(pointer: coarse)').matches ? 'low' : 'high');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality === 'high', powerPreference: 'high-performance' });
    this.applyQuality();
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xcfe9ff, 70, 230);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8a8ff, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(30, 60, 20);
    this.scene.add(sun);
    this.sky = makeSky();
    this.scene.add(this.sky);

    this.world = new World();
    this.level = null;
    this.epoch = 0;
    this.player = new PlayerController();
    this.localChar = null;
    this.localActive = false;
    this.controls = false;
    this.closeup = false;
    this.previewYaw = 0;
    this.remotes = new Map();
    this.cam = { yaw: Math.PI, pitch: 0.35, dist: 9, pos: new THREE.Vector3(), target: new THREE.Vector3() };
    this.spectateId = null;
    this.physT = null;
    this.cb = {};
    this.events = [];
    this.finished = false;
    this.fallen = false;
    this.maxZ = 0;
    this.touchedTiles = new Set();
    this.shadowGeo = new THREE.CircleGeometry(0.45, 16).rotateX(-Math.PI / 2);
    this.shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.localShadow = this.makeShadow();
    this.lastT = performance.now();
    addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  applyQuality() {
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(this.quality === 'high' ? Math.min(dpr, 1.75) : Math.min(dpr, 1) * 0.85);
  }
  setQuality(q) { this.quality = q; localStorage.setItem('rr_quality', q); this.applyQuality(); this.resize(); }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  makeShadow() {
    const m = new THREE.Mesh(this.shadowGeo, this.shadowMat);
    m.renderOrder = 1;
    this.scene.add(m);
    return m;
  }

  // ---------------------------------------------------------------- level
  loadLevel(key, epoch = 0) {
    if (this.level) this.level.dispose();
    this.world.clear();
    this.epoch = epoch;
    this.touchedTiles.clear();
    this.level = buildLevel(key, this.scene, this.world, {
      onTileTouch: (i) => {
        if (this.touchedTiles.has(i) || !this.controls) return;
        this.touchedTiles.add(i);
        this.level.setTile(i, this.net.now() + 650);
        this.cb.onTile?.(i);
      },
    });
    this.physT = null;
    this.world.prime(this.levelTime());
    this.cam.yaw = this.level.camYaw ?? Math.PI;
    this.cam.pitch = 0.35;
    this.spectateId = null;
    return this.level;
  }
  levelTime() {
    const now = this.net.now();
    return this.epoch ? (now - this.epoch) / 1000 : (now % 3600000) / 1000;
  }

  // ---------------------------------------------------------------- pemain lokal
  setLocalLook(look, name, admin) {
    if (this.localChar) { this.localChar.dispose(); }
    this.localChar = new Character(look, name, admin, false);
    this.scene.add(this.localChar.root);
    this.localChar.root.visible = this.localActive;
    if (this.localActive) this.syncLocalChar(0);
  }
  spawnLocal(sp) {
    this.player.reset(sp.x, sp.y, sp.z, sp.yaw);
    this.localActive = true;
    this.finished = false;
    this.fallen = false;
    this.maxZ = sp.z;
    if (this.localChar) this.localChar.root.visible = true;
    this.physT = null;
  }
  removeLocal() {
    this.localActive = false;
    if (this.localChar) this.localChar.root.visible = false;
  }
  respawnLocal() {
    const sp = this.level.respawn ? this.level.respawn(this.maxZ) : this.level.spawn(0, 1);
    this.player.reset(sp.x, sp.y, sp.z, sp.yaw);
    this.cam.yaw = this.level.camYaw ?? this.cam.yaw;
    this.fallen = false;
  }

  // ---------------------------------------------------------------- pemain lain
  syncRoster(players, selfId) {
    const seen = new Set();
    for (const p of players) {
      if (p.id === selfId) continue;
      seen.add(p.id);
      let r = this.remotes.get(p.id);
      const key = JSON.stringify(p.look) + p.name + p.admin;
      if (!r) {
        r = { id: p.id, snaps: [], lastSeen: 0, char: new Character(p.look, p.name, p.admin), key, shadow: this.makeShadow(), prev: new THREE.Vector3(), speed: 0, anim: 0, vx: 0, vz: 0 };
        r.char.root.visible = false;
        this.scene.add(r.char.root);
        this.remotes.set(p.id, r);
      } else if (r.key !== key) {
        r.key = key;
        r.char.setLook(p.look);
        r.char.setName(p.name, p.admin);
      }
      r.name = p.name;
    }
    for (const [id, r] of this.remotes) {
      if (!seen.has(id)) { r.char.dispose(); this.scene.remove(r.shadow); this.remotes.delete(id); }
    }
  }
  pushSnapshot(st, list) {
    for (const [id, x, y, z, ry, a] of list) {
      const r = this.remotes.get(id);
      if (!r) continue;
      r.snaps.push({ st, x, y, z, ry, a });
      if (r.snaps.length > 12) r.snaps.shift();
      r.lastSeen = st;
    }
  }
  hideRemote(id) { const r = this.remotes.get(id); if (r) { r.lastSeen = 0; r.snaps.length = 0; } }
  clearSnapshots() { for (const r of this.remotes.values()) { r.snaps.length = 0; r.lastSeen = 0; } }
  emote(id, e) {
    if (id === 'self') { this.localChar?.showEmote(e); return; }
    this.remotes.get(id)?.char.showEmote(e);
  }
  visibleRemotes() { return [...this.remotes.values()].filter((r) => r.char.root.visible); }
  cycleSpectate(dir = 1) {
    const vis = this.visibleRemotes();
    if (!vis.length) { this.spectateId = null; return null; }
    let i = vis.findIndex((r) => r.id === this.spectateId);
    i = (i + dir + vis.length) % vis.length;
    this.spectateId = vis[i].id;
    return vis[i];
  }

  // ---------------------------------------------------------------- loop
  frame() {
    const tnow = performance.now();
    const dt = Math.min((tnow - this.lastT) / 1000, 0.1);
    this.lastT = tnow;
    const now = this.net.now();
    const t = this.levelTime();
    const inp = this.input.consume();
    if (inp.emote >= 0) this.cb.onEmote?.(inp.emote);

    // kamera
    if (this.closeup) {
      this.previewYaw += inp.camDX * 0.006;
    } else {
      this.cam.yaw -= inp.camDX * 0.0035;
      this.cam.pitch = Math.max(-0.25, Math.min(1.25, this.cam.pitch + inp.camDY * 0.0028));
      if (inp.zoom) this.cam.dist = Math.max(5, Math.min(15, this.cam.dist + inp.zoom * 0.8));
    }

    // fisika
    if (this.level) {
      if (this.localActive) {
        if (this.physT === null || Math.abs(t - this.physT) > 0.3) this.physT = t - STEP;
        const mv = this.input.move();
        const fx = -Math.sin(this.cam.yaw), fz = -Math.cos(this.cam.yaw);
        const rx = Math.cos(this.cam.yaw), rz = -Math.sin(this.cam.yaw);
        const ctl = this.controls && !this.closeup;
        const step = { dx: ctl ? fx * mv.y + rx * mv.x : 0, dz: ctl ? fz * mv.y + rz * mv.x : 0, jump: ctl && inp.jump, dive: ctl && inp.dive };
        const others = [];
        for (const r of this.remotes.values()) if (r.char.root.visible) others.push({ x: r.char.root.position.x, y: r.char.root.position.y, z: r.char.root.position.z, diving: r.anim === ANIM.DIVE, vx: r.vx, vz: r.vz });
        let n = 0;
        while (this.physT + STEP <= t && n < 10) {
          this.physT += STEP;
          this.world.update(this.physT);
          this.player.step(STEP, step, this.world, ctl, others, this.events);
          step.jump = false; step.dive = false;
          n++;
        }
        if (n === 0) this.world.update(this.physT);
        for (const e of this.events) this.cb.onEvent?.(e);
        this.events.length = 0;
        const p = this.player.pos;
        if (this.player.grounded) this.maxZ = Math.max(this.maxZ, p.z);
        const L = this.level;
        if (L.finishZ && !this.finished && p.z > L.finishZ && p.y > L.finishY) { this.finished = true; this.cb.onFinish?.(); }
        if (p.y < L.killY && !this.fallen) { this.fallen = true; this.cb.onFall?.(); }
        this.syncLocalChar(dt);
      } else {
        this.world.update(t);
      }
      this.level.update(now, t);
    }

    // pemain lain (interpolasi)
    const rt = now - INTERP_MS;
    for (const r of this.remotes.values()) {
      const vis = r.lastSeen && now - r.lastSeen < 600 && r.snaps.length > 0;
      r.char.root.visible = !!vis;
      r.shadow.visible = !!vis;
      if (!vis) continue;
      const s = r.snaps;
      let a = s[0], b = s[0];
      for (let i = s.length - 1; i >= 0; i--) { if (s[i].st <= rt) { a = s[i]; b = s[i + 1] || s[i]; break; } }
      const k = b.st > a.st ? Math.max(0, Math.min(1, (rt - a.st) / (b.st - a.st))) : 1;
      const root = r.char.root;
      r.prev.copy(root.position);
      root.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
      let dr = b.ry - a.ry;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      root.rotation.y = a.ry + dr * k;
      if (dt > 0) {
        r.vx = (root.position.x - r.prev.x) / dt; r.vz = (root.position.z - r.prev.z) / dt;
        const sp = Math.hypot(r.vx, r.vz);
        r.speed += (Math.min(sp, 12) - r.speed) * Math.min(1, dt * 10);
      }
      r.anim = b.a;
      r.char.update(dt, { speed: r.speed, anim: r.anim });
      this.placeShadow(r.shadow, root.position);
    }

    this.updateCamera(dt);
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  syncLocalChar(dt) {
    const c = this.localChar;
    if (!c) return;
    const p = this.player;
    c.root.position.copy(p.pos);
    c.root.rotation.y = this.closeup ? p.yaw + this.previewYaw : p.yaw;
    c.update(dt, { speed: Math.hypot(p.vel.x, p.vel.z), anim: p.anim });
    this.localShadow.visible = this.localActive;
    this.placeShadow(this.localShadow, p.pos);
  }

  placeShadow(sh, pos) {
    const gy = this.world.groundY(pos.x, pos.y + 0.4, pos.z);
    if (gy === -Infinity || pos.y - gy > 25) { sh.visible = false; return; }
    sh.visible = true;
    sh.position.set(pos.x, gy + 0.03, pos.z);
    const s = Math.max(0.4, 1 - (pos.y - gy) * 0.06);
    sh.scale.set(s, 1, s);
  }

  updateCamera(dt) {
    const cam = this.camera;
    if (this.closeup && this.localChar) {
      const p = this.player.pos;
      const wide = innerWidth > innerHeight;
      const yaw = this.player.yaw;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const d = wide ? 4.6 : 5.6;
      cam.position.set(p.x + fx * d, p.y + 1.35, p.z + fz * d);
      const off = wide ? -1.3 : 0;
      cam.lookAt(p.x + rx * off, p.y + (wide ? 0.85 : 0.2), p.z + rz * off);
      return;
    }
    let tgt = null;
    if (this.localActive) tgt = this.player.pos;
    else {
      let r = this.remotes.get(this.spectateId);
      if (!r || !r.char.root.visible) { r = this.cycleSpectate(1) ? this.remotes.get(this.spectateId) : null; }
      if (r) tgt = r.char.root.position;
    }
    const T = this.cam.target;
    if (tgt) T.lerp(new THREE.Vector3(tgt.x, tgt.y + 1.3, tgt.z), Math.min(1, dt * (this.localActive ? 14 : 5)));
    const { yaw, pitch, dist } = this.cam;
    cam.position.set(T.x + Math.sin(yaw) * Math.cos(pitch) * dist, T.y + Math.sin(pitch) * dist, T.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.lookAt(T);
  }

  localState() {
    const p = this.player;
    return [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2), +p.yaw.toFixed(2), p.anim];
  }
}

function makeSky() {
  const g = new THREE.SphereGeometry(300, 24, 12);
  const top = new THREE.Color('#5ec8ff'), mid = new THREE.Color('#bfe9ff'), bot = new THREE.Color('#ffc4e6');
  const cols = [];
  const P = g.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i) / 300;
    if (y > 0) c.copy(mid).lerp(top, Math.min(1, y * 1.6)); else c.copy(mid).lerp(bot, Math.min(1, -y * 2.5));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -1;
  return m;
}
