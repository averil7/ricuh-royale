// Alur UI + jaringan: menu, kostum, kode admin, lobby, ronde, hasil, juara.
import { Game } from './game.js';
import { Input, isTouch } from './input.js';
import { Net } from './net.js';
import { sfx, audio } from './audio.js';
import {
  COLORS, PATTERNS, EYES, HATS, EXTRAS, COSTUMES, EMOTES, ROUNDS, TYPE_LABEL, DEFAULT_LOOK, MAX_PLAYERS, sanitizeLook,
} from '../shared/data.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const show = (e, v = true) => (typeof e === 'string' ? $(e) : e).classList.toggle('hidden', !v);

// ------------------------------------------------------------------ state
const S = {
  selfId: null,
  admin: false,
  name: localStorage.getItem('rr_name') || '',
  look: loadLook(),
  room: null,
  phase: 'menu', // menu | custom | lobby | round
  customFrom: 'menu',
  round: null,
  status: 'none', // play | done | out | spec
  active: new Set(),
  finishedCount: 0,
  goShown: false,
  lastBeep: 0,
  pendingRoom: new URLSearchParams(location.search).get('room'),
};
function loadLook() {
  try { return { ...DEFAULT_LOOK, ...JSON.parse(localStorage.getItem('rr_look') || '{}') }; } catch { return { ...DEFAULT_LOOK }; }
}
function saveLook() { localStorage.setItem('rr_look', JSON.stringify(S.look)); }
function playerName() { return (S.name || '').trim() || 'Pemain'; }

// ------------------------------------------------------------------ init
const canvas = $('#c');
const net = new Net();
const input = new Input(canvas, $('#touch'));
const game = new Game(canvas, input, net);
if (isTouch) document.body.classList.add('touch-on');

function previewScene() {
  const lv = game.loadLevel('preview');
  game.setLocalLook(S.look, playerName(), S.admin);
  game.spawnLocal(lv.spawn(0, 1));
  game.closeup = true;
  game.controls = false;
  game.previewYaw = -0.5;
}
previewScene();

$('#in-name').value = S.name;
$('#in-name').addEventListener('input', (e) => { S.name = e.target.value.slice(0, 16); localStorage.setItem('rr_name', S.name); });
$('#in-name').addEventListener('change', () => { game.setLocalLook(S.look, playerName(), S.admin); sendLook(); });
if (S.pendingRoom) $('#in-code').value = S.pendingRoom.toUpperCase().slice(0, 4);

// ------------------------------------------------------------------ util UI
let toastT = 0;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 2600);
}
let bigT = 0;
function bigMsg(text, ms = 1200, small = false) {
  const b = $('#big');
  b.textContent = text;
  b.classList.toggle('small', small);
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  clearTimeout(bigT);
  if (ms) bigT = setTimeout(() => { b.textContent = ''; }, ms);
}
function feed(text) {
  const f = $('#feed');
  const d = el('div', null, text);
  f.prepend(d);
  while (f.children.length > 5) f.lastChild.remove();
  setTimeout(() => d.remove(), 4000);
}
function nameOf(id) {
  if (id === S.selfId) return playerName();
  return S.room?.players.find((p) => p.id === id)?.name || 'Pemain';
}
function screens(name) {
  show('#scr-menu', name === 'menu');
  show('#scr-custom', name === 'custom');
  show('#scr-room', name === 'lobby');
  show('#hud', name === 'round');
  const playing = name === 'lobby' || name === 'round';
  show('#touch', isTouch && playing);
  show('#help', !isTouch && playing);
  show('#emote-bar', playing);
}
function connReady() {
  if (!net.open) { toast('Belum terhubung ke server, tunggu sebentar...'); return false; }
  return true;
}

// ------------------------------------------------------------------ menu
$('#btn-quick').onclick = () => { sfx.click(); if (connReady()) { sendLook(); net.send({ t: 'quick' }); } };
$('#btn-create').onclick = () => { sfx.click(); if (connReady()) { sendLook(); net.send({ t: 'create' }); } };
$('#btn-join').onclick = () => {
  sfx.click();
  const code = $('#in-code').value.trim().toUpperCase();
  if (code.length !== 4) return toast('Kode room harus 4 huruf.');
  if (connReady()) { sendLook(); net.send({ t: 'join', code }); }
};
$('#in-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btn-join').click(); });
$('#btn-custom').onclick = () => { sfx.click(); openCustom('menu'); };
$('#btn-room-custom').onclick = () => { sfx.click(); openCustom('lobby'); };
$('#btn-admin').onclick = () => { sfx.click(); openModal('#modal-admin'); setTimeout(() => $('#in-admin').focus(), 50); };
$('#btn-settings').onclick = () => {
  sfx.click();
  $('#set-sound').checked = audio.enabled;
  $('#set-quality').checked = game.quality === 'high';
  openModal('#modal-settings');
};
$('#set-sound').onchange = (e) => { audio.enabled = e.target.checked; localStorage.setItem('rr_sound', audio.enabled ? '1' : '0'); };
$('#set-quality').onchange = (e) => game.setQuality(e.target.checked ? 'high' : 'low');
document.querySelectorAll('.close-modal').forEach((b) => { b.onclick = () => { sfx.click(); b.closest('.overlay').classList.add('hidden'); }; });
function openModal(id) { show(id, true); }

$('#btn-admin-ok').onclick = submitAdmin;
$('#in-admin').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitAdmin(); });
function submitAdmin() {
  const code = $('#in-admin').value.trim();
  if (!code) return;
  if (!connReady()) return;
  S.triedAdmin = code;
  net.send({ t: 'admin', code });
}

// ------------------------------------------------------------------ kustomisasi
let curTab = 'color';
function openCustom(from) {
  S.customFrom = from;
  S.phase = 'custom';
  screens('custom');
  game.closeup = true;
  game.controls = false;
  game.previewYaw = -0.5;
  if (document.pointerLockElement) document.exitPointerLock();
  renderTab(curTab);
}
$('#btn-custom-done').onclick = () => {
  sfx.click();
  saveLook();
  sendLook();
  game.closeup = false;
  if (S.customFrom === 'lobby' && S.room) {
    if (S.room.state === 'lobby') enterLobby(true); else { S.phase = 'lobby'; screens('lobby'); }
  } else {
    S.phase = 'menu';
    game.closeup = true;
    screens('menu');
  }
};
document.querySelectorAll('#tabs button').forEach((b) => {
  b.onclick = () => {
    sfx.click();
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
    curTab = b.dataset.tab;
    renderTab(curTab);
  };
});
$('#btn-random').onclick = () => {
  sfx.pop();
  const r = (n) => Math.floor(Math.random() * n);
  const pick = (l) => l[r(l.length)].id;
  S.look = { ...S.look, color: r(COLORS.length), color2: r(COLORS.length), pattern: pick(PATTERNS), eyes: pick(EYES), hat: pick(HATS), extra: pick(EXTRAS), costume: 'none' };
  applyLook();
  renderTab(curTab);
};
function applyLook() {
  S.look = sanitizeLook(S.look, S.admin);
  game.setLocalLook(S.look, playerName(), S.admin);
}
function sendLook() { net.send({ t: 'look', name: playerName(), look: S.look }); }

function renderTab(tab) {
  const body = $('#tab-body');
  body.innerHTML = '';
  const costumeOn = S.look.costume !== 'none' && tab !== 'costume';
  if (costumeOn) {
    const n = el('div', 'locked');
    n.innerHTML = '<b>Cosplay sedang dipakai.</b><br>Pilihan ini tidak terlihat saat cosplay aktif.';
    const b = el('button', 'btn sm yellow', 'Lepas Cosplay');
    b.style.marginTop = '8px';
    b.onclick = () => { S.look.costume = 'none'; applyLook(); renderTab(tab); };
    n.append(document.createElement('br'), b);
    body.append(n);
    body.append(el('div', null, '\u00a0'));
  }
  if (tab === 'color') {
    for (const [key, label] of [['color', 'Warna Utama'], ['color2', 'Warna Kedua (pola & aksesoris)']]) {
      body.append(el('h4', null, label));
      const g = el('div', 'swatches');
      COLORS.forEach((c, i) => {
        const s = el('div', 'sw' + (S.look[key] === i ? ' sel' : ''));
        s.style.background = c;
        s.onclick = () => { sfx.pop(); S.look[key] = i; applyLook(); renderTab(tab); };
        g.append(s);
      });
      body.append(g);
    }
    return;
  }
  if (tab === 'costume' && !S.admin) {
    const n = el('div', 'locked');
    n.innerHTML = '<div class="big-lock">🔒</div><b>Set Cosplay Anime khusus Admin</b><p class="muted">Shinobi Oranye, Petarung Aura Emas, Pendekar Haori, Kapten Topi Jerami, Guru Penutup Mata, Pelaut Bulan, Pendekar Jubah Hitam</p>';
    const b = el('button', 'btn yellow', '🔑 Masukkan Kode Admin');
    b.onclick = () => { openModal('#modal-admin'); setTimeout(() => $('#in-admin').focus(), 50); };
    n.append(b);
    body.append(n);
    return;
  }
  const list = { pattern: PATTERNS, eyes: EYES, hat: HATS, extra: EXTRAS, costume: COSTUMES }[tab];
  const key = tab;
  const g = el('div', 'items');
  for (const it of list) {
    const b = el('button', 'item' + (it.admin ? ' admin' : '') + (S.look[key] === it.id ? ' sel' : ''), (it.admin ? '★ ' : '') + it.name);
    b.onclick = () => { sfx.pop(); S.look[key] = it.id; applyLook(); renderTab(tab); };
    g.append(b);
  }
  body.append(g);
}

// ------------------------------------------------------------------ lobby
function enterMenu() {
  S.phase = 'menu';
  S.room = null;
  S.round = null;
  game.syncRoster([], S.selfId);
  previewScene();
  screens('menu');
  ['#results', '#winner', '#banner'].forEach((s) => show(s, false));
  if (document.pointerLockElement) document.exitPointerLock();
}
function enterLobby(keepPos = false) {
  S.phase = 'lobby';
  S.round = null;
  S.status = 'none';
  game.closeup = false;
  if (!keepPos || game.level?.key !== 'lobby') {
    const lv = game.loadLevel('lobby', 0);
    game.setLocalLook(S.look, playerName(), S.admin);
    game.spawnLocal(lv.spawn(0, 1));
    game.cam.yaw = 0;
  }
  game.controls = true;
  screens('lobby');
  ['#results', '#winner', '#banner'].forEach((s) => show(s, false));
  $('#big').textContent = '';
  updateRoomUI();
}
$('#btn-leave').onclick = () => { sfx.click(); net.send({ t: 'leave' }); enterMenu(); };
$('#btn-start').onclick = () => { sfx.click(); net.send({ t: 'start' }); };
$('#btn-copy').onclick = async () => {
  const link = `${location.origin}${location.pathname}?room=${S.room?.code}`;
  try { await navigator.clipboard.writeText(link); toast('Link room disalin! Kirim ke temanmu.'); } catch { toast(`Kode room: ${S.room?.code}`); }
};
$('#btn-room-toggle').onclick = () => $('.room-panel').classList.toggle('collapsed');

function updateRoomUI() {
  const r = S.room;
  if (!r) return;
  $('#room-code').textContent = r.code;
  $('#room-kind').textContent = r.public ? 'ROOM PUBLIK' : 'ROOM PRIVAT';
  $('#room-count').textContent = `${r.players.length} / ${r.max || MAX_PLAYERS} pemain`;
  const ul = $('#plist');
  ul.innerHTML = '';
  for (const p of r.players) {
    const li = el('li');
    const dot = el('span', 'dot');
    dot.style.background = p.look.costume !== 'none' ? '#ffb800' : COLORS[p.look.color];
    li.append(dot, el('span', p.admin ? 'adm' : null, (p.admin ? '★ ' : '') + p.name));
    if (p.id === r.leader) li.append(el('span', null, '👑'));
    if (p.id === S.selfId) li.append(el('span', 'me', 'kamu'));
    ul.append(li);
  }
  const leader = r.leader === S.selfId;
  const n = r.players.length;
  const canStart = leader && r.state === 'lobby' && (!r.public || n >= 2);
  show('#btn-start', canStart);
  $('#btn-start').textContent = n === 1 ? '▶ Latihan Solo' : `▶ Mulai (${n} pemain)`;
  updateRoomStatus();
}
function updateRoomStatus() {
  const r = S.room;
  if (!r) return;
  let s = '';
  if (r.state !== 'lobby') s = 'Show sedang berlangsung...';
  else if (r.public) s = r.lobbyEnd ? `Mulai otomatis dalam ${Math.max(0, Math.ceil((r.lobbyEnd - net.now()) / 1000))} detik` : 'Menunggu pemain lain (min 2)...';
  else s = r.leader === S.selfId ? 'Kamu host. Bagikan kode, lalu tekan Mulai!' : 'Menunggu host memulai...';
  $('#room-status').textContent = s;
}

// ------------------------------------------------------------------ ronde
function startRound(m) {
  S.round = m;
  S.phase = 'round';
  S.goShown = false;
  S.lastBeep = 0;
  S.active = new Set(m.active);
  S.finishedCount = m.finished?.length || 0;
  ['#results', '#winner'].forEach((s) => show(s, false));
  if (S.customFrom === 'lobby' && !$('#scr-custom').classList.contains('hidden')) { /* tutup kostum */ }
  screens('round');
  game.closeup = false;
  game.controls = false;
  const lv = game.loadLevel(m.key, m.startAt);
  game.clearSnapshots();
  for (const [i, at] of m.tiles || []) lv.setTile?.(i, at);
  const info = ROUNDS[m.key];
  const me = S.active.has(S.selfId);
  if (me) {
    const sp = lv.spawn(m.spawns[S.selfId] ?? 0, m.contestants.length);
    game.setLocalLook(S.look, playerName(), S.admin);
    game.spawnLocal(sp);
    game.cam.yaw = info.type === 'race' ? lv.camYaw : sp.yaw + Math.PI;
    S.status = 'play';
  } else {
    game.removeLocal();
    S.status = 'spec';
  }
  show('#hud-spec', !me);
  $('#hud-round').textContent = info.name;
  $('#b-sub').textContent = `RONDE ${m.idx + 1} / ${m.total}`;
  $('#b-type').textContent = TYPE_LABEL[info.type];
  $('#b-name').textContent = info.name;
  $('#b-desc').textContent = info.desc + (info.type === 'race' ? ` (${m.qualifyN} pemain lolos)` : '');
  show('#banner', net.now() < m.startAt - 3000);
  updateCount();
}
function updateCount() {
  const r = S.round;
  if (!r) return;
  const type = ROUNDS[r.key].type;
  $('#hud-count').textContent = type === 'race' ? `🏁 Lolos ${S.finishedCount}/${r.qualifyN}` : `🙂 Tersisa ${S.active.size}`;
}
function goSpectate(text) {
  S.status = S.status === 'play' ? 'out' : S.status;
  show('#hud-spec', true);
  $('#spec-name').textContent = text || 'Menonton';
}
$('#btn-spec-next').onclick = () => { const r = game.cycleSpectate(1); if (r) $('#spec-name').textContent = `👀 ${r.name}`; };
$('#btn-spec-prev').onclick = () => { const r = game.cycleSpectate(-1); if (r) $('#spec-name').textContent = `👀 ${r.name}`; };

game.cb.onFinish = () => {
  if (S.phase !== 'round' || S.status !== 'play') return;
  net.send({ t: 'finish' });
  S.status = 'done';
  game.controls = false;
  sfx.qualify();
  bigMsg('LOLOS! 🎉', 2200);
  setTimeout(() => { if (S.status === 'done') { game.removeLocal(); goSpectate('Kamu lolos! Menonton...'); } }, 900);
};
game.cb.onFall = () => {
  const type = S.round ? ROUNDS[S.round.key].type : null;
  if (S.phase === 'round' && S.status === 'play' && type !== 'race' && net.now() >= S.round.startAt) {
    net.send({ t: 'elim' });
    S.status = 'out';
    game.controls = false;
    game.removeLocal();
    sfx.elim();
    bigMsg('TERELIMINASI 💀', 2200, true);
    goSpectate('Menonton...');
    return;
  }
  if (game.level) { game.respawnLocal(); sfx.pop(); }
};
game.cb.onTile = (i) => { net.send({ t: 'tile', i }); sfx.tile(); };
game.cb.onEvent = (e) => { if (sfx[e]) sfx[e](); };
game.cb.onEmote = (e) => { if (S.room && (S.phase === 'lobby' || S.phase === 'round')) net.send({ t: 'emote', e }); };
input.onCanvasClick = () => {
  if (!isTouch && (S.phase === 'lobby' || (S.phase === 'round' && S.status === 'play')) && !game.closeup) canvas.requestPointerLock?.();
};
const eb = $('#emote-bar');
EMOTES.forEach((e, i) => { const b = el('button', null, e); b.title = `Emote (${i + 1})`; b.onclick = () => game.cb.onEmote(i); eb.append(b); });

// kirim posisi 15x per detik
setInterval(() => {
  if (!S.room || !game.localActive) return;
  if (S.phase === 'lobby' || (S.phase === 'custom' && S.customFrom === 'lobby') || (S.phase === 'round' && S.status === 'play')) {
    net.send({ t: 's', d: game.localState() });
  }
}, 66);

// pembaruan UI tiap frame
function uiTick() {
  requestAnimationFrame(uiTick);
  const now = net.now();
  if (S.phase === 'lobby') { if (!uiTick.n || ++uiTick.n % 15 === 0) updateRoomStatus(); uiTick.n ||= 1; }
  const r = S.round;
  if (S.phase !== 'round' || !r) return;
  const left = r.startAt - now;
  show('#banner', left > 3000);
  if (left > 0 && left <= 3000) {
    const n = Math.ceil(left / 1000);
    if (n !== S.lastBeep) { S.lastBeep = n; bigMsg(String(n), 0); sfx.beep(); }
  } else if (left <= 0 && !S.goShown) {
    S.goShown = true;
    if (left > -1500) { bigMsg('GO!', 900); sfx.go(); } else $('#big').textContent = '';
    if (S.status === 'play') game.controls = true;
  }
  const rem = Math.max(0, Math.min(r.endAt - r.startAt, r.endAt - now));
  const sec = Math.ceil(rem / 1000);
  $('#hud-timer').textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  $('#hud-timer').style.background = sec <= 10 && left <= 0 ? '#e0244b' : '';
}
uiTick();

// ------------------------------------------------------------------ jaringan
net.on('open', () => {
  $('#conn').textContent = '● Terhubung ke server';
  $('#conn').className = 'conn ok';
  net.send({ t: 'hello', name: playerName(), look: S.look, admin: localStorage.getItem('rr_admin') || '' });
});
net.on('close', ({ was }) => {
  $('#conn').textContent = 'Koneksi terputus, mencoba lagi...';
  $('#conn').className = 'conn bad';
  if (S.room) { toast('Koneksi ke server terputus.'); enterMenu(); }
  else if (was) toast('Koneksi terputus, menyambung ulang...');
});
net.on('welcome', (m) => { S.selfId = m.id; });
net.on('hello_ok', (m) => {
  S.selfId = m.id;
  setAdmin(m.admin, false);
  if (S.pendingRoom) { const c = S.pendingRoom.toUpperCase(); S.pendingRoom = null; net.send({ t: 'join', code: c }); }
});
function setAdmin(on, announce) {
  S.admin = !!on;
  show('#admin-badge', S.admin);
  const before = S.look.costume;
  S.look = sanitizeLook(S.look, S.admin);
  if (before !== S.look.costume) saveLook();
  game.setLocalLook(S.look, playerName(), S.admin);
  if (S.phase === 'custom') renderTab(curTab);
  if (announce) toast('★ Mode Admin aktif! Set Cosplay terbuka.');
}
net.on('admin', (m) => {
  if (m.ok) {
    localStorage.setItem('rr_admin', S.triedAdmin || '');
    show('#modal-admin', false);
    $('#in-admin').value = '';
    sfx.qualify();
    setAdmin(true, true);
    if (S.phase === 'custom' || S.phase === 'menu') {
      if (S.phase === 'menu') openCustom('menu');
      curTab = 'costume';
      document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === 'costume'));
      renderTab('costume');
    }
  } else {
    sfx.elim();
    toast('Kode admin salah.');
  }
});
net.on('room', (m) => {
  const first = !S.room;
  S.room = m;
  game.syncRoster(m.players, S.selfId);
  if (m.state === 'lobby' && (first || S.phase === 'round' || S.phase === 'menu' || !['lobby', 'custom'].includes(S.phase))) {
    if (S.phase === 'custom') { /* tetap di layar kostum */ } else enterLobby();
  } else if (first && m.state !== 'lobby' && S.phase !== 'round') {
    // gabung saat show berlangsung: tunggu pesan 'round' untuk menonton
    enterLobby();
  }
  if (first) toast(m.public ? 'Masuk room publik!' : `Room ${m.code} siap. Bagikan kodenya!`);
  updateRoomUI();
});
net.on('round', (m) => {
  if (S.phase === 'custom') { saveLook(); sendLook(); }
  startRound(m);
});
net.on('out', (m) => {
  if (!S.round) return;
  if (m.how === 'finish') { S.finishedCount = m.count; feed(`🏁 ${nameOf(m.id)} lolos!`); }
  else feed(`💀 ${nameOf(m.id)} tereliminasi`);
  S.active.delete(m.id);
  if (m.id !== S.selfId) game.hideRemote(m.id);
  updateCount();
});
net.on('results', (m) => {
  game.controls = false;
  const meQ = m.qualified.includes(S.selfId), meE = m.eliminated.includes(S.selfId);
  $('#res-title').textContent = meQ ? 'KAMU LOLOS! 🎉' : meE ? 'TERELIMINASI 💀' : 'HASIL RONDE';
  const fill = (ul, ids) => {
    const u = $(ul); u.innerHTML = '';
    if (!ids.length) u.append(el('li', null, '—'));
    for (const id of ids) u.append(el('li', id === S.selfId ? 'me' : null, nameOf(id)));
  };
  fill('#res-q', m.qualified);
  fill('#res-e', m.eliminated);
  setTimeout(() => { if (S.phase === 'round') show('#results', true); }, 700);
  if (meQ && S.status !== 'done') sfx.qualify();
});
net.on('winner', (m) => {
  show('#results', false);
  const meW = m.ids.includes(S.selfId);
  $('#win-title').textContent = meW ? 'KAMU JUARA! 👑' : m.ids.length ? 'JUARA!' : 'Tidak ada juara';
  $('#win-names').textContent = m.ids.map(nameOf).join(', ');
  show('#winner', true);
  confetti();
  if (meW) sfx.win(); else sfx.qualify();
  game.controls = false;
});
net.on('tile', (m) => { if (game.level?.key === 'final') game.level.setTile(m.i, m.at); });
net.on('emote', (m) => game.emote(m.id === S.selfId ? 'self' : m.id, m.e));
net.on('s', (m) => game.pushSnapshot(m.st, m.p));
net.on('error', (m) => { toast(m.msg); sfx.elim(); });
net.on('left', () => {});

function confetti() {
  const c = $('#confetti');
  c.innerHTML = '';
  for (let i = 0; i < 80; i++) {
    const d = el('div', 'cf');
    d.style.left = `${Math.random() * 100}%`;
    d.style.background = COLORS[i % 6];
    d.style.animationDuration = `${2 + Math.random() * 3}s`;
    d.style.animationDelay = `${Math.random() * 1.5}s`;
    c.append(d);
  }
}

screens('menu');
net.connect();
if (location.search.includes('debug')) window.__rr = { game, S, net };
