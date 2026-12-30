// Ricuh Royale - server multiplayer ringan (HTTP statis + WebSocket) dalam satu file.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  ROUNDS, MAX_PLAYERS, MIN_PLAYERS, TILE_DELAY, FINAL_TILE_COUNT, DEFAULT_LOOK, EMOTES,
  sanitizeLook, sanitizeName,
} from './public/shared/data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_CODE = String(process.env.ADMIN_CODE || 'RICUH-ADMIN-2026');
if (!process.env.ADMIN_CODE) {
  console.warn('[!] ADMIN_CODE belum diatur, memakai kode bawaan "RICUH-ADMIN-2026". Ganti lewat environment variable ADMIN_CODE.');
}

// ---------------------------------------------------------------- HTTP statis
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};
const fileCache = new Map();
function loadFile(fp) {
  let e = fileCache.get(fp);
  if (e) return e;
  const buf = fs.readFileSync(fp);
  const ext = path.extname(fp);
  const compressible = /\.(html|js|css|json|svg|webmanifest|txt)$/.test(ext);
  e = { buf, gz: compressible ? zlib.gzipSync(buf, { level: 9 }) : null, type: MIME[ext] || 'application/octet-stream', ext };
  if (process.env.NODE_ENV === 'production') fileCache.set(fp, e);
  return e;
}

const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (url === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  if (url.endsWith('/')) url += 'index.html';
  const fp = path.normalize(path.join(PUBLIC, url));
  if (!fp.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
  let f;
  try {
    if (!fs.statSync(fp).isFile()) throw new Error('nf');
    f = loadFile(fp);
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('404'); }
  const headers = {
    'content-type': f.type,
    'cache-control': url.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache',
    'x-content-type-options': 'nosniff',
  };
  if (f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    headers['content-encoding'] = 'gzip';
    headers.vary = 'accept-encoding';
    res.writeHead(200, headers);
    return res.end(f.gz);
  }
  res.writeHead(200, headers);
  res.end(f.buf);
});

// ---------------------------------------------------------------- Game server
const wss = new WebSocketServer({ server, maxPayload: 4096, perMessageDeflate: false });
const rooms = new Map();
let nextId = 1;
const TICK_MS = 1000 / 15;
const INTRO_MS = 4500;
const COUNTDOWN_MS = 3000;
const RESULTS_MS = 5000;
const WINNER_MS = 8000;
const LOBBY_WAIT_MS = 25000;
const TIME_SCALE = Number(process.env.TIME_SCALE) || 1; // hanya untuk pengujian

const send = (p, m) => { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(m)); };
const r2 = (v) => Math.round(v * 100) / 100;

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)];
    if (!rooms.has(c)) return c;
  }
}

class Room {
  constructor(isPublic) {
    this.code = makeCode();
    this.public = isPublic;
    this.players = new Map();
    this.leader = null;
    this.state = 'lobby';
    this.lobbyEnd = 0;
    this.show = null; // { plan, idx, participants:Set }
    this.round = null;
    this.timer = 0; // waktu fase berikutnya
    rooms.set(this.code, this);
  }

  broadcast(m) { const s = JSON.stringify(m); for (const p of this.players.values()) if (p.ws.readyState === 1) p.ws.send(s); }

  roster() {
    return {
      t: 'room', code: this.code, public: this.public, leader: this.leader, state: this.state,
      lobbyEnd: this.lobbyEnd, max: MAX_PLAYERS,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, look: p.look, admin: p.isAdmin })),
    };
  }
  sendRoster() { this.broadcast(this.roster()); }

  add(p) {
    this.players.set(p.id, p);
    p.room = this;
    if (!this.leader) this.leader = p.id;
    p.x = (Math.random() - 0.5) * 8; p.y = 1; p.z = (Math.random() - 0.5) * 8; p.ry = 0; p.a = 0;
    this.sendRoster();
    if (this.state !== 'lobby' && this.round) send(p, this.roundMsg());
    this.updateLobbyTimer();
  }

  remove(p) {
    this.players.delete(p.id);
    p.room = null;
    if (this.round) {
      this.round.active.delete(p.id);
    }
    if (this.show) this.show.participants.delete(p.id);
    if (this.players.size === 0) { rooms.delete(this.code); return; }
    if (this.leader === p.id) this.leader = this.players.keys().next().value;
    this.sendRoster();
    this.updateLobbyTimer();
  }

  updateLobbyTimer() {
    if (this.state !== 'lobby' || !this.public) return;
    const n = this.players.size;
    const now = Date.now();
    if (n < MIN_PLAYERS) { if (this.lobbyEnd) { this.lobbyEnd = 0; this.sendRoster(); } return; }
    let end = this.lobbyEnd || now + LOBBY_WAIT_MS;
    if (n >= MAX_PLAYERS) end = Math.min(end, now + 5000);
    if (end !== this.lobbyEnd) { this.lobbyEnd = end; this.sendRoster(); }
  }

  startShow() {
    const ids = [...this.players.keys()];
    if (!ids.length) return;
    const races = Math.random() < 0.5 ? ['race_a', 'race_b'] : ['race_b', 'race_a'];
    const plan = ids.length >= 9 ? [races[0], races[1], 'survival', 'final'] : [races[0], 'survival', 'final'];
    this.show = { plan, idx: 0, participants: new Set(ids) };
    this.lobbyEnd = 0;
    this.startRound();
  }

  startRound() {
    const key = this.show.plan[this.show.idx];
    const info = ROUNDS[key];
    const contestants = [...this.show.participants].filter((id) => this.players.has(id));
    // acak posisi start
    for (let i = contestants.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [contestants[i], contestants[j]] = [contestants[j], contestants[i]];
    }
    const n = contestants.length;
    const now = Date.now();
    const startAt = now + INTRO_MS + COUNTDOWN_MS;
    this.round = {
      key, type: info.type,
      startAt, endAt: startAt + info.time * 1000 * TIME_SCALE,
      contestants,
      spawns: Object.fromEntries(contestants.map((id, i) => [id, i])),
      active: new Set(contestants),
      finished: [],
      elimOrder: [],
      qualifyN: info.type === 'race' ? (n <= 3 ? n : Math.ceil(n * 0.65)) : n,
      tiles: new Map(),
    };
    this.state = 'intro';
    this.sendRoster();
    this.broadcast(this.roundMsg());
  }

  roundMsg() {
    const r = this.round;
    return {
      t: 'round', key: r.key, idx: this.show.idx, total: this.show.plan.length,
      startAt: r.startAt, endAt: r.endAt, contestants: r.contestants, spawns: r.spawns,
      qualifyN: r.qualifyN, active: [...r.active], finished: r.finished,
      tiles: [...r.tiles.entries()], st: Date.now(),
    };
  }

  eliminate(p) {
    const r = this.round;
    if (!r || this.state !== 'playing' || !r.active.has(p.id) || r.type === 'race') return;
    r.active.delete(p.id);
    r.elimOrder.push({ id: p.id, at: Date.now() });
    this.broadcast({ t: 'out', id: p.id, how: 'elim', left: r.active.size });
  }

  finish(p) {
    const r = this.round;
    if (!r || this.state !== 'playing' || !r.active.has(p.id) || r.type !== 'race') return;
    r.active.delete(p.id);
    r.finished.push(p.id);
    this.broadcast({ t: 'out', id: p.id, how: 'finish', count: r.finished.length, need: r.qualifyN });
  }

  tile(p, i) {
    const r = this.round;
    if (!r || r.type !== 'final' || this.state !== 'playing' || !r.active.has(p.id)) return;
    if (!Number.isInteger(i) || i < 0 || i >= FINAL_TILE_COUNT || r.tiles.has(i)) return;
    const at = Date.now() + TILE_DELAY;
    r.tiles.set(i, at);
    this.broadcast({ t: 'tile', i, at });
  }

  endRound() {
    const r = this.round;
    let qualified;
    if (r.type === 'race') {
      qualified = r.finished.slice(0, r.qualifyN);
      if (!qualified.length) {
        // tidak ada yang finish: yang paling jauh lolos
        const best = r.contestants.filter((id) => this.players.has(id))
          .sort((a, b) => (this.players.get(b).maxZ || 0) - (this.players.get(a).maxZ || 0))[0];
        if (best) qualified = [best];
      }
    } else {
      qualified = [...r.active].filter((id) => this.players.has(id));
      if (!qualified.length && r.elimOrder.length) {
        const lastAt = r.elimOrder[r.elimOrder.length - 1].at;
        qualified = r.elimOrder.filter((e) => lastAt - e.at < 250 && this.players.has(e.id)).map((e) => e.id);
      }
    }
    const eliminated = r.contestants.filter((id) => !qualified.includes(id));
    this.state = 'results';
    this.timer = Date.now() + RESULTS_MS;
    this.show.participants = new Set(qualified);
    this.broadcast({ t: 'results', key: r.key, qualified, eliminated });
    this.sendRoster();
  }

  afterResults() {
    const q = [...this.show.participants].filter((id) => this.players.has(id));
    const key = this.show.plan[this.show.idx];
    if (q.length <= 1 || key === 'final' || this.show.idx >= this.show.plan.length - 1) {
      this.state = 'winner';
      this.timer = Date.now() + WINNER_MS;
      this.round = null;
      this.broadcast({ t: 'winner', ids: q });
      this.sendRoster();
      return;
    }
    this.show.idx++;
    // jika pemain tersisa sedikit, langsung lompat ke ronde bertahan/final
    if (q.length <= 3 && this.show.plan[this.show.idx].startsWith('race')) {
      this.show.idx = this.show.plan.indexOf('survival');
    }
    this.startRound();
  }

  toLobby() {
    this.state = 'lobby';
    this.show = null;
    this.round = null;
    for (const p of this.players.values()) { p.x = (Math.random() - 0.5) * 8; p.z = (Math.random() - 0.5) * 8; p.y = 1; }
    this.sendRoster();
    this.updateLobbyTimer();
  }

  tick(now) {
    switch (this.state) {
      case 'lobby':
        if (this.public && this.lobbyEnd && now >= this.lobbyEnd && this.players.size >= MIN_PLAYERS) this.startShow();
        break;
      case 'intro':
        if (now >= this.round.startAt) { this.state = 'playing'; }
        break;
      case 'playing': {
        const r = this.round;
        const many = r.contestants.length > 1;
        let end = now >= r.endAt || r.active.size === 0;
        if (r.type === 'race') end ||= r.finished.length >= r.qualifyN;
        else end ||= many && r.active.size <= 1;
        if (end) this.endRound();
        break;
      }
      case 'results':
        if (now >= this.timer) this.afterResults();
        break;
      case 'winner':
        if (now >= this.timer) this.toLobby();
        break;
    }
    // snapshot posisi pemain yang terlihat
    const list = [];
    for (const p of this.players.values()) {
      if (this.state === 'lobby' || this.state === 'winner' || (this.round && this.round.active.has(p.id))) {
        list.push([p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.ry), p.a]);
      }
    }
    if (list.length) this.broadcast({ t: 's', st: now, p: list });
  }
}

function leaveRoom(p) { if (p.room) p.room.remove(p); }

function joinRoom(p, room) {
  if (p.room === room) return;
  leaveRoom(p);
  if (room.players.size >= MAX_PLAYERS) return send(p, { t: 'error', msg: 'Room penuh (maks 15 pemain).' });
  room.add(p);
}

function handle(p, raw) {
  const now = Date.now();
  if (now - p.rateT > 1000) { p.rateT = now; p.rateN = 0; }
  if (++p.rateN > 80) return;
  let m;
  try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m.t !== 'string') return;
  const room = p.room;
  switch (m.t) {
    case 'ping': return send(p, { t: 'pong', c: m.c, s: Date.now() });
    case 'hello':
      p.name = sanitizeName(m.name);
      if (typeof m.admin === 'string' && m.admin && safeEqual(m.admin, ADMIN_CODE)) p.isAdmin = true;
      p.look = sanitizeLook(m.look, p.isAdmin);
      return send(p, { t: 'hello_ok', id: p.id, admin: p.isAdmin });
    case 'admin': {
      const ok = typeof m.code === 'string' && m.code.length < 100 && safeEqual(m.code.trim(), ADMIN_CODE);
      if (ok) p.isAdmin = true;
      send(p, { t: 'admin', ok });
      if (ok && room) room.sendRoster();
      return;
    }
    case 'look':
      p.name = sanitizeName(m.name ?? p.name);
      p.look = sanitizeLook(m.look, p.isAdmin);
      if (room) room.sendRoster();
      return;
    case 'quick': {
      let r = [...rooms.values()].find((x) => x.public && x.state === 'lobby' && x.players.size < MAX_PLAYERS);
      if (!r) r = new Room(true);
      return joinRoom(p, r);
    }
    case 'create': return joinRoom(p, new Room(false));
    case 'join': {
      const code = String(m.code || '').toUpperCase().trim();
      const r = rooms.get(code);
      if (!r) return send(p, { t: 'error', msg: `Room "${code.slice(0, 8)}" tidak ditemukan.` });
      return joinRoom(p, r);
    }
    case 'leave': leaveRoom(p); return send(p, { t: 'left' });
    case 'start':
      if (room && room.leader === p.id && room.state === 'lobby') {
        if (room.public && room.players.size < MIN_PLAYERS) return send(p, { t: 'error', msg: 'Butuh minimal 2 pemain.' });
        room.startShow();
      }
      return;
    case 's': {
      const d = m.d;
      if (!room || !Array.isArray(d) || d.length < 5) return;
      const [x, y, z, ry, a] = d.map(Number);
      if (![x, y, z, ry].every(Number.isFinite)) return;
      p.x = Math.max(-500, Math.min(500, x)); p.y = Math.max(-200, Math.min(200, y)); p.z = Math.max(-500, Math.min(500, z));
      p.ry = ry; p.a = (a | 0) & 7;
      if (room.state === 'playing' && room.round?.active.has(p.id)) p.maxZ = Math.max(p.maxZ || 0, p.z);
      return;
    }
    case 'finish': return room?.finish(p);
    case 'elim': return room?.eliminate(p);
    case 'tile': return room?.tile(p, m.i);
    case 'emote':
      if (!room || !Number.isInteger(m.e) || m.e < 0 || m.e >= EMOTES.length) return;
      if (now - (p.emoteT || 0) < 1200) return;
      p.emoteT = now;
      return room.broadcast({ t: 'emote', id: p.id, e: m.e });
  }
}

wss.on('connection', (ws) => {
  const p = {
    id: nextId++, ws, name: 'Pemain', look: { ...DEFAULT_LOOK }, isAdmin: false, room: null,
    x: 0, y: 0, z: 0, ry: 0, a: 0, rateT: 0, rateN: 0, alive: true,
  };
  ws.on('message', (data) => handle(p, data.toString()));
  ws.on('close', () => leaveRoom(p));
  ws.on('error', () => {});
  ws.on('pong', () => { p.alive = true; });
  ws._p = p;
  send(p, { t: 'welcome', id: p.id, st: Date.now() });
});

// detak jantung: putuskan koneksi mati
setInterval(() => {
  for (const ws of wss.clients) {
    const p = ws._p;
    if (!p) continue;
    if (!p.alive) { ws.terminate(); continue; }
    p.alive = false;
    try { ws.ping(); } catch { /* abaikan */ }
  }
}, 20000);

setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) r.tick(now);
}, TICK_MS);

server.listen(PORT, () => console.log(`Ricuh Royale berjalan di http://localhost:${PORT}`));
