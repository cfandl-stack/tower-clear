const DZ = 0.18;
function deadzone(x, y) {
  const m = Math.hypot(x, y);
  if (m < DZ) return [0, 0];
  const s = Math.min(1, (m - DZ) / (1 - DZ)) / m;
  return [x * s, y * s];
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouse = new Set();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
    this.usingGamepad = false;
    this.lockEnabled = false;
    this.sensitivity = 1;
    this.cur = {}; this.prev = {};
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      this.usingGamepad = false;
      if (this.lockEnabled && ['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.clear(); });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) { this.mdx += e.movementX; this.mdy += e.movementY; this.usingGamepad = false; }
    });
    canvas.addEventListener('auxclick', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 1) e.preventDefault();
      if (this.lockEnabled && document.pointerLockElement !== canvas) { try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (err) { /* ignorieren */ } }
      this.mouse.add(e.button);
    });
    addEventListener('mouseup', (e) => this.mouse.delete(e.button));
    addEventListener('wheel', (e) => { if (this.lockEnabled) this.wheel += Math.sign(e.deltaY); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  poll(dt) {
    const s = {
      moveX: 0, moveY: 0, lookX: 0, lookY: 0,
      fire: false, aim: false, a1: false, a2: false, interact: false, swap: false, jump: false, dash: false, melee: false, focus: false, pause: false,
      up: false, down: false, left: false, right: false, confirm: false, back: false,
    };
    const k = this.keys;
    if (k.has('KeyW')) s.moveY += 1;
    if (k.has('KeyS')) s.moveY -= 1;
    if (k.has('KeyD')) s.moveX += 1;
    if (k.has('KeyA')) s.moveX -= 1;
    s.lookX = this.mdx * 0.0024 * this.sensitivity;
    s.lookY = this.mdy * 0.0024 * this.sensitivity;
    this.mdx = this.mdy = 0;
    s.fire = this.mouse.has(0);
    s.aim = this.mouse.has(2);
    s.a1 = k.has('KeyE'); s.a2 = k.has('KeyQ');
    s.interact = k.has('KeyF');
    s.swap = k.has('KeyR') || this.wheel !== 0; this.wheel = 0;
    s.jump = k.has('Space'); s.dash = k.has('ShiftLeft') || k.has('ShiftRight');
    s.melee = k.has('KeyV') || this.mouse.has(3) || this.mouse.has(4);
    s.focus = k.has('KeyC') || this.mouse.has(1);
    s.pause = k.has('Escape') || k.has('KeyP');
    s.up = k.has('ArrowUp'); s.down = k.has('ArrowDown'); s.left = k.has('ArrowLeft'); s.right = k.has('ArrowRight');
    s.back = k.has('Escape');

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (gp) {
      const b = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
      const v = (i) => (gp.buttons[i] ? gp.buttons[i].value : 0);
      const [lx, ly] = deadzone(gp.axes[0] || 0, gp.axes[1] || 0);
      const [rx, ry] = deadzone(gp.axes[2] || 0, gp.axes[3] || 0);
      if (lx || ly || rx || ry || gp.buttons.some((x) => x.pressed)) this.usingGamepad = true;
      s.moveX += lx; s.moveY -= ly;
      const rm = Math.hypot(rx, ry);
      const curve = rm > 0 ? Math.pow(rm, 1.7) / rm : 0;
      s.lookX += rx * curve * dt * 3.4 * this.sensitivity;
      s.lookY += ry * curve * dt * 2.2 * this.sensitivity;
      s.fire ||= v(7) > 0.3; s.aim ||= v(6) > 0.3;
      s.a1 ||= b(5); s.a2 ||= b(4);
      s.interact ||= b(2); s.swap ||= b(3);
      s.jump ||= b(0); s.dash ||= b(1);
      s.melee ||= b(11); s.focus ||= b(10);
      s.pause ||= b(9);
      s.up ||= b(12) || ly < -0.6; s.down ||= b(13) || ly > 0.6;
      s.left ||= b(14) || lx < -0.6; s.right ||= b(15) || lx > 0.6;
      s.confirm ||= b(0); s.back ||= b(1);
    }
    const ml = Math.hypot(s.moveX, s.moveY);
    if (ml > 1) { s.moveX /= ml; s.moveY /= ml; }
    this.prev = this.cur;
    this.cur = s;
    return s;
  }

  pressed(name) { return !!this.cur[name] && !this.prev[name]; }
}
