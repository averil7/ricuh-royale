// Koneksi WebSocket ke server + sinkronisasi jam.
export class Net {
  constructor() {
    this.ws = null;
    this.handlers = {};
    this.offset = 0; // serverTime - Date.now()
    this.bestRtt = Infinity;
    this.rtt = 0;
    this.open = false;
    this.retry = 0;
  }
  on(t, fn) { this.handlers[t] = fn; }
  emit(t, m) { const h = this.handlers[t]; if (h) h(m); }
  now() { return Date.now() + this.offset; }

  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.open = true; this.retry = 0; this.bestRtt = Infinity;
      this.emit('open');
      for (let i = 0; i < 4; i++) setTimeout(() => this.ping(), i * 250);
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pong') {
        const now = Date.now();
        const rtt = now - m.c;
        this.rtt = rtt;
        if (rtt <= this.bestRtt * 1.3 || rtt < 60) {
          this.bestRtt = Math.min(this.bestRtt, rtt);
          const off = m.s - (m.c + rtt / 2);
          this.offset = this.offset === 0 ? off : this.offset * 0.7 + off * 0.3;
        }
        return;
      }
      if (m.t === 'welcome' && this.offset === 0) this.offset = m.st - Date.now();
      this.emit(m.t, m);
    };
    ws.onclose = () => {
      const was = this.open;
      this.open = false;
      this.emit('close', { was });
      this.retry++;
      setTimeout(() => this.connect(), Math.min(8000, 1000 * this.retry));
    };
    ws.onerror = () => {};
    if (!this.pinger) this.pinger = setInterval(() => this.ping(), 2500);
  }
  ping() { this.send({ t: 'ping', c: Date.now() }); }
  send(m) { if (this.open && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
}
