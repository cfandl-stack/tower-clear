let ctx = null, master = null, noiseBuf = null;

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlockAudio() { try { ac(); } catch (e) { /* ignorieren */ } }

function getNoise() {
  const c = ac();
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function noise({ dur = 0.15, freq = 1200, q = 1, vol = 0.5, type = 'bandpass', delay = 0 } = {}) {
  const c = ac();
  const t = c.currentTime + delay;
  const src = c.createBufferSource(); src.buffer = getNoise();
  const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
}

function tone({ freq = 440, to = null, dur = 0.1, type = 'square', vol = 0.2, delay = 0 } = {}) {
  const c = ac();
  const t = c.currentTime + delay;
  const o = c.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

function safe(fn) {
  return (...a) => { try { if (ctx) fn(...a); } catch (e) { /* ignorieren */ } };
}

export const sfx = {
  shot: safe((w, v = 1) => {
    switch (w) {
      case 'pistol': noise({ dur: 0.12, freq: 1800, vol: 0.45 * v }); tone({ freq: 200, to: 60, dur: 0.08, vol: 0.12 * v }); break;
      case 'smg': noise({ dur: 0.07, freq: 2200, vol: 0.32 * v }); break;
      case 'shotgun': noise({ dur: 0.28, freq: 800, vol: 0.7 * v }); tone({ freq: 120, to: 40, dur: 0.16, vol: 0.2 * v }); break;
      case 'rifle': noise({ dur: 0.1, freq: 1400, vol: 0.45 * v }); tone({ freq: 160, to: 50, dur: 0.06, vol: 0.1 * v }); break;
      case 'rocket': noise({ dur: 0.45, freq: 500, type: 'lowpass', vol: 0.6 * v }); break;
      case 'turret': noise({ dur: 0.05, freq: 3000, vol: 0.18 * v }); break;
      default: noise({ dur: 0.1, freq: 1500, vol: 0.3 * v });
    }
  }),
  enemyShot: safe((v = 1) => { noise({ dur: 0.08, freq: 1100, vol: 0.18 * v }); tone({ freq: 700, to: 300, dur: 0.08, vol: 0.05 * v }); }),
  hit: safe(() => tone({ freq: 950, to: 600, dur: 0.05, vol: 0.07 })),
  kill: safe(() => { tone({ freq: 500, to: 1200, dur: 0.12, type: 'triangle', vol: 0.15 }); }),
  boom: safe((v = 1) => { noise({ dur: 0.8, freq: 260, type: 'lowpass', vol: 0.9 * v }); tone({ freq: 90, to: 30, dur: 0.5, type: 'sine', vol: 0.5 * v }); }),
  punch: safe(() => noise({ dur: 0.12, freq: 380, type: 'lowpass', vol: 0.7 })),
  hurt: safe(() => tone({ freq: 300, to: 110, dur: 0.2, type: 'sawtooth', vol: 0.18 })),
  pickup: safe(() => { tone({ freq: 660, dur: 0.07, type: 'triangle', vol: 0.2 }); tone({ freq: 990, dur: 0.1, type: 'triangle', vol: 0.2, delay: 0.07 }); }),
  ability: safe(() => tone({ freq: 200, to: 800, dur: 0.25, type: 'sawtooth', vol: 0.12 })),
  click: safe(() => tone({ freq: 1200, dur: 0.03, vol: 0.05 })),
  dodge: safe(() => noise({ dur: 0.18, freq: 2500, type: 'highpass', vol: 0.15 })),
  revive: safe(() => { [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.12, type: 'triangle', vol: 0.18, delay: i * 0.08 })); }),
  down: safe(() => { tone({ freq: 400, to: 80, dur: 0.6, type: 'sawtooth', vol: 0.2 }); }),
  floor: safe(() => { [392, 523, 659].forEach((f, i) => tone({ freq: f, dur: 0.18, type: 'square', vol: 0.1, delay: i * 0.12 })); }),
  win: safe(() => { [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.2, type: 'square', vol: 0.12, delay: i * 0.15 })); }),
  menu: safe(() => tone({ freq: 800, dur: 0.04, type: 'triangle', vol: 0.08 })),
};
