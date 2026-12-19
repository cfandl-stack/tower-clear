// Klangsynthese ohne Dateien: mehrschichtige Geräusche (Knall, Körper, Wumms, Nachhall)
// mit einem erzeugten Raumhall. Zeitlupe senkt Tonhöhe und dämpft die Höhen.
let ctx = null, master = null, lowpass = null, verb = null, verbIn = null, white = null, brown = null;
let pitch = 1;

function makeImpulse(c, secs, decay) {
  const len = Math.floor(c.sampleRate * secs);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp += 0.35 * ((Math.random() * 2 - 1) - lp); // etwas dumpfer als weißes Rauschen
      // frühe Reflexionen + exponentieller Ausklang
      const early = i < c.sampleRate * 0.03 && Math.random() < 0.004 ? (Math.random() * 2 - 1) * 2 : 0;
      d[i] = (lp + early) * Math.pow(1 - t, decay);
    }
  }
  return buf;
}

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.002; comp.release.value = 0.2;
    lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass'; lowpass.frequency.value = 20000;
    master = ctx.createGain(); master.gain.value = 0.5;
    master.connect(lowpass).connect(comp).connect(ctx.destination);
    verb = ctx.createConvolver(); verb.buffer = makeImpulse(ctx, 1.3, 3.2);
    verbIn = ctx.createGain(); verbIn.gain.value = 0.55;
    verbIn.connect(verb).connect(master);
    // Rauschpuffer
    const n = ctx.sampleRate * 2;
    white = ctx.createBuffer(1, n, ctx.sampleRate);
    brown = ctx.createBuffer(1, n, ctx.sampleRate);
    const w = white.getChannelData(0), b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5;
    }
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlockAudio() { try { ac(); } catch (e) { /* ignorieren */ } }

let lastK = -1;
export function setSlowmo(k) {
  k = Math.max(0, Math.min(1, k));
  pitch = 1 - 0.45 * k;
  if (!ctx || Math.abs(k - lastK) < 0.01) return;
  lastK = k;
  lowpass.frequency.setTargetAtTime(20000 * Math.pow(0.08, k), ctx.currentTime, 0.05);
}

// Ausgang mit Hall-Anteil
function out(node, wet) {
  node.connect(master);
  if (wet > 0) { const s = ctx.createGain(); s.gain.value = wet; node.connect(s).connect(verbIn); }
}

// Gefiltertes Rauschen mit Hüllkurve (Anschlag + exponentieller Ausklang)
function nz({ dur = 0.15, freq = 1200, to = null, type = 'bandpass', q = 0.8, vol = 0.5, atk = 0.001, tau = null, delay = 0, wet = 0.2, src = 'white', pan = 0 } = {}) {
  const c = ctx, t = c.currentTime + delay;
  dur /= pitch;
  const s = c.createBufferSource(); s.buffer = src === 'brown' ? brown : white;
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = Math.min(18000, freq * pitch); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(Math.min(18000, to * pitch), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + atk);
  g.gain.setTargetAtTime(0.0001, t + atk, (tau || dur / 4) / pitch);
  let node = s.connect(f).connect(g);
  if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; node = node.connect(p); }
  out(node, wet);
  s.start(t, Math.random() * 1.2); s.stop(t + dur + 0.05);
}

// Tiefer Wumms / Ton mit Tonhöhenabfall
function th({ freq = 120, to = 45, dur = 0.12, type = 'sine', vol = 0.4, delay = 0, wet = 0.1, raw = false } = {}) {
  const c = ctx, t = c.currentTime + delay, pf = raw ? 1 : pitch;
  dur /= pf;
  const o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq * pf, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to * pf, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  out(o.connect(g), wet);
  o.start(t); o.stop(t + dur + 0.05);
}

function safe(fn) {
  return (...a) => { try { if (ctx) fn(...a); } catch (e) { if (window.__sfxDebug) throw e; } };
}

// Schuss: Überschallknall (hoch), Mündungsknall (Körper), Druckwelle (tief), Nachhall
const GUN = {
  pistol:  { crack: 0.7, body: 950, bodyV: 0.9, tau: 0.045, thump: 150, thV: 0.55, tail: 0.25, wet: 0.45 },
  smg:     { crack: 0.5, body: 1300, bodyV: 0.7, tau: 0.03, thump: 170, thV: 0.35, tail: 0.15, wet: 0.35 },
  rifle:   { crack: 1.0, body: 1100, bodyV: 0.9, tau: 0.05, thump: 120, thV: 0.6, tail: 0.35, wet: 0.5 },
  shotgun: { crack: 0.6, body: 520, bodyV: 1.0, tau: 0.09, thump: 90, thV: 0.9, tail: 0.5, wet: 0.6 },
  turret:  { crack: 0.35, body: 1600, bodyV: 0.45, tau: 0.025, thump: 200, thV: 0.2, tail: 0.1, wet: 0.3 },
};
function gunshot(w, v) {
  if (w === 'rocket') {
    th({ freq: 90, to: 35, dur: 0.35, vol: 0.8 * v });
    nz({ dur: 0.6, freq: 500, to: 2200, type: 'bandpass', q: 0.7, vol: 0.5 * v, atk: 0.02, tau: 0.25, wet: 0.5 });
    nz({ dur: 0.9, freq: 300, type: 'lowpass', vol: 0.4 * v, tau: 0.35, wet: 0.6, src: 'brown' });
    return;
  }
  const g = GUN[w] || GUN.pistol;
  const far = v * v; // Höhen fallen mit der Entfernung stärker ab
  nz({ dur: 0.04, freq: 2800, type: 'highpass', q: 0.5, vol: g.crack * far, tau: 0.008, wet: 0.15 });
  nz({ dur: 0.25, freq: g.body * (0.92 + Math.random() * 0.16), type: 'bandpass', q: 0.6, vol: g.bodyV * v, tau: g.tau, wet: g.wet });
  th({ freq: g.thump, to: 40, dur: 0.14, vol: g.thV * v });
  nz({ dur: 0.9, freq: 900, type: 'lowpass', vol: g.tail * v, atk: 0.005, tau: 0.22, wet: 0.8, src: 'brown' });
}

export const sfx = {
  shot: safe((w, v = 1) => gunshot(w, v)),
  enemyShot: safe((v = 1) => gunshot('pistol', v * 0.65)),
  // Kugel trifft Körper
  hit: safe(() => { nz({ dur: 0.08, freq: 700, type: 'lowpass', vol: 0.45, tau: 0.02, wet: 0.05 }); th({ freq: 95, to: 50, dur: 0.07, vol: 0.25 }); }),
  // Gegner geht zu Boden
  kill: safe(() => {
    nz({ dur: 0.3, freq: 260, type: 'lowpass', vol: 0.6, tau: 0.06, delay: 0.08, wet: 0.25, src: 'brown' });
    th({ freq: 70, to: 40, dur: 0.15, vol: 0.35, delay: 0.08 });
    nz({ dur: 0.25, freq: 2500, type: 'bandpass', q: 0.6, vol: 0.12, tau: 0.08, delay: 0.02, wet: 0.1 }); // Kleidung
  }),
  boom: safe((v = 1) => {
    nz({ dur: 0.05, freq: 1800, type: 'highpass', vol: 0.7 * v * v, tau: 0.015, wet: 0.2 });
    nz({ dur: 1.8, freq: 380, type: 'lowpass', q: 0.4, vol: 1.2 * v, atk: 0.004, tau: 0.45, wet: 0.7, src: 'brown' });
    th({ freq: 65, to: 22, dur: 0.9, vol: 0.9 * v });
    for (let i = 0; i < 5; i++) nz({ dur: 0.12, freq: 1500 + Math.random() * 2500, vol: 0.12 * v, tau: 0.03, delay: 0.15 + Math.random() * 0.5, wet: 0.4 }); // Trümmer
  }),
  // Nahkampftreffer: k 0 leicht, 1 mittel, 2 schwer
  punch: safe((k = 1, v = 1) => {
    const big = k >= 2;
    th({ freq: big ? 95 : 120, to: 40, dur: big ? 0.2 : 0.11, vol: (big ? 0.9 : 0.6) * v, wet: big ? 0.3 : 0.08 });
    nz({ dur: 0.1, freq: 900, type: 'lowpass', vol: 0.8 * v, tau: 0.025, wet: 0.12 });
    nz({ dur: 0.03, freq: 3200, type: 'highpass', vol: 0.35 * v, tau: 0.006, wet: 0.05 });
    if (big) nz({ dur: 1.0, freq: 220, type: 'lowpass', vol: 0.5 * v, tau: 0.3, wet: 0.7, src: 'brown' });
  }),
  // Luftzug eines Schlags oder Tritts
  swing: safe((i = 0) => {
    const d = [0.13, 0.13, 0.17, 0.28, 0.24][i] || 0.15;
    nz({ dur: d * 1.6, freq: 500, to: i === 3 ? 900 : 1500, type: 'bandpass', q: 1.1, vol: 0.32 + i * 0.04, atk: d * 0.5, tau: d * 0.35, wet: 0.05 });
  }),
  hurt: safe(() => { th({ freq: 85, to: 45, dur: 0.12, vol: 0.55 }); nz({ dur: 0.1, freq: 600, type: 'lowpass', vol: 0.5, tau: 0.03, wet: 0.05 }); }),
  pickup: safe(() => {
    nz({ dur: 0.04, freq: 2600, type: 'bandpass', q: 4, vol: 0.35, tau: 0.01, wet: 0.15 });
    nz({ dur: 0.05, freq: 1700, type: 'bandpass', q: 5, vol: 0.3, tau: 0.012, delay: 0.07, wet: 0.15 });
  }),
  ability: safe(() => { nz({ dur: 0.5, freq: 300, to: 1400, type: 'bandpass', q: 2, vol: 0.3, atk: 0.05, tau: 0.15, wet: 0.3 }); th({ freq: 70, to: 110, dur: 0.4, vol: 0.25 }); }),
  click: safe(() => nz({ dur: 0.02, freq: 3500, type: 'bandpass', q: 3, vol: 0.3, tau: 0.004, wet: 0.05 })),
  dodge: safe(() => { nz({ dur: 0.3, freq: 1100, to: 300, type: 'bandpass', q: 0.9, vol: 0.38, atk: 0.03, tau: 0.08, wet: 0.05 }); }),
  jump: safe(() => { nz({ dur: 0.06, freq: 350, type: 'lowpass', vol: 0.35, tau: 0.02, wet: 0.05 }); nz({ dur: 0.15, freq: 2200, type: 'bandpass', q: 0.8, vol: 0.08, tau: 0.04 }); }),
  flip: safe(() => { nz({ dur: 0.45, freq: 400, to: 1300, type: 'bandpass', q: 1.2, vol: 0.28, atk: 0.12, tau: 0.12, wet: 0.05 }); }),
  land: safe((hard) => {
    nz({ dur: hard ? 0.2 : 0.08, freq: hard ? 220 : 320, type: 'lowpass', vol: hard ? 0.8 : 0.35, tau: hard ? 0.05 : 0.02, wet: hard ? 0.25 : 0.05, src: 'brown' });
    nz({ dur: 0.08, freq: 2500, type: 'bandpass', q: 0.7, vol: hard ? 0.15 : 0.07, tau: 0.02 });
    if (hard) th({ freq: 80, to: 40, dur: 0.15, vol: 0.4 });
  }),
  step: safe((v = 1) => {
    nz({ dur: 0.05, freq: 280 + Math.random() * 120, type: 'lowpass', vol: 0.14 * v, tau: 0.015, wet: 0.08, src: 'brown' });
    nz({ dur: 0.04, freq: 2600 + Math.random() * 800, type: 'bandpass', q: 0.8, vol: 0.03 * v, tau: 0.01 });
  }),
  slide: safe(() => { nz({ dur: 0.7, freq: 1400, to: 500, type: 'bandpass', q: 0.6, vol: 0.22, atk: 0.02, tau: 0.25, wet: 0.05 }); }),
  wallrun: safe(() => { for (let i = 0; i < 3; i++) nz({ dur: 0.05, freq: 300, type: 'lowpass', vol: 0.22, tau: 0.015, delay: i * 0.1, wet: 0.1, src: 'brown' }); }),
  // Kugel fliegt knapp vorbei
  nearMiss: safe(() => { nz({ dur: 0.18, freq: 4200, to: 1400, type: 'bandpass', q: 6, vol: 0.4, atk: 0.04, tau: 0.04, wet: 0.1, pan: Math.random() < 0.5 ? -0.6 : 0.6 }); }),
  btOn: safe(() => {
    th({ freq: 120, to: 35, dur: 1.0, vol: 0.5, raw: true, wet: 0.3 });
    nz({ dur: 1.0, freq: 1800, to: 200, type: 'lowpass', vol: 0.35, atk: 0.05, tau: 0.35, wet: 0.5, src: 'brown' });
  }),
  btOff: safe(() => { nz({ dur: 0.5, freq: 200, to: 2200, type: 'lowpass', vol: 0.3, atk: 0.3, tau: 0.08, wet: 0.3, src: 'brown' }); }),
  revive: safe(() => { [660, 880].forEach((f, i) => th({ freq: f, to: f, dur: 0.18, vol: 0.12, delay: i * 0.12, wet: 0.3 })); }),
  down: safe(() => { th({ freq: 70, to: 35, dur: 0.4, vol: 0.6 }); nz({ dur: 0.4, freq: 300, type: 'lowpass', vol: 0.5, tau: 0.1, wet: 0.3, src: 'brown' }); }),
  floor: safe(() => { [523, 659, 784].forEach((f, i) => th({ freq: f, to: f, dur: 0.35, vol: 0.09, delay: i * 0.14, wet: 0.4 })); }),
  win: safe(() => { [523, 659, 784, 1046].forEach((f, i) => th({ freq: f, to: f, dur: 0.5, vol: 0.12, delay: i * 0.18, wet: 0.5 })); }),
  menu: safe(() => nz({ dur: 0.02, freq: 2400, type: 'bandpass', q: 2, vol: 0.12, tau: 0.005 })),
};
