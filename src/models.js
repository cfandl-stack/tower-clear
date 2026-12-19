import * as THREE from 'three';

// ---------- Materialien ----------
// Phong statt PBR: deutlich günstiger auf integrierten Grafikchips, Glanz über Spiegelung der Lichter
const _spec = new THREE.Color();
export function stdMat(color, extra = {}) {
  const { rough = 0.5, metal = 0.1, ...rest } = extra;
  const k = 0.06 + metal * 0.4 + (1 - rough) * 0.25;
  return new THREE.MeshPhongMaterial({
    color, shininess: 6 + Math.pow(1 - rough, 2) * 140, specular: _spec.setRGB(k * 0.85, k, k * 0.9).clone(), ...rest,
  });
}
export const toonMat = stdMat; // alter Name, damit bestehende Aufrufe weiter funktionieren
export function glow(color) { return new THREE.MeshBasicMaterial({ color }); }

export function mesh(geom, color, _outline = 0, mat = null) {
  return new THREE.Mesh(geom, mat || stdMat(color));
}

// ---------- Text-Sprites ----------
export const FONT = '"Barlow Condensed", "Segoe UI", Arial, sans-serif';
export function makeTextSprite(text, { color = '#ffffff', bg = null, size = 1, font = 56, stroke = 'rgba(0,0,0,0.85)' } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `600 ${font}px ${FONT}`;
  const w = Math.ceil(g.measureText(text).width) + 40;
  c.width = w; c.height = font + 36;
  g.font = `600 ${font}px ${FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (bg) {
    g.fillStyle = bg; g.fillRect(4, 4, c.width - 8, c.height - 8);
  } else {
    g.lineWidth = 6; g.strokeStyle = stroke; g.strokeText(text, c.width / 2, c.height / 2 + 2);
  }
  g.fillStyle = color; g.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.scale.set((c.width / c.height) * 0.5 * size, 0.5 * size, 1);
  s.renderOrder = 998;
  return s;
}

// ---------- Figuren ----------
// Koordinaten im Körper (Größe 1): Füße bei y=0, Hüfte bei HIP. Rechts = -x (Figur schaut nach +z).
export const HIP = 0.98;
const UA = 0.29, FA = 0.28;
const RS = -1; // Vorzeichen der rechten Seite
const DOWN = new THREE.Vector3(0, -1, 0);

export function makeHumanoid(o = {}) {
  const { skin = 0xd9a882, torso = 0x15181a, sleeves = null, pants = 0x101214, shoes = 0x060606,
    size = 1, build = 1, shirt = null, tie = null } = o;
  const root = new THREE.Group();
  const spin = new THREE.Group(); spin.position.y = HIP * size; root.add(spin);
  const body = new THREE.Group(); body.scale.setScalar(size); body.position.y = -HIP * size; spin.add(body);
  const mats = [];
  const add = (parent, geom, color, pos, opts) => {
    const mat = color && color.isMaterial ? color : stdMat(color, opts);
    const m = new THREE.Mesh(geom, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    parent.add(m);
    if (!mat.isMeshBasicMaterial && !mats.includes(mat)) mats.push(mat);
    return m;
  };
  const cloth = { rough: 0.55, metal: 0.05 };
  const sw = 0.19 * build;

  // Beine mit Knie
  const legs = [];
  for (const side of [RS, -RS]) {
    const thigh = new THREE.Group(); thigh.position.set(0.095 * side, HIP, 0); body.add(thigh);
    add(thigh, new THREE.CapsuleGeometry(0.072, 0.3, 4, 8), pants, [0, -0.235, 0], cloth);
    const knee = new THREE.Group(); knee.position.y = -0.47; thigh.add(knee);
    add(knee, new THREE.CapsuleGeometry(0.06, 0.32, 4, 8), pants, [0, -0.22, 0], cloth);
    add(knee, new THREE.BoxGeometry(0.11, 0.08, 0.27), shoes, [0, -0.47, 0.05], { rough: 0.15, metal: 0.4 });
    legs.push({ thigh, knee });
  }
  // Becken + Oberkörper (V-Form, schmal)
  add(body, new THREE.CylinderGeometry(0.145, 0.135, 0.18, 12), pants, [0, HIP + 0.03, 0], cloth).scale.z = 0.72;
  add(body, new THREE.CylinderGeometry(sw, 0.135, 0.5, 14), torso, [0, 1.32, 0], cloth).scale.z = 0.6;
  const sh = add(body, new THREE.CapsuleGeometry(0.07, sw * 2 - 0.12, 4, 8), torso, [0, 1.555, 0], cloth);
  sh.rotation.z = Math.PI / 2; sh.scale.z = 0.8;
  if (shirt != null) add(body, new THREE.BoxGeometry(0.1, 0.26, 0.02), shirt, [0, 1.44, 0.108]);
  if (tie != null) add(body, new THREE.BoxGeometry(0.035, 0.24, 0.02), tie, [0, 1.42, 0.12]);
  add(body, new THREE.CylinderGeometry(0.048, 0.054, 0.12, 10), skin, [0, 1.64, 0]);
  // Kopf
  const head = new THREE.Group(); head.position.set(0, 1.78, 0); body.add(head);
  add(head, new THREE.SphereGeometry(0.128, 16, 12), skin, [0, 0, 0], { rough: 0.45 }).scale.set(0.9, 1.12, 1);
  // Arme (zwei Segmente, per IK gesteuert)
  const arms = {};
  for (const side of [RS, -RS]) {
    const up = new THREE.Group(); body.add(up);
    add(up, new THREE.CapsuleGeometry(0.054, UA - 0.06, 4, 8), sleeves ?? torso, [0, -UA / 2, 0], cloth);
    const fo = new THREE.Group(); body.add(fo);
    add(fo, new THREE.CapsuleGeometry(0.046, FA - 0.06, 4, 8), sleeves ?? torso, [0, -FA / 2, 0], cloth);
    const hand = new THREE.Group(); body.add(hand);
    add(hand, new THREE.SphereGeometry(0.05, 8, 6), skin, [0, 0, 0]);
    arms[side] = { up, fo, hand, sh: new THREE.Vector3((sw + 0.015) * side, 1.55, 0), t: new THREE.Vector3(0.25 * side, 0.92, 0.03) };
  }
  const gunR = new THREE.Group(); body.add(gunR);
  const gunL = new THREE.Group(); body.add(gunL);
  const vest = add(body, new THREE.CylinderGeometry(sw + 0.035, 0.165, 0.42, 12), 0x24332b, [0, 1.34, 0], { rough: 0.4, metal: 0.3 });
  vest.scale.z = 0.7; vest.visible = false;
  const h = { root, spin, body, legs, arms, head, gunR, gunL, vest, mats, size, build, walk: 0, gunId: null, add, coat: null, dual: false };
  for (const side of [RS, -RS]) solveArm(h.arms[side], h.arms[side].t, side === RS ? POLE_RUN_R : POLE_RUN_L);
  return h;
}

function addCoat(h, len, color, opts = {}) {
  const top = 0.16 * h.build + 0.02, bot = top + len * 0.28;
  const geo = new THREE.CylinderGeometry(top, bot, len, 20, 1, true, Math.PI * 0.28, Math.PI * 1.44);
  geo.translate(0, -len / 2, 0);
  const mat = stdMat(color, { rough: opts.rough ?? 0.35, metal: opts.metal ?? 0.25, side: THREE.DoubleSide });
  const coat = new THREE.Mesh(geo, mat);
  coat.scale.z = 0.8;
  const pivot = new THREE.Group(); pivot.position.set(0, 1.12, 0); pivot.add(coat);
  h.body.add(pivot); h.mats.push(mat);
  // hoher Kragen
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.13, 0.16, 14, 1, true, Math.PI * 0.45, Math.PI * 1.1), mat);
  col.position.set(0, 1.64, -0.01); col.scale.z = 0.85; h.body.add(col);
  h.coat = pivot;
  return pivot;
}

function shades(h, kind = 'round', color = 0x050505) {
  const lensMat = stdMat(color, { rough: 0.05, metal: 1 });
  if (kind === 'round') {
    for (const s of [-1, 1]) h.add(h.head, new THREE.SphereGeometry(0.027, 10, 8), lensMat, [0.043 * s, 0.018, 0.112]).scale.z = 0.35;
    h.add(h.head, new THREE.BoxGeometry(0.034, 0.006, 0.006), lensMat, [0, 0.024, 0.118]);
  } else if (kind === 'visor') {
    h.add(h.head, new THREE.BoxGeometry(0.2, 0.04, 0.03), lensMat, [0, 0.02, 0.108]);
  } else {
    for (const s of [-1, 1]) h.add(h.head, new THREE.BoxGeometry(0.058, 0.028, 0.012), lensMat, [0.042 * s, 0.02, 0.113]);
    h.add(h.head, new THREE.BoxGeometry(0.18, 0.008, 0.008), lensMat, [0, 0.03, 0.112]);
  }
}

// variant: 0 = Spieler 1, 1 = Spieler 2 (andere Akzentfarbe)
export function makePlayerModel(clsId, variant = 0) {
  if (clsId === 'bollwerk') {
    // Breiter Kerl mit Glatze, winziger runder Sonnenbrille und bodenlangem Mantel
    const accent = variant ? 0xff4fd8 : 0x29e0ff;
    const h = makeHumanoid({ skin: 0x8a5a3c, torso: 0x101010, pants: 0x0c0c0c, size: 1.08, build: 1.25 });
    h.dual = true;
    h.head.children[0].material.shininess = 90; // Glatze glänzt
    shades(h, 'round');
    h.add(h.head, new THREE.BoxGeometry(0.05, 0.05, 0.03), 0x1a0f0a, [0, -0.1, 0.1]); // Kinnbart
    addCoat(h, 0.98, 0x1b1416, { rough: 0.3, metal: 0.35 });
    // Schild-Emitter am linken Unterarm
    const em = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 8, 16), glow(accent));
    em.rotation.x = Math.PI / 2; em.position.y = -0.14; h.arms[-RS].fo.add(em);
    h.add(h.body, new THREE.BoxGeometry(0.05, 0.05, 0.02), glow(accent), [0.12, 1.5, 0.1]); // Abzeichen
    return h;
  }
  // Techniker: Stachelhaare, Visier-Brille, kurzer Mantel, Rucksack mit Antenne
  const accent = variant ? 0xffb02e : 0x7dff5a;
  const h = makeHumanoid({ skin: 0xe3b58f, torso: 0x16181c, pants: 0x111214, size: 1.0, build: 1.0 });
  h.dual = true;
  const hair = stdMat(0x1a1412, { rough: 0.6 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const c = h.add(h.head, new THREE.ConeGeometry(0.035, 0.13, 6), hair, [Math.sin(a) * 0.07, 0.11, Math.cos(a) * 0.06 - 0.01]);
    c.rotation.set(Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7);
  }
  h.add(h.head, new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hair, [0, 0.02, -0.005]).scale.set(0.92, 1.1, 1);
  shades(h, 'visor', 0x0a1a10);
  h.add(h.head, new THREE.BoxGeometry(0.19, 0.006, 0.01), glow(accent), [0, 0.004, 0.124]);
  addCoat(h, 0.55, 0x15171b);
  // Rucksack
  h.add(h.body, new THREE.BoxGeometry(0.24, 0.3, 0.11), 0x22262b, [0, 1.36, -0.16], { rough: 0.4, metal: 0.4 });
  h.add(h.body, new THREE.BoxGeometry(0.14, 0.08, 0.01), glow(accent), [0, 1.42, -0.218]);
  h.add(h.body, new THREE.CylinderGeometry(0.008, 0.008, 0.34, 5), 0x333333, [0.08, 1.66, -0.17]);
  h.add(h.body, new THREE.SphereGeometry(0.025, 8, 6), glow(accent), [0.08, 1.84, -0.17]);
  const cable = h.add(h.body, new THREE.CylinderGeometry(0.012, 0.012, 0.2, 5), 0x111111, [0, 1.58, -0.12]);
  cable.rotation.x = -0.6;
  // Handgelenk-Computer
  const wc = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.04), glow(accent));
  wc.position.set(0, -0.17, 0.035); h.arms[-RS].fo.add(wc);
  return h;
}

export function makeEnemyModel(type) {
  let h;
  switch (type) {
    case 'grunt': // Agent im grauen Anzug
      h = makeHumanoid({ torso: 0x2a2d33, pants: 0x2a2d33, shirt: 0xf2f2f2, tie: 0x0a0a0a, build: 1.05 });
      h.add(h.head, new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), 0x2a1d14, [0, 0.03, -0.01]).scale.set(0.93, 1.05, 1.02);
      shades(h, 'agent');
      h.add(h.head, new THREE.SphereGeometry(0.018, 6, 5), 0xdddddd, [-0.118, -0.01, 0.0]);
      break;
    case 'guard': // SWAT mit Helm und rotem Visier
      h = makeHumanoid({ torso: 0x1a1f26, pants: 0x161a20, build: 1.1 });
      h.add(h.body, new THREE.BoxGeometry(0.4, 0.36, 0.26), 0x262d36, [0, 1.36, 0], { rough: 0.4, metal: 0.4 });
      h.add(h.head, new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 1.8), 0x111317, [0, 0.02, 0], { rough: 0.3, metal: 0.5 });
      h.add(h.head, new THREE.BoxGeometry(0.2, 0.04, 0.03), glow(0xff2a2a), [0, 0.02, 0.118]);
      setGun(h, 'pistol');
      break;
    case 'bomber': { // Virus: glühender, flackernder Körper
      const vm = stdMat(0x140406, { emissive: 0xff1a3c, emissiveIntensity: 0.7, rough: 0.3 });
      h = makeHumanoid({ skin: vm, torso: vm, pants: vm, shoes: vm, size: 0.92 });
      h.fuse = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), glow(0xffee55));
      h.fuse.position.set(0, 1.42, 0.11); h.body.add(h.fuse);
      for (const s of [-1, 1]) h.add(h.head, new THREE.SphereGeometry(0.022, 6, 5), glow(0x66ff99), [0.045 * s, 0.02, 0.112]);
      break;
    }
    case 'brute': // Hüne im schwarzen Anzug
      h = makeHumanoid({ torso: 0x0f0f11, pants: 0x0f0f11, shirt: 0xeeeeee, tie: 0x0a0a0a, size: 1.6, build: 1.5, skin: 0xc68e6a });
      shades(h, 'agent');
      break;
    case 'boss':
    default: // Der Administrator: weißer Anzug, leuchtende Brille
      h = makeHumanoid({ torso: 0xe6e6e2, pants: 0xdcdcd6, shirt: 0x111111, tie: null, size: 2.4, build: 1.2, shoes: 0xeeeeee });
      h.add(h.body, new THREE.BoxGeometry(0.035, 0.24, 0.02), glow(0x00ff66), [0, 1.42, 0.12]);
      h.add(h.head, new THREE.SphereGeometry(0.132, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2.2), 0xf4f4f4, [0, 0.03, -0.01]).scale.set(0.95, 1.05, 1.02);
      for (const s of [-1, 1]) h.add(h.head, new THREE.BoxGeometry(0.058, 0.026, 0.012), glow(0x00ff66), [0.042 * s, 0.02, 0.114]);
      h.add(h.head, new THREE.BoxGeometry(0.06, 0.06, 0.03), 0xf4f4f4, [0, -0.1, 0.1]);
      break;
  }
  return h;
}

// ---------- Waffenhaltung ----------
// m = Position der Waffe (Griff), f = Position der linken Hand. Rechte Hand greift am Griff.
const HOLD = {
  smg:     { m: [-0.1, 1.36, 0.26], f: [-0.03, 1.34, 0.5] },
  shotgun: { m: [-0.1, 1.38, 0.2], f: [-0.02, 1.38, 0.5] },
  rifle:   { m: [-0.1, 1.39, 0.2], f: [-0.02, 1.4, 0.5] },
  rocket:  { m: [-0.2, 1.62, -0.02], f: [-0.14, 1.5, 0.34], g: [-0.2, 1.5, 0.08] },
  pistol:  { m: [-0.15, 1.42, 0.45], f: [-0.08, 1.38, 0.4] },
};

export function setGun(h, id) {
  if (h.gunId === id) return;
  h.gunId = id;
  h.gunR.clear(); h.gunL.clear();
  if (!id || id === 'fists') return;
  h.gunR.add(makeGunModel(id));
  if (id === 'pistol' && h.dual) h.gunL.add(makeGunModel('pistol'));
}

// ---------- IK für Arme ----------
const _D = new THREE.Vector3(), _P = new THREE.Vector3(), _E = new THREE.Vector3(), _T = new THREE.Vector3(), _tmp = new THREE.Vector3();
const POLE_RUN_R = new THREE.Vector3(-0.3, -0.5, -1), POLE_RUN_L = new THREE.Vector3(0.3, -0.5, -1);
const POLE_GUN_R = new THREE.Vector3(-0.9, -1, -0.2), POLE_GUN_L = new THREE.Vector3(0.6, -1, -0.1);
function solveArm(arm, target, pole) {
  _D.subVectors(target, arm.sh);
  const len = Math.min(Math.max(_D.length(), 0.08), UA + FA - 0.002);
  _D.normalize();
  const cosA = (UA * UA + len * len - FA * FA) / (2 * UA * len);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _P.copy(pole).addScaledVector(_D, -pole.dot(_D));
  if (_P.lengthSq() < 1e-6) _P.set(0, -1, 0);
  _P.normalize();
  _E.copy(arm.sh).addScaledVector(_D, UA * cosA).addScaledVector(_P, UA * sinA);
  _T.copy(arm.sh).addScaledVector(_D, len);
  arm.up.position.copy(arm.sh);
  arm.up.quaternion.setFromUnitVectors(DOWN, _tmp.subVectors(_E, arm.sh).normalize());
  arm.fo.position.copy(_E);
  arm.fo.quaternion.setFromUnitVectors(DOWN, _tmp.subVectors(_T, _E).normalize());
  arm.hand.position.copy(_T);
}

const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const _wR = new THREE.Vector3(), _wL = new THREE.Vector3();

// ---------- Nahkampf-Kombo: Posen ----------
const lerp3 = (a, b, e) => [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
const easeOut = (t) => 1 - (1 - t) * (1 - t);
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const G_R = [-0.17, 1.47, 0.2], G_L = [0.17, 1.5, 0.26]; // Deckung
const STANCE = [0.3, 0.3, -0.35, 0.25]; // linker Fuß vorn: Oberschenkel/Knie rechts, links
// m: 0 Gerade links, 1 Gerade rechts, 2 Ellbogen, 3 Drehtritt, 4 Finisher (Doppel-Handballen)
function comboPose({ m, t, hit }) {
  const e = t < hit ? Math.sin((t / hit) * Math.PI / 2) : Math.cos(((t - hit) / (1 - hit)) * Math.PI / 2);
  const o = { rx: 0.12, rz: 0, ry: 0, py: HIP - 0.06, legs: STANCE, wR: G_R, wL: G_L, coat: 0.3 };
  switch (m) {
    case 0: o.wL = lerp3(G_L, [0.05, 1.53, 0.68], e); o.ry = -0.4 * e; break;
    case 1: o.wR = lerp3(G_R, [-0.03, 1.52, 0.7], e); o.ry = 0.55 * e; o.legs = [0.45, 0.35, -0.3, 0.2]; break;
    case 2: {
      const s = t < hit ? t / hit : 1;
      o.ry = -0.7 + 1.6 * easeOut(s);
      o.wR = [0.12, 1.56, 0.16]; o.rz = 0.1; o.coat = 0.5;
      break;
    }
    case 3: {
      o.ry = -easeInOut(t) * Math.PI * 2;
      o.rz = 0.4 * Math.sin(t * Math.PI); o.rx = -0.15;
      const lift = Math.sin(Math.min(1, t * 1.25) * Math.PI);
      o.legs = [-1.6 * lift, 0.1 + (1 - lift) * 0.8, 0.15, 0.3];
      o.wR = [-0.5, 1.3, -0.05]; o.wL = [0.45, 1.4, 0.15];
      o.py = HIP + 0.05 * lift; o.coat = 1.0;
      break;
    }
    case 4: {
      if (t < hit) {
        const s = t / hit;
        o.py = HIP - 0.22 * s; o.rx = -0.05;
        o.wR = lerp3(G_R, [-0.2, 1.05, -0.08], s); o.wL = lerp3(G_L, [0.2, 1.05, -0.08], s);
        o.legs = [0.3 + 0.6 * s, 0.3 + 0.9 * s, -0.2 - 0.6 * s, 0.2 + 0.9 * s];
      } else {
        const s = 1 - (t - hit) / (1 - hit);
        o.py = HIP - 0.12; o.rx = 0.35 * s;
        o.wR = lerp3([-0.18, 1.3, 0.3], [-0.1, 1.38, 0.72], s); o.wL = lerp3([0.18, 1.3, 0.3], [0.1, 1.38, 0.72], s);
        o.legs = [0.7, 0.4, -0.9, 0.9]; o.coat = 0.8;
      }
      break;
    }
  }
  return o;
}

// o: moving, speed, armed, punch, windup, downed, air, vy, slide, dash, wall (-1/0/1), kick, flip (Winkel), flipAxis, firing, combo {m, t, hit}
export function animateHumanoid(h, dt, o = {}) {
  const moving = !!o.moving, air = !!o.air, slide = !!o.slide, dash = !!o.dash, wall = o.wall || 0, downed = !!o.downed;
  const flip = o.flip || 0, flipAxis = o.flipAxis || 'x';
  const k = 1 - Math.exp(-16 * dt), kk = 1 - Math.exp(-30 * dt);
  const L = (obj, key, v, f = k) => { obj[key] += (v - obj[key]) * f; };
  const spd = o.speed || 1;
  if (moving || wall) h.walk += dt * spd * 10;
  const s = moving || wall ? Math.sin(h.walk) : 0;
  const run = moving && !air && !slide && !dash;
  const cb = o.combo && !downed ? comboPose(o.combo) : null;

  // --- Rumpf (Drehpunkt in der Hüfte)
  let rx = 0, rz = 0, py = HIP, bob = 0;
  if (downed) { rx = -Math.PI / 2; py = 0.2; }
  else if (slide) { rx = -0.85; py = 0.5; }
  else if (o.kick) rx = air ? -0.55 : -0.3;
  else if (dash) rx = 0.5;
  else if (wall) { rz = -wall * 0.5; rx = 0.1; }
  else if (run) { rx = Math.min(0.22, 0.06 * spd); bob = Math.abs(s) * 0.06; }
  else if (o.windup) rx = -0.15;
  if (cb) { rx = cb.rx; rz = cb.rz; py = cb.py; bob = 0; }
  if (cb) h.spin.rotation.y = cb.ry;
  else { h.spin.rotation.y = wrap(h.spin.rotation.y); L(h.spin.rotation, 'y', 0, kk); }
  if (flip && flipAxis === 'x') h.spin.rotation.x = rx + flip;
  else { h.spin.rotation.x = wrap(h.spin.rotation.x); L(h.spin.rotation, 'x', rx, kk); }
  if (flip && flipAxis === 'z') h.spin.rotation.z = rz + flip;
  else { h.spin.rotation.z = wrap(h.spin.rotation.z); L(h.spin.rotation, 'z', rz, kk); }
  L(h.spin.position, 'y', (py + bob) * h.size, kk);

  // --- Beine
  let tR = 0, tL = 0, kR = 0.06, kL = 0.06;
  if (downed) { kR = kL = 0.15; }
  else if (slide) { tR = -0.35; kR = 0.1; tL = 0.85; kL = 1.75; }
  else if (o.kick) { tR = -1.6; kR = 0.05; tL = air ? 0.5 : 0.15; kL = air ? 1.3 : 0.3; }
  else if (flip) { tR = tL = -1.5; kR = kL = 2.1; }
  else if (wall) { tR = s - 0.4; tL = -s - 0.4; kR = 0.3 + Math.max(0, s) * 1.4; kL = 0.3 + Math.max(0, -s) * 1.4; }
  else if (air) { const up = (o.vy || 0) > 0; tR = up ? -0.95 : -0.35; kR = up ? 1.5 : 0.5; tL = up ? -0.15 : 0.2; kL = up ? 1.0 : 0.35; }
  else if (dash) { tR = -0.85; kR = 0.45; tL = 0.65; kL = 1.0; }
  else if (moving) {
    const amp = Math.min(1.15, 0.55 + spd * 0.25);
    tR = s * amp; tL = -s * amp; kR = 0.1 + Math.max(0, s) * 1.5; kL = 0.1 + Math.max(0, -s) * 1.5;
  }
  if (cb) [tR, kR, tL, kL] = cb.legs;
  const [lr, ll] = h.legs;
  L(lr.thigh.rotation, 'x', tR, kk); L(lr.knee.rotation, 'x', kR, kk);
  L(ll.thigh.rotation, 'x', tL, kk); L(ll.knee.rotation, 'x', kL, kk);

  // --- Arme
  const armed = o.armed && h.gunId && h.gunId !== 'fists';
  let pR = POLE_RUN_R, pL = POLE_RUN_L;
  h.gunR.visible = h.gunL.visible = armed;
  if (downed) { _wR.set(-0.3, 1.0, 0.25); _wL.set(0.3, 1.0, 0.25); }
  else if (o.windup) { _wR.set(-0.24, 2.05, 0.12); _wL.set(0.24, 2.05, 0.12); }
  else if (armed) {
    const rec = o.firing ? -0.05 : 0;
    if (h.gunId === 'pistol') {
      const hd = HOLD.pistol;
      h.gunR.position.set(hd.m[0], hd.m[1], hd.m[2] + rec);
      _wR.copy(h.gunR.position);
      if (h.dual) { h.gunL.position.set(-hd.m[0], hd.m[1], hd.m[2] + rec * 0.6); _wL.copy(h.gunL.position); }
      else _wL.set(hd.f[0], hd.f[1], hd.f[2] + rec);
    } else {
      const hd = HOLD[h.gunId] || HOLD.rifle;
      h.gunR.position.set(hd.m[0], hd.m[1], hd.m[2] + rec);
      const g = hd.g || hd.m;
      _wR.set(g[0], g[1] - 0.03, g[2] + rec);
      _wL.set(hd.f[0], hd.f[1], hd.f[2] + rec);
    }
    pR = POLE_GUN_R; pL = POLE_GUN_L;
  }
  else if (flip) { _wR.set(-0.13, 1.08, 0.3); _wL.set(0.13, 1.08, 0.3); }
  else if (o.kick) { _wR.set(-0.34, 1.35, -0.2); _wL.set(0.3, 1.45, 0.25); }
  else if (o.punch) { _wR.set(-0.05, 1.5, 0.6); _wL.set(0.14, 1.45, 0.22); }
  else if (dash || slide) { _wR.set(-0.3, 1.05, -0.32); _wL.set(slide ? 0.3 : 0.3, slide ? 1.2 : 1.05, slide ? 0.2 : -0.32); }
  else if (wall) { _wR.set(-0.3, 1.25 + s * 0.05, s * 0.3); _wL.set(0.3, 1.25 - s * 0.05, -s * 0.3); }
  else if (air) { _wR.set(-0.38, 1.4, 0.05); _wL.set(0.38, 1.4, 0.05); }
  else if (moving) { _wR.set(-0.21, 1.12, s * 0.34); _wL.set(0.21, 1.12, -s * 0.34); }
  else { _wR.set(-0.24, 0.9, 0.04); _wL.set(0.24, 0.9, 0.04); }
  if (cb) { _wR.set(cb.wR[0], cb.wR[1], cb.wR[2]); _wL.set(cb.wL[0], cb.wL[1], cb.wL[2]); pR = POLE_RUN_R; pL = POLE_RUN_L; }
  const ka = cb ? 1 - Math.exp(-55 * dt) : flip ? kk : 1 - Math.exp(-22 * dt);
  const aR = h.arms[RS], aL = h.arms[-RS];
  aR.t.lerp(_wR, ka); aL.t.lerp(_wL, ka);
  solveArm(aR, aR.t, pR); solveArm(aL, aL.t, pL);

  // --- Mantel flattert
  if (h.coat) {
    const v = cb ? cb.coat : downed ? 0 : slide ? 1.15 : dash ? 1.0 : wall ? 0.75 : air ? ((o.vy || 0) < 0 ? 0.85 : 0.5) : moving ? 0.3 + Math.sin(h.walk * 2) * 0.06 : 0.03;
    L(h.coat.rotation, 'x', v, k);
  }
}

export function setFlash(h, on) {
  if (h._flash === on) return;
  h._flash = on;
  for (const m of h.mats) {
    if (!m.emissive) continue;
    if (m.userData.em == null) { m.userData.em = m.emissive.getHex(); m.userData.ei = m.emissiveIntensity; }
    if (on) { m.emissive.setHex(0xffffff); m.emissiveIntensity = 1; }
    else { m.emissive.setHex(m.userData.em); m.emissiveIntensity = m.userData.ei; }
  }
}

// ---------- Waffen ----------
export function makeGunModel(id) {
  const g = new THREE.Group();
  const metal = { rough: 0.3, metal: 0.8 };
  const box = (w, h, d, c, x, y, z, m = metal) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c && c.isMaterial ? c : stdMat(c, m)); b.position.set(x, y, z); g.add(b); return b; };
  switch (id) {
    case 'pistol':
      box(0.05, 0.08, 0.24, 0x2a2d31, 0, 0.04, 0.08); box(0.045, 0.12, 0.06, 0x16181a, 0, -0.03, 0); break;
    case 'smg':
      box(0.07, 0.1, 0.4, 0x1d1f22, 0, 0.03, 0.12); box(0.04, 0.16, 0.06, 0x111111, 0, -0.08, 0.14); box(0.045, 0.11, 0.06, 0x16181a, 0, -0.05, 0);
      break;
    case 'shotgun':
      box(0.07, 0.08, 0.36, 0x2b2420, 0, 0.0, -0.04); box(0.05, 0.05, 0.5, 0x1a1a1a, 0, 0.04, 0.38); box(0.06, 0.05, 0.16, 0x2b2420, 0, -0.01, 0.32); break;
    case 'rifle':
      box(0.07, 0.11, 0.52, 0x1c211e, 0, 0.03, 0.14); box(0.04, 0.16, 0.06, 0x111111, 0, -0.08, 0.16); box(0.035, 0.035, 0.24, 0x111111, 0, 0.04, 0.5);
      box(0.06, 0.09, 0.2, 0x1c211e, 0, 0.0, -0.18); break;
    case 'rocket': {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 14), stdMat(0x1f2622, metal)); t.rotation.x = Math.PI / 2; t.position.set(0, 0.06, 0.2); g.add(t);
      
      box(0.05, 0.12, 0.06, 0x111111, 0, -0.04, 0.08); break;
    }
    case 'turretGun':
      box(0.08, 0.08, 0.6, 0x222222, 0, 0, 0.3); break;
  }
  return g;
}

// ---------- Pickups ----------
export function makePickupModel(kind, w) {
  const root = new THREE.Group();
  const item = new THREE.Group();
  root.add(item);
  item.position.y = 0.8;
  if (kind === 'weapon') {
    const g = makeGunModel(w); g.scale.setScalar(2.2); item.add(g);
  } else if (kind === 'health') {
    item.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.36, 0.22), stdMat(0xf2f2ee, { rough: 0.4 })));
    for (const [w, h] of [[0.08, 0.26], [0.26, 0.08]]) { const x = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.01), glow(0xd62828)); x.position.z = 0.115; item.add(x); }
  } else if (kind === 'ammo') {
    item.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.34), stdMat(0x1d2420, { rough: 0.4, metal: 0.6 })));
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.36), stdMat(0xc9a227, { rough: 0.4, metal: 0.6 })); s.position.y = 0.06; item.add(s);
  } else if (kind === 'armor') {
    item.add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.26), stdMat(0x24332b, { rough: 0.4, metal: 0.4 })));
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.28), glow(0x4fb8ff)); s.position.y = 0.05; item.add(s);
  }
  const ringColor = { weapon: 0xffffff, health: 0xff5a5a, ammo: 0xffd23f, armor: 0x6cc0ff }[kind];
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 32), new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; root.add(ring);
  root.userData.item = item;
  return root;
}

// ---------- Fähigkeiten ----------
export function makeShieldWallModel(hx, hz) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x29e0ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, 2.6, hz * 2), mat);
  m.position.y = 1.3; g.add(m);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xbff6ff }));
  edge.position.y = 1.3; g.add(edge);
  const base = new THREE.Mesh(new THREE.BoxGeometry(hx * 2 + 0.1, 0.16, hz * 2 + 0.1), stdMat(0x111a1e, { metal: 0.7, rough: 0.3 })); base.position.y = 0.08; g.add(base);
  g.userData.mat = mat;
  return g;
}

export function makeTurretModel() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.0, 6), stdMat(0x222222, { metal: 0.8, rough: 0.3 }));
    const a = (i / 3) * Math.PI * 2;
    leg.position.set(Math.sin(a) * 0.25, 0.45, Math.cos(a) * 0.25);
    leg.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
    g.add(leg);
  }
  const head = new THREE.Group(); head.position.y = 1.0; g.add(head);
  head.add(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.45), stdMat(0x1a1f1c, { metal: 0.7, rough: 0.3 })));
  const barrel = makeGunModel('turretGun'); barrel.position.set(0, 0.02, 0.2); head.add(barrel);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), glow(0xff3b30));
  eye.position.set(0, 0.08, 0.23); head.add(eye);
  g.userData.head = head;
  return g;
}

export function makeHealZoneModel(r) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: 0x7fe3a0, transparent: true, opacity: 0.14, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.04; g.add(disc);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.1, r, 48), new THREE.MeshBasicMaterial({ color: 0x7fe3a0, side: THREE.DoubleSide, transparent: true, opacity: 0.7 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.3), stdMat(0x1a1f1c, { metal: 0.6, rough: 0.3 })); box.position.y = 0.13; g.add(box);
  const plus = makeTextSprite('+', { color: '#7fe3a0', size: 1.2 });
  plus.position.y = 1.5; g.add(plus);
  g.userData.plus = plus;
  return g;
}

export function makeProjectileModel(kind) {
  if (kind === 'rocket') {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8), stdMat(0x1f2622, { metal: 0.7 })); b.rotation.x = Math.PI / 2; g.add(b);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), glow(0xffb703)); f.position.z = -0.3; g.add(f);
    return g;
  }
  // Kugel: gestreckt und leuchtend, damit man sie in der Zeitlupe sieht
  const big = kind === 'boss';
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.22 : 0.1, 10, 8), glow(big ? 0xff3bd1 : 0xffe07a));
  core.scale.z = big ? 1.6 : 3; g.add(core);
  const trail = new THREE.Mesh(new THREE.CylinderGeometry(0.01, big ? 0.16 : 0.07, big ? 1.4 : 1.1, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: big ? 0xff3bd1 : 0xffa41b, transparent: true, opacity: 0.45, depthWrite: false }));
  trail.rotation.x = Math.PI / 2; trail.position.z = big ? -0.8 : -0.6; g.add(trail);
  return g;
}

// ---------- Deko / Hindernisse (userData.h = begehbare Höhe) ----------
export function makeDeco(kind, rng, height = 6.2) {
  const g = new THREE.Group();
  const box = (w, h, d, c, x, y, z, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c && c.isMaterial ? c : stdMat(c, o)); m.position.set(x, y, z); g.add(m); return m; };
  const R = () => (rng ? rng.next() : Math.random());
  let top = 1;
  switch (kind) {
    case 'desk': {
      const wood = R() < 0.5;
      box(1.8, 0.05, 0.9, wood ? 0x9b7a55 : 0xe9e7e2, 0, 0.75, 0, { rough: 0.5, metal: 0 });
      for (const sx of [-0.84, 0.84]) for (const sz of [-0.38, 0.38]) box(0.05, 0.73, 0.05, 0x8d9296, sx, 0.365, sz, { rough: 0.3, metal: 0.8 });
      box(0.4, 0.55, 0.6, 0xb9bcbe, 0.6, 0.3, 0.05, { rough: 0.5, metal: 0.3 }); // Rollcontainer
      box(0.6, 0.36, 0.03, 0x111214, 0, 1.06, -0.25, { rough: 0.3, metal: 0.4 });
      box(0.56, 0.32, 0.005, new THREE.MeshBasicMaterial({ color: 0x5d7f99 }), 0, 1.06, -0.232);
      box(0.06, 0.18, 0.06, 0x2a2c2e, 0, 0.86, -0.27);
      box(0.45, 0.02, 0.15, 0x2a2c2e, 0, 0.785, 0.1);
      // Bürostuhl
      const ch = new THREE.Group(); ch.position.set(R() * 0.4 - 0.2, 0, 0.75); g.add(ch);
      const cm = stdMat(0x2a2d31, { rough: 0.8 });
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.08, 0.46), cm); seat.position.y = 0.48; ch.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.55, 0.06), cm); back.position.set(0, 0.8, 0.22); ch.add(back);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), stdMat(0x777b7f, { metal: 0.8, rough: 0.3 })); post.position.y = 0.24; ch.add(post);
      top = 0.78;
      break;
    }
    case 'crate': { // Stapel Umzugskartons
      const cb = 0xa8875c;
      const s = rng ? rng.range(0.6, 0.75) : 0.7;
      box(s * 2, s, s * 1.6, cb, 0, s / 2, 0, { rough: 0.95 });
      box(s * 1.3, s * 0.9, s * 1.2, 0x9c7c52, (R() - 0.5) * 0.3, s * 1.45, (R() - 0.5) * 0.2, { rough: 0.95 });
      box(s * 2.02, 0.05, 0.12, 0xc9b28a, 0, s, 0, { rough: 0.6 }); // Klebeband
      g.rotation.y = rng ? rng.range(-0.3, 0.3) : 0;
      top = s * 1.9;
      break;
    }
    case 'plant': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.62, 16), stdMat(R() < 0.5 ? 0xe8e4dc : 0x9a5a3a, { rough: 0.6 })); pot.position.y = 0.31; g.add(pot);
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.02, 12), stdMat(0x3b2a1c, { rough: 1 })); soil.position.y = 0.6; g.add(soil);
      const lm = stdMat(0x3d6b35, { rough: 0.7 });
      for (let i = 0; i < 9; i++) {
        const l = new THREE.Mesh(new THREE.ConeGeometry(0.11, 1.0 + R() * 0.4, 5), lm);
        const a = (i / 9) * Math.PI * 2;
        l.position.set(Math.sin(a) * 0.13, 1.1, Math.cos(a) * 0.13); l.rotation.set(Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45); g.add(l);
      }
      top = 1.75;
      break;
    }
    case 'sofa': {
      const col = [0x5b6168, 0x7a6a58, 0x3f4a52][Math.floor(R() * 3)];
      box(1.9, 0.42, 0.9, col, 0, 0.29, 0.08, { rough: 0.95 });
      box(1.9, 0.6, 0.22, col, 0, 0.62, -0.38, { rough: 0.95 });
      box(0.2, 0.62, 0.9, col, -0.9, 0.31, 0.04, { rough: 0.95 }); box(0.2, 0.62, 0.9, col, 0.9, 0.31, 0.04, { rough: 0.95 });
      for (const sx of [-0.45, 0.45]) box(0.86, 0.12, 0.7, shadeHex(col, 1.12), sx, 0.56, 0.12, { rough: 0.95 });
      top = 0.62;
      break;
    }
    case 'tank': { // Laborschrank mit Glastüren
      box(1.6, 2.2, 0.7, 0xe7eaea, 0, 1.1, 0, { rough: 0.4, metal: 0.2 });
      box(1.5, 1.2, 0.02, stdMat(0xbfd6dd, { transparent: true, opacity: 0.35, rough: 0.05, metal: 0.5 }), 0, 1.45, 0.36);
      for (let i = 0; i < 6; i++) box(0.12, 0.22, 0.12, [0x6fa8c7, 0xc9a24a, 0x8fc78a][i % 3], -0.55 + i * 0.22, 1.05 + (i % 2) * 0.55, 0.1, { rough: 0.1, metal: 0.2 });
      box(1.62, 0.04, 0.72, 0x9ea3a5, 0, 0.85, 0, { metal: 0.6, rough: 0.3 });
      top = 2.2;
      break;
    }
    case 'rack': { // Serverschrank
      box(1.6, 2.3, 1.0, 0x16181a, 0, 1.15, 0, { rough: 0.4, metal: 0.6 });
      box(1.5, 2.15, 0.02, stdMat(0x2a2e31, { rough: 0.6, metal: 0.4 }), 0, 1.15, 0.5); // gelochte Tür
      for (let u = 0; u < 14; u++) {
        box(1.36, 0.1, 0.01, 0x24282b, 0, 0.25 + u * 0.14, 0.515, { rough: 0.5, metal: 0.5 });
        if (R() < 0.7) box(0.02, 0.02, 0.01, new THREE.MeshBasicMaterial({ color: R() < 0.8 ? 0x58e070 : 0xffb347 }), -0.6 + R() * 0.2, 0.25 + u * 0.14, 0.522);
      }
      top = 2.3;
      break;
    }
    case 'pod': // Liege, auf der ihr aufwacht
      box(1.0, 0.45, 2.1, 0x8e9397, 0, 0.225, 0, { metal: 0.6, rough: 0.35 });
      box(0.94, 0.16, 2.0, 0xeeeeea, 0, 0.53, 0, { rough: 0.9 });
      box(0.6, 0.1, 0.35, 0xf6f6f2, 0, 0.66, -0.78, { rough: 0.9 });
      { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 6), stdMat(0xaab0b4, { metal: 0.8, rough: 0.3 })); st.position.set(0.62, 0.85, -0.9); g.add(st); }
      box(0.14, 0.22, 0.05, stdMat(0xcfe3ea, { transparent: true, opacity: 0.7, rough: 0.1 }), 0.62, 1.55, -0.9);
      top = 0.61;
      break;
    case 'pillar': {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, height, 24), stdMat(0xd8d1c4, { rough: 0.2, metal: 0.05 })); p.position.y = height / 2; g.add(p);
      for (const [y, hh] of [[0.15, 0.3], [height - 0.15, 0.3]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, hh, 24), stdMat(0xb8ad9c, { rough: 0.3 })); r.position.y = y; g.add(r); }
      top = height;
      break;
    }
  }
  g.userData.h = top;
  return g;
}

function shadeHex(c, f) { const k = new THREE.Color(c); k.multiplyScalar(f); return k.getHex(); }