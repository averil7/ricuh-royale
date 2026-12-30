// Input keyboard, mouse (pointer lock / drag) dan layar sentuh (joystick virtual).
export const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;

export class Input {
  constructor(canvas, touchLayer) {
    this.keys = new Set();
    this.jump = false; this.dive = false;
    this.camDX = 0; this.camDY = 0;
    this.joy = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.camTouch = null;
    this.drag = null;
    this.emote = -1;
    this.enabled = true;
    this.canvas = canvas;
    this.onCanvasClick = null;

    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') { if (!e.repeat) this.jump = true; e.preventDefault(); }
      if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') && !e.repeat) this.dive = true;
      if (/^Digit[1-4]$/.test(e.code) && !e.repeat) this.emote = Number(e.code.slice(5)) - 1;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement === canvas) { if (e.button === 0) this.dive = true; return; }
      this.drag = { x: e.clientX, y: e.clientY, moved: 0 };
    });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) { this.camDX += e.movementX; this.camDY += e.movementY; return; }
      if (this.drag) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        this.drag.x = e.clientX; this.drag.y = e.clientY; this.drag.moved += Math.abs(dx) + Math.abs(dy);
        this.camDX += dx * 1.5; this.camDY += dy * 1.5;
      }
    });
    addEventListener('mouseup', () => {
      if (this.drag && this.drag.moved < 6 && this.onCanvasClick) this.onCanvasClick();
      this.drag = null;
    });
    canvas.addEventListener('wheel', (e) => { this.zoom = (this.zoom || 0) + Math.sign(e.deltaY); }, { passive: true });

    // sentuh
    if (touchLayer) {
      const jb = touchLayer.querySelector('#joy-base'), jk = touchLayer.querySelector('#joy-knob');
      const pad = touchLayer.querySelector('#touch-pad');
      pad.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (e.clientX < innerWidth * 0.45 && this.joy.id === null) {
          this.joy.id = e.pointerId; this.joy.ox = e.clientX; this.joy.oy = e.clientY;
          jb.style.display = 'block';
          jb.style.left = `${e.clientX}px`; jb.style.top = `${e.clientY}px`;
          jk.style.transform = 'translate(-50%,-50%)';
        } else if (this.camTouch === null) {
          this.camTouch = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }
        pad.setPointerCapture(e.pointerId);
      });
      pad.addEventListener('pointermove', (e) => {
        if (e.pointerId === this.joy.id) {
          let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
          const d = Math.hypot(dx, dy), R = 55;
          if (d > R) { dx *= R / d; dy *= R / d; }
          this.joy.x = dx / R; this.joy.y = dy / R;
          jk.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        } else if (this.camTouch && e.pointerId === this.camTouch.id) {
          this.camDX += (e.clientX - this.camTouch.x) * 2.2;
          this.camDY += (e.clientY - this.camTouch.y) * 2.2;
          this.camTouch.x = e.clientX; this.camTouch.y = e.clientY;
        }
      });
      const end = (e) => {
        if (e.pointerId === this.joy.id) { this.joy.id = null; this.joy.x = this.joy.y = 0; jb.style.display = 'none'; }
        if (this.camTouch && e.pointerId === this.camTouch.id) this.camTouch = null;
      };
      pad.addEventListener('pointerup', end);
      pad.addEventListener('pointercancel', end);
      const btn = (id, fn) => touchLayer.querySelector(id).addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
      btn('#btn-jump', () => { this.jump = true; });
      btn('#btn-dive', () => { this.dive = true; });
    }
  }

  // arah gerak lokal: x = kanan, y = maju
  move() {
    const k = this.keys;
    let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (this.joy.id !== null) { x = this.joy.x; y = -this.joy.y; }
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  consume() {
    const r = { jump: this.jump, dive: this.dive, camDX: this.camDX, camDY: this.camDY, emote: this.emote, zoom: this.zoom || 0 };
    this.jump = this.dive = false; this.camDX = this.camDY = 0; this.emote = -1; this.zoom = 0;
    return r;
  }
}
