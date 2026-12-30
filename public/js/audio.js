// Efek suara sintetis (WebAudio) - tanpa file audio, jadi sangat ringan.
let ctx = null;
let master = null;
export const audio = { enabled: localStorage.getItem('rr_sound') !== '0' };

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
addEventListener('pointerdown', () => ac(), { once: true });
addEventListener('keydown', () => ac(), { once: true });

function tone(f1, f2, dur, type = 'sine', vol = 0.5, delay = 0) {
  if (!audio.enabled) return;
  const c = ac();
  if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  jump: () => tone(300, 620, 0.16, 'square', 0.18),
  dive: () => tone(500, 180, 0.22, 'sawtooth', 0.15),
  land: () => tone(140, 70, 0.08, 'sine', 0.25),
  bump: () => { tone(220, 60, 0.25, 'square', 0.25); tone(900, 300, 0.12, 'triangle', 0.15); },
  click: () => tone(700, 900, 0.06, 'triangle', 0.2),
  beep: () => tone(520, 520, 0.18, 'square', 0.2),
  go: () => { tone(780, 780, 0.12, 'square', 0.22); tone(1040, 1040, 0.3, 'square', 0.22, 0.12); },
  qualify: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.3, i * 0.11)),
  elim: () => [400, 300, 200].forEach((f, i) => tone(f, f * 0.9, 0.25, 'sawtooth', 0.18, i * 0.18)),
  win: () => [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.3, i * 0.12)),
  pop: () => tone(900, 1300, 0.08, 'sine', 0.2),
  tile: () => tone(1200, 400, 0.12, 'triangle', 0.08),
};
