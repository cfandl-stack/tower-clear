import * as THREE from 'three';

// ---------- Basis: Toon-Material + Umriss ----------
let _grad = null;
export function gradientMap() {
  if (_grad) return _grad;
  const data = new Uint8Array([95, 95, 95, 255, 180, 180, 180, 255, 255, 255, 255, 255]);
  _grad = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  _grad.minFilter = _grad.magFilter = THREE.NearestFilter;
  _grad.needsUpdate = true;
  return _grad;
}
export function toonMat(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...extra });
}
export const OUTLINE_MAT = new THREE.MeshBasicMaterial({ color: 0x141414, side: THREE.BackSide });
OUTLINE_MAT.userData.shared = true;

export function mesh(geom, color, outline = 0.035, mat = null) {
  const m = new THREE.Mesh(geom, mat || toonMat(color));
  if (outline > 0) {
    geom.computeBoundingSphere();
    const r = geom.boundingSphere.radius || 1;
    const o = new THREE.Mesh(geom, OUTLINE_MAT);
    o.scale.setScalar(1 + outline / r);
    m.add(o);
  }
  return m;
}

// ---------- Text-Sprites (Schilder, Namen) ----------
export function makeTextSprite(text, { color = '#ffffff', bg = null, size = 1, font = 64, stroke = '#111' } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = `${font}px Bangers, Impact, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 40;
  c.width = w; c.height = font + 36;
  g.font = `${font}px Bangers, Impact, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (bg) {
    g.fillStyle = bg; g.strokeStyle = '#111'; g.lineWidth = 6;
    roundRect(g, 3, 3, c.width - 6, c.height - 6, 14); g.fill(); g.stroke();
  }
  g.lineWidth = 8; g.strokeStyle = stroke; g.strokeText(text, c.width / 2, c.height / 2 + 3);
  g.fillStyle = color; g.fillText(text, c.width / 2, c.height / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.scale.set((c.width / c.height) * 0.5 * size, 0.5 * size, 1);
  s.renderOrder = 998;
  return s;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

// ---------- Figuren ----------
const SKIN = 0xffcf9e;

export function makeHumanoid(o = {}) {
  const { skin = SKIN, torso = null, sleeves = null, pants = 0x2f7bff, size = 1, legs = null,
    pantsTex = null, socks = null, shoeColor = 0x2a2a2a, sandals = false } = o;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(size);
  root.add(body);
  const mats = [];
  const add = (parent, geom, color, pos, outline = 0.035) => {
    const m = mesh(geom, color, outline);
    m.position.set(pos[0], pos[1], pos[2]);
    parent.add(m);
    mats.push(m.material);
    return m;
  };
  const legGeo = new THREE.CapsuleGeometry(0.13, 0.5, 4, 8);
  const legL = new THREE.Group(); legL.position.set(-0.16, 0.85, 0); body.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.16, 0.85, 0); body.add(legR);
  add(legL, legGeo, legs ?? skin, [0, -0.38, 0]);
  add(legR, legGeo, legs ?? skin, [0, -0.38, 0]);
  if (socks) {
    const sockGeo = new THREE.CylinderGeometry(0.145, 0.14, 0.42, 10);
    add(legL, sockGeo, socks, [0, -0.58, 0], 0.02);
    add(legR, sockGeo, socks, [0, -0.58, 0], 0.02);
  }
  // Schuhe / Sandalen
  const shoeGeo = sandals ? new THREE.BoxGeometry(0.22, 0.05, 0.38) : new THREE.BoxGeometry(0.2, 0.12, 0.34);
  const shoeY = sandals ? -0.82 : -0.78;
  add(legL, shoeGeo, shoeColor, [0, shoeY, 0.06], 0.02);
  add(legR, shoeGeo, shoeColor, [0, shoeY, 0.06], 0.02);
  if (sandals) {
    const strap = new THREE.BoxGeometry(0.23, 0.05, 0.06);
    add(legL, strap, shoeColor, [0, -0.77, 0.14], 0.01);
    add(legR, strap, shoeColor, [0, -0.77, 0.14], 0.01);
  }
  const pantsMesh = add(body, new THREE.CylinderGeometry(0.33, 0.3, 0.34, 12), pantsTex ? 0xffffff : pants, [0, 0.92, 0]);
  if (pantsTex) { pantsMesh.material.map = pantsTex; pantsMesh.material.needsUpdate = true; }
  add(body, new THREE.CapsuleGeometry(0.31, 0.42, 4, 12), torso ?? skin, [0, 1.33, 0]);
  const vest = mesh(new THREE.BoxGeometry(0.74, 0.6, 0.52), 0x3b5bdb);
  vest.position.set(0, 1.34, 0); vest.visible = false; body.add(vest); mats.push(vest.material);
  const head = new THREE.Group(); head.position.set(0, 1.92, 0); body.add(head);
  add(head, new THREE.SphereGeometry(0.3, 16, 12), skin, [0, 0, 0]);
  for (const s of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.075, 10, 8), 0xffffff, [0.11 * s, 0.05, 0.255], 0.02);
    add(head, new THREE.SphereGeometry(0.036, 8, 6), 0x111111, [0.11 * s, 0.05, 0.325], 0);
  }
  const armGeo = new THREE.CapsuleGeometry(0.1, 0.48, 4, 8);
  const armL = new THREE.Group(); armL.position.set(-0.42, 1.58, 0); body.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.42, 1.58, 0); body.add(armR);
  add(armL, armGeo, sleeves ?? skin, [0, -0.32, 0]);
  add(armR, armGeo, sleeves ?? skin, [0, -0.32, 0]);
  add(armL, new THREE.SphereGeometry(0.11, 8, 6), skin, [0, -0.64, 0], 0.02);
  add(armR, new THREE.SphereGeometry(0.11, 8, 6), skin, [0, -0.64, 0], 0.02);
  const hand = new THREE.Group(); hand.position.set(0, -0.64, 0); armR.add(hand);
  return { root, body, legL, legR, armL, armR, head, hand, vest, mats, size, walk: 0, gunId: null, gun: null, add };
}

function brows(h, angry = true) {
  for (const s of [-1, 1]) {
    const b = mesh(new THREE.BoxGeometry(0.14, 0.035, 0.03), 0x111111, 0);
    b.position.set(0.11 * s, 0.16, 0.28);
    b.rotation.z = angry ? -0.45 * s : 0.15 * s;
    h.head.add(b);
  }
}

// Stoffmuster für Unterhosen
function patternTex(bg, fg, kind) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 64);
  g.fillStyle = fg;
  if (kind === 'hearts') {
    g.font = 'bold 26px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) g.fillText('♥', 16 + i * 32 + (j ? 16 : 0), 18 + j * 28);
  } else if (kind === 'stripes') {
    for (let i = 0; i < 256; i += 32) g.fillRect(i, 0, 16, 64);
  } else if (kind === 'dots') {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) { g.beginPath(); g.arc(16 + i * 32 + (j ? 16 : 0), 16 + j * 30, 7, 0, Math.PI * 2); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// variant: 0 = Spieler 1, 1 = Spieler 2 (andere Farben, falls beide dieselbe Klasse wählen)
export function makePlayerModel(clsId, variant = 0) {
  if (clsId === 'bollwerk') {
    // Wikinger im Bademantel-Modus: Herzchen-Boxershorts, Hörnerhelm, Riesen-Schnauzer, Handtuch-Umhang
    const pantsTex = variant ? patternTex('#2f7bff', '#ffffff', 'hearts') : patternTex('#e63946', '#ffd1dc', 'hearts');
    const h = makeHumanoid({ pantsTex, size: 1.12, socks: 0x222222, shoeColor: 0x5a3b1e });
    // Helm
    h.add(h.head, new THREE.SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x9aa3ad, [0, 0.04, 0], 0.025);
    h.add(h.head, new THREE.TorusGeometry(0.31, 0.04, 6, 20), 0xc9a24a, [0, 0.05, 0], 0.012).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) {
      const horn = h.add(h.head, new THREE.ConeGeometry(0.07, 0.36, 10), 0xfff1d0, [0.32 * s, 0.2, 0], 0.015);
      horn.rotation.z = -s * 1.0;
    }
    // Nase + Schnauzer
    h.add(h.head, new THREE.SphereGeometry(0.075, 10, 8), 0xffb48a, [0, -0.04, 0.3], 0.015);
    for (const s of [-1, 1]) {
      const m = h.add(h.head, new THREE.CapsuleGeometry(0.045, 0.2, 4, 8), 0x7a3b12, [0.11 * s, -0.12, 0.27], 0.012);
      m.rotation.z = s * 1.25;
      const curl = h.add(h.head, new THREE.SphereGeometry(0.05, 8, 6), 0x7a3b12, [0.23 * s, -0.08, 0.24], 0.01);
      curl.scale.set(1, 1.2, 1);
    }
    // Brusthaar-Herz-Tattoo
    h.add(h.body, new THREE.BoxGeometry(0.16, 0.12, 0.03), 0xe63946, [-0.14, 1.48, 0.3], 0).rotation.z = 0.785;
    // Handtuch-Umhang
    const capeGeo = new THREE.BoxGeometry(0.75, 1.05, 0.05);
    capeGeo.translate(0, -0.52, 0);
    const cape = mesh(capeGeo, variant ? 0x2bd9ec : 0xffd60a, 0.02);
    cape.position.set(0, 1.62, -0.3);
    h.body.add(cape); h.mats.push(cape.material);
    h.cape = cape;
    brows(h, false);
    return h;
  }
  // Techniker: Quietscheentchen-Schwimmring, Propellermütze, Taucherbrille + Schnorchel, Socken in Sandalen
  const pantsTex = variant ? patternTex('#8ac926', '#1b4332', 'dots') : patternTex('#ff8a1f', '#ffe14d', 'stripes');
  const h = makeHumanoid({ pantsTex, size: 1.0, socks: 0xffffff, shoeColor: 0x8a5a2b, sandals: true });
  // Schwimmring mit Entenkopf
  const ringColor = variant ? 0xff6fb5 : 0xffd60a;
  h.add(h.body, new THREE.TorusGeometry(0.42, 0.13, 10, 22), ringColor, [0, 1.02, 0], 0.025).rotation.x = Math.PI / 2;
  h.add(h.body, new THREE.SphereGeometry(0.17, 12, 10), ringColor, [0, 1.28, 0.5], 0.02);
  const beak = h.add(h.body, new THREE.ConeGeometry(0.07, 0.17, 8), 0xff7f11, [0, 1.25, 0.68], 0.012);
  beak.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) h.add(h.body, new THREE.SphereGeometry(0.03, 6, 5), 0x111111, [0.08 * s, 1.34, 0.64], 0);
  // Taucherbrille + Schnorchel
  h.add(h.head, new THREE.BoxGeometry(0.42, 0.18, 0.08), 0x2bd9ec, [0, 0.06, 0.25], 0.015);
  const glass = mesh(new THREE.BoxGeometry(0.36, 0.13, 0.02), 0, 0, new THREE.MeshBasicMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.55 }));
  glass.position.set(0, 0.06, 0.3); h.head.add(glass);
  h.add(h.head, new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), 0xff7f11, [0.27, 0.2, 0.1], 0.012);
  h.add(h.head, new THREE.CylinderGeometry(0.035, 0.035, 0.2, 8), 0xff7f11, [0.2, -0.08, 0.2], 0.012).rotation.z = 1.0;
  // Propellermütze
  h.add(h.head, new THREE.SphereGeometry(0.31, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), variant ? 0x8ac926 : 0xe63946, [0, 0.08, 0], 0.025);
  h.add(h.head, new THREE.BoxGeometry(0.3, 0.03, 0.22), variant ? 0x8ac926 : 0xe63946, [0, 0.09, 0.3], 0.012);
  h.add(h.head, new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), 0x333333, [0, 0.44, 0], 0);
  const prop = new THREE.Group(); prop.position.set(0, 0.52, 0); h.head.add(prop);
  for (const [c, r] of [[0xffd60a, 0], [0x2f7bff, Math.PI / 2]]) {
    const blade = mesh(new THREE.BoxGeometry(0.42, 0.02, 0.08), c, 0.01);
    blade.rotation.y = r; prop.add(blade);
  }
  h.propeller = prop;
  brows(h, false);
  return h;
}

export function makeEnemyModel(type) {
  let h;
  switch (type) {
    case 'grunt':
      h = makeHumanoid({ torso: 0x3a3f4a, sleeves: 0x3a3f4a, pants: 0x2b2f38, legs: 0x2b2f38 });
      h.add(h.body, new THREE.BoxGeometry(0.22, 0.42, 0.04), 0xffffff, [0, 1.42, 0.29], 0);
      h.add(h.body, new THREE.BoxGeometry(0.08, 0.36, 0.05), 0xd62828, [0, 1.38, 0.31], 0.01);
      brows(h);
      break;
    case 'guard':
      h = makeHumanoid({ torso: 0x1f2d4d, sleeves: 0x1f2d4d, pants: 0x1f2d4d, legs: 0x1a2540 });
      h.add(h.head, new THREE.BoxGeometry(0.46, 0.1, 0.06), 0x111111, [0, 0.06, 0.27], 0.01);
      h.add(h.head, new THREE.CylinderGeometry(0.31, 0.31, 0.14, 14), 0x1f2d4d, [0, 0.2, 0], 0.02);
      h.add(h.head, new THREE.BoxGeometry(0.4, 0.04, 0.22), 0x1f2d4d, [0, 0.14, 0.24], 0.015);
      h.add(h.body, new THREE.BoxGeometry(0.16, 0.12, 0.04), 0xffd166, [0.16, 1.5, 0.3], 0);
      setGun(h, 'pistol');
      break;
    case 'bomber':
      h = makeHumanoid({ torso: 0xf2f2f2, sleeves: 0xf2f2f2, pants: 0x8a7a5a, legs: 0x8a7a5a, size: 0.9 });
      for (const x of [-0.15, 0, 0.15]) h.add(h.body, new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8), 0xd62828, [x, 1.3, 0.3], 0.015);
      h.fuse = mesh(new THREE.SphereGeometry(0.07, 8, 6), 0, 0, new THREE.MeshBasicMaterial({ color: 0xffd60a }));
      h.fuse.position.set(0, 1.58, 0.32); h.body.add(h.fuse);
      h.add(h.head, new THREE.SphereGeometry(0.32, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xffd60a, [0, 0.05, 0], 0.02);
      break;
    case 'brute':
      h = makeHumanoid({ torso: 0x6b3fa0, sleeves: 0x6b3fa0, pants: 0x3d2560, legs: 0x3d2560, size: 1.6 });
      h.add(h.body, new THREE.SphereGeometry(0.2, 10, 8), 0x6b3fa0, [-0.42, 1.62, 0], 0.03);
      h.add(h.body, new THREE.SphereGeometry(0.2, 10, 8), 0x6b3fa0, [0.42, 1.62, 0], 0.03);
      brows(h);
      break;
    case 'boss':
    default:
      h = makeHumanoid({ torso: 0xd4a017, sleeves: 0xd4a017, pants: 0x8a6a10, legs: 0x8a6a10, size: 2.4 });
      h.add(h.head, new THREE.CylinderGeometry(0.22, 0.22, 0.42, 14), 0x111111, [0, 0.42, 0], 0.02);
      h.add(h.head, new THREE.CylinderGeometry(0.34, 0.34, 0.04, 16), 0x111111, [0, 0.22, 0], 0.01);
      h.add(h.head, new THREE.TorusGeometry(0.07, 0.015, 6, 12), 0xffd166, [0.11, 0.05, 0.32], 0);
      h.add(h.body, new THREE.BoxGeometry(0.08, 0.36, 0.05), 0x111111, [0, 1.38, 0.31], 0.01);
      brows(h);
      break;
  }
  return h;
}

export function setGun(h, id) {
  if (h.gunId === id) return;
  h.gunId = id;
  if (h.gun) { h.hand.remove(h.gun); h.gun = null; }
  if (!id || id === 'fists') return;
  const g = makeGunModel(id);
  g.rotation.x = Math.PI / 2;
  g.scale.setScalar(1 / h.size);
  h.hand.add(g);
  h.gun = g;
}

export function animateHumanoid(h, dt, { moving = false, speed = 1, armed = false, punch = false, windup = false, downed = false }) {
  if (moving) h.walk += dt * speed * 9;
  const s = moving ? Math.sin(h.walk) : 0;
  const k = 1 - Math.exp(-14 * dt);
  const lerp = (obj, key, v) => { obj[key] += (v - obj[key]) * k; };
  lerp(h.legL.rotation, 'x', s * 0.75);
  lerp(h.legR.rotation, 'x', -s * 0.75);
  if (windup) {
    lerp(h.armL.rotation, 'x', -2.7); lerp(h.armR.rotation, 'x', -2.7);
    lerp(h.armL.rotation, 'z', 0); lerp(h.armR.rotation, 'z', 0);
  } else if (armed) {
    lerp(h.armR.rotation, 'x', -Math.PI / 2); lerp(h.armR.rotation, 'z', 0);
    lerp(h.armL.rotation, 'x', -1.35); lerp(h.armL.rotation, 'z', 0.5);
  } else {
    lerp(h.armL.rotation, 'x', -s * 0.6); lerp(h.armL.rotation, 'z', 0);
    lerp(h.armR.rotation, 'x', punch ? -Math.PI / 2 : s * 0.6); lerp(h.armR.rotation, 'z', 0);
  }
  if (punch && armed) h.armR.rotation.x = -Math.PI / 2 - 0.3;
  if (h.propeller) h.propeller.rotation.y += dt * (moving ? 28 : 6);
  if (h.cape) lerp(h.cape.rotation, 'x', downed ? 0 : moving ? 0.55 + Math.sin(h.walk * 2) * 0.1 : 0.08);
  lerp(h.body.rotation, 'x', downed ? Math.PI / 2 : 0);
  lerp(h.body.position, 'y', downed ? 0.3 * h.size : (moving ? Math.abs(Math.sin(h.walk)) * 0.07 : 0));
}

export function setFlash(h, on) {
  if (h._flash === on) return;
  h._flash = on;
  for (const m of h.mats) if (m.emissive) m.emissive.setHex(on ? 0xffffff : 0x000000);
}

// ---------- Waffen ----------
export function makeGunModel(id) {
  const g = new THREE.Group();
  const box = (w, h, d, c, x, y, z) => { const m = mesh(new THREE.BoxGeometry(w, h, d), c, 0.02); m.position.set(x, y, z); g.add(m); return m; };
  switch (id) {
    case 'pistol':
      box(0.1, 0.14, 0.36, 0x5a606e, 0, 0.04, 0.12); box(0.08, 0.2, 0.1, 0x3a3a3a, 0, -0.08, 0.0); break;
    case 'smg':
      box(0.12, 0.16, 0.55, 0x2d2f36, 0, 0.04, 0.18); box(0.07, 0.26, 0.1, 0x222222, 0, -0.12, 0.2); box(0.08, 0.18, 0.1, 0x3a3a3a, 0, -0.08, -0.02); break;
    case 'shotgun':
      box(0.12, 0.13, 0.5, 0x7a4a24, 0, 0.0, 0.02); box(0.08, 0.08, 0.6, 0x3a3a3a, 0, 0.06, 0.5); box(0.1, 0.08, 0.2, 0x7a4a24, 0, -0.02, 0.42); break;
    case 'rifle':
      box(0.12, 0.17, 0.75, 0x35523a, 0, 0.04, 0.22); box(0.07, 0.25, 0.1, 0x222222, 0, -0.12, 0.25); box(0.06, 0.06, 0.3, 0x222222, 0, 0.06, 0.72); box(0.1, 0.14, 0.25, 0x35523a, 0, 0.0, -0.2); break;
    case 'rocket': {
      const t = mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 12), 0x3d7a3d, 0.02); t.rotation.x = Math.PI / 2; t.position.set(0, 0.1, 0.25); g.add(t);
      const c = mesh(new THREE.ConeGeometry(0.11, 0.22, 10), 0xd62828, 0.02); c.rotation.x = Math.PI / 2; c.position.set(0, 0.1, 0.86); g.add(c);
      box(0.08, 0.2, 0.1, 0x333333, 0, -0.08, 0.05); break;
    }
    case 'turretGun':
      box(0.1, 0.1, 0.6, 0x333333, 0, 0, 0.3); break;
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
    const g = makeGunModel(w); g.scale.setScalar(1.7); item.add(g);
  } else if (kind === 'health') {
    const d = mesh(new THREE.TorusGeometry(0.28, 0.14, 10, 20), 0xe9b872, 0.03); item.add(d);
    const glaze = mesh(new THREE.TorusGeometry(0.28, 0.1, 8, 20), 0xff6fb5, 0); glaze.position.z = 0.06; item.add(glaze);
    item.rotation.x = -0.5;
  } else if (kind === 'ammo') {
    const b = mesh(new THREE.BoxGeometry(0.6, 0.38, 0.4), 0x4c8c2b, 0.03); item.add(b);
    const s = mesh(new THREE.BoxGeometry(0.62, 0.08, 0.42), 0xffd166, 0); item.add(s);
  } else if (kind === 'armor') {
    const v = mesh(new THREE.BoxGeometry(0.6, 0.55, 0.3), 0x3b5bdb, 0.03); item.add(v);
    const s = mesh(new THREE.BoxGeometry(0.2, 0.2, 0.32), 0xffffff, 0); s.position.y = 0.05; item.add(s);
  }
  const ringColor = { weapon: 0xffd60a, health: 0xff6fb5, ammo: 0x8ac926, armor: 0x5b8cff }[kind];
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 24), new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; root.add(ring);
  root.userData.item = item;
  return root;
}

// ---------- Fähigkeiten ----------
export function makeShieldWallModel(hx, hz) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x4cc9ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, 2.6, hz * 2), mat);
  m.position.y = 1.3; g.add(m);
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffffff }));
  edge.position.y = 1.3; g.add(edge);
  const base = mesh(new THREE.BoxGeometry(hx * 2 + 0.1, 0.2, hz * 2 + 0.1), 0x2f7bff, 0.03); base.position.y = 0.1; g.add(base);
  g.userData.mat = mat;
  return g;
}

export function makeTurretModel() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const leg = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), 0x444444, 0.02);
    const a = (i / 3) * Math.PI * 2;
    leg.position.set(Math.sin(a) * 0.25, 0.45, Math.cos(a) * 0.25);
    leg.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
    g.add(leg);
  }
  const head = new THREE.Group(); head.position.y = 1.0; g.add(head);
  head.add(mesh(new THREE.BoxGeometry(0.5, 0.35, 0.5), 0xff8a1f, 0.03));
  const barrel = makeGunModel('turretGun'); barrel.position.set(0, 0.02, 0.2); head.add(barrel);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
  eye.position.set(0, 0.1, 0.26); head.add(eye);
  g.userData.head = head;
  return g;
}

export function makeHealZoneModel(r) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color: 0x52ff8a, transparent: true, opacity: 0.25, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.04; g.add(disc);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.15, r, 40), new THREE.MeshBasicMaterial({ color: 0x52ff8a, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  const box = mesh(new THREE.BoxGeometry(0.5, 0.35, 0.4), 0xffffff, 0.03); box.position.y = 0.18; g.add(box);
  const c1 = mesh(new THREE.BoxGeometry(0.3, 0.08, 0.42), 0xe63946, 0); c1.position.y = 0.2; g.add(c1);
  const c2 = mesh(new THREE.BoxGeometry(0.08, 0.3, 0.42), 0xe63946, 0); c2.position.y = 0.2; g.add(c2);
  const plus = makeTextSprite('+', { color: '#52ff8a', size: 1.2 });
  plus.position.y = 1.5; g.add(plus);
  g.userData.plus = plus;
  return g;
}

export function makeProjectileModel(kind) {
  if (kind === 'rocket') {
    const g = new THREE.Group();
    const b = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8), 0x3d7a3d, 0.02); b.rotation.x = Math.PI / 2; g.add(b);
    const t = mesh(new THREE.ConeGeometry(0.1, 0.2, 8), 0xd62828, 0.02); t.rotation.x = Math.PI / 2; t.position.z = 0.4; g.add(t);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb703 })); f.position.z = -0.35; g.add(f);
    return g;
  }
  const big = kind === 'boss';
  const r = big ? 0.32 : 0.18;
  return mesh(new THREE.SphereGeometry(r, 10, 8), 0, 0.04, new THREE.MeshBasicMaterial({ color: big ? 0xff3bd1 : 0xffa41b }));
}

// ---------- Deko / Hindernisse ----------
export function makeDeco(kind, rng) {
  const g = new THREE.Group();
  const box = (w, h, d, c, x, y, z, o = 0.035) => { const m = mesh(new THREE.BoxGeometry(w, h, d), c, o); m.position.set(x, y, z); g.add(m); return m; };
  switch (kind) {
    case 'desk':
      box(1.8, 0.12, 1.0, 0xb07a40, 0, 0.8, 0);
      box(1.7, 0.72, 0.1, 0x8a5a2b, 0, 0.38, -0.42);
      box(0.1, 0.72, 0.9, 0x8a5a2b, -0.8, 0.38, 0);
      box(0.1, 0.72, 0.9, 0x8a5a2b, 0.8, 0.38, 0);
      box(0.7, 0.45, 0.06, 0x222222, 0, 1.15, -0.2);
      box(0.6, 0.36, 0.02, 0x6fd3ff, 0, 1.15, -0.165, 0);
      box(0.12, 0.2, 0.1, 0x222222, 0, 0.95, -0.22, 0);
      break;
    case 'crate': {
      const s = rng ? rng.range(1.2, 1.6) : 1.5;
      box(s, s, s, 0xc08a4a, 0, s / 2, 0);
      box(s + 0.02, 0.12, s * 0.2, 0x8a5a2b, 0, s / 2, 0, 0);
      g.rotation.y = rng ? rng.range(-0.3, 0.3) : 0;
      break;
    }
    case 'plant': {
      const pot = mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.7, 12), 0xc65d3b, 0.035); pot.position.y = 0.35; g.add(pot);
      const f = mesh(new THREE.SphereGeometry(0.65, 12, 10), 0x4caf50, 0.04); f.position.y = 1.25; g.add(f);
      const f2 = mesh(new THREE.SphereGeometry(0.4, 10, 8), 0x66c56a, 0.03); f2.position.set(0.35, 1.6, 0.1); g.add(f2);
      break;
    }
    case 'sofa':
      box(1.8, 0.45, 0.9, 0xd1495b, 0, 0.32, 0.1);
      box(1.8, 0.7, 0.25, 0xb23a48, 0, 0.6, -0.42);
      box(0.22, 0.6, 0.9, 0xb23a48, -0.85, 0.4, 0.05);
      box(0.22, 0.6, 0.9, 0xb23a48, 0.85, 0.4, 0.05);
      break;
    case 'tank': {
      const base = mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.3, 16), 0x555f66, 0.035); base.position.y = 0.15; g.add(base);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.8, 16), new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.55 }));
      glass.position.y = 1.2; g.add(glass);
      const top = mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.25, 16), 0x555f66, 0.035); top.position.y = 2.2; g.add(top);
      break;
    }
    case 'rack': {
      box(1.6, 2.5, 1.0, 0x2a2f3a, 0, 1.25, 0);
      const colors = [0x00ff88, 0xff3b3b, 0x2bd9ec];
      for (let i = 0; i < 6; i++) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.02), new THREE.MeshBasicMaterial({ color: colors[i % 3] }));
        l.position.set(-0.5 + (i % 3) * 0.2, 0.6 + Math.floor(i / 3) * 0.9, 0.51); g.add(l);
      }
      break;
    }
    case 'bed':
      box(2.0, 0.45, 2.6, 0x7b4b2a, 0, 0.22, 0);
      box(1.9, 0.25, 2.4, 0xf1f1f1, 0, 0.55, 0.05);
      box(1.92, 0.27, 1.5, 0x5e60ce, 0, 0.58, 0.45, 0.02);
      box(0.8, 0.18, 0.45, 0xffffff, -0.45, 0.75, -0.9, 0.02);
      box(0.8, 0.18, 0.45, 0xffffff, 0.45, 0.75, -0.9, 0.02);
      box(2.0, 1.0, 0.15, 0x7b4b2a, 0, 0.5, -1.3);
      break;
    case 'pillar': {
      const p = mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.4, 16), 0xe8dcc0, 0.04); p.position.y = 1.7; g.add(p);
      const c = mesh(new THREE.BoxGeometry(1.8, 0.25, 1.8), 0xd4a017, 0.03); c.position.y = 3.3; g.add(c);
      const b = mesh(new THREE.BoxGeometry(1.8, 0.25, 1.8), 0xd4a017, 0.03); b.position.y = 0.12; g.add(b);
      break;
    }
  }
  return g;
}
