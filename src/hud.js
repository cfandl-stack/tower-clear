import { WEAPONS, THEMES, themeFor, TOP_FLOOR, BUTTONS } from './config.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {};
    for (const id of ['hud', 'hud-floor', 'hud-enemies', 'hud-boss', 'hud-boss-fill', 'hud-partner', 'hud-partner-name', 'hud-partner-hp',
      'hud-partner-status', 'crosshair', 'hitmarker', 'prompt', 'revive-bar', 'revive-fill', 'hud-class', 'hud-hp', 'hud-hp-text', 'hud-armor',
      'ab1', 'ab2', 'hud-weapon', 'hud-ammo', 'hud-slots', 'downed-overlay', 'downed-text', 'damage-vignette', 'speedlines', 'toast', 'transition', 'tr-title', 'tr-sub',
      'hud-focus', 'hud-focus-bar', 'hud-focus-key']) {
      this.el[id] = $(id);
    }
    this.cache = new Map();
    this.toastT = 0; this.hitT = 0; this.dmgT = 0; this.trT = 0;
  }

  show(v) { this.el.hud.classList.toggle('hidden', !v); }

  text(id, t) {
    if (this.cache.get(id) === t) return;
    this.cache.set(id, t);
    this.el[id].textContent = t;
  }
  html(id, t) {
    if (this.cache.get(id + '#h') === t) return;
    this.cache.set(id + '#h', t);
    this.el[id].innerHTML = t;
  }
  width(id, frac) {
    const v = Math.round(Math.max(0, Math.min(1, frac)) * 1000) / 10 + '%';
    if (this.cache.get(id + '#w') === v) return;
    this.cache.set(id + '#w', v);
    this.el[id].style.width = v;
  }
  toggle(id, cls, on) { this.el[id].classList.toggle(cls, on); }

  toast(msg, dur = 2.5) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    this.toastT = dur;
  }
  hit(kill) {
    this.el.hitmarker.classList.add('show');
    this.el.hitmarker.classList.toggle('kill', !!kill);
    this.hitT = 0.12;
  }
  damage() {
    this.el['damage-vignette'].classList.add('show');
    this.dmgT = 0.15;
  }
  transition(floor) {
    const th = THEMES[themeFor(floor)];
    this.el['tr-title'].textContent = floor === 0 ? 'LOBBY' : `STOCKWERK ${floor}`;
    this.el['tr-sub'].textContent = floor === TOP_FLOOR ? 'Ihr wacht im System auf. Keine Waffen. Nur ein Weg: nach unten.'
      : floor === 0 ? 'Der Administrator wartet. Zeit, ihn zu löschen.' : th.name;
    this.el.transition.classList.remove('hidden');
    this.trT = floor === TOP_FLOOR ? 3.5 : 2;
  }

  tick(dt) {
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) this.el.toast.classList.remove('show'); }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) this.el.hitmarker.classList.remove('show'); }
    if (this.dmgT > 0) { this.dmgT -= dt; if (this.dmgT <= 0) this.el['damage-vignette'].classList.remove('show'); }
    if (this.trT > 0) { this.trT -= dt; if (this.trT <= 0) this.el.transition.classList.add('hidden'); }
  }

  update(g, dt) {
    this.tick(dt);
    const p = g.local;
    const btn = g.input.usingGamepad ? BUTTONS.pad : BUTTONS.key;
    this.text('hud-floor', g.floor === 0 ? 'LOBBY' : `STOCKWERK ${g.floor}`);
    this.text('hud-enemies', g.exitOpen ? (g.floor === 0 ? 'Ausgang offen ▶' : 'Exit offen ▼') : `Gegner: ${g.enemiesLeft}`);
    this.toggle('hud-enemies', 'open', g.exitOpen);
    this.text('hud-class', `${p.cls.name}${p.armor > 0 ? ' 🛡' : ''}`);
    this.width('hud-hp', p.hp / p.maxHp);
    this.text('hud-hp-text', `${Math.ceil(p.hp)} / ${p.maxHp}`);
    this.width('hud-armor', p.armor / 100);
    const abs = [['ab1', p.cd1, p.cls.a1, btn.a1], ['ab2', p.cd2, p.cls.a2, btn.a2]];
    for (const [id, cd, a, key] of abs) {
      const el = this.el[id];
      const kEl = el.children[0], nEl = el.children[1], cEl = el.children[2];
      if (kEl.textContent !== key) kEl.textContent = key;
      if (nEl.textContent !== a.name) nEl.textContent = a.name;
      cEl.style.width = Math.max(0, cd / a.cd) * 100 + '%';
      el.classList.toggle('ready', cd <= 0);
    }
    const w = p.weapon;
    this.text('hud-weapon', w.name);
    const ammo = w.melee ? '∞' : String(p.ammo[w.id] || 0);
    this.text('hud-ammo', ammo);
    this.toggle('hud-ammo', 'empty', !w.melee && !(p.ammo[w.id] > 0));
    this.html('hud-slots', p.weapons.map((id, i) => `<span class="${i === p.cur ? 'active' : ''}">${WEAPONS[id].name}</span>`).join('') + `<span>${btn.swap}: wechseln</span>`);
    this.toggle('crosshair', 'aim', p.aiming);
    this.toggle('speedlines', 'show', p.dashT > 0 || p.slideT > 0 || this.trT > 0);
    this.width('hud-focus', p.focus / 100);
    if (this.el['hud-focus-key'].textContent !== btn.focus) this.el['hud-focus-key'].textContent = btn.focus;
    this.toggle('hud-focus-bar', 'ready', p.focus >= 25 && !g.bt.local);
    this.toggle('hud-focus-bar', 'active', g.bt.local || g.bt.partner);
    this.toggle('hud', 'bt', g.btAmount > 0.3);
    this.el.crosshair.classList.toggle('hidden', p.downed || p.dead);

    // Partner
    const q = g.partner;
    this.el['hud-partner'].classList.toggle('hidden', !q);
    if (q) {
      this.text('hud-partner-name', `P${q.id + 1} ${q.cls.name}`);
      this.width('hud-partner-hp', q.hp / q.maxHp);
      this.text('hud-partner-status', q.dead ? 'Ausgeschieden (bis zum nächsten Stockwerk)' : q.downed ? `OFFLINE! Neu starten! (${q.bleed}s)` : g.net && !g.net.connected ? 'Verbindung weg' : '');
    }
    // Boss
    this.el['hud-boss'].classList.toggle('hidden', g.bossFrac == null);
    if (g.bossFrac != null) this.width('hud-boss-fill', g.bossFrac);

    // Prompt / Revive
    this.el.prompt.classList.toggle('hidden', !g.prompt);
    if (g.prompt) this.text('prompt', g.prompt);
    this.el['revive-bar'].classList.toggle('hidden', !(g.reviveProg > 0));
    if (g.reviveProg > 0) this.width('revive-fill', g.reviveProg);

    // Am Boden
    this.el['downed-overlay'].classList.toggle('hidden', !(p.downed || p.dead));
    if (p.downed) this.text('downed-text', q && !q.dead ? `Dein Partner kann dich neu starten! Noch ${Math.ceil(p.bleed)} s` : 'Alle offline...');
    else if (p.dead) this.text('downed-text', 'Ausgeschieden – du kommst im nächsten Stockwerk zurück.');
  }
}
