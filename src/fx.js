import * as THREE from 'three';
import { FONT } from './models.js';

const texCache = new Map();
function wordTexture(word, color, box) {
  const key = word + '|' + color + '|' + box;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = 320; c.height = 96;
  const g = c.getContext('2d');
  g.font = `600 54px ${FONT}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (box) {
    const w = Math.min(310, g.measureText(word).width + 30);
    g.fillStyle = box; g.globalAlpha = 0.85; g.fillRect(160 - w / 2, 14, w, 68); g.globalAlpha = 1;
  }
  if (!box) { g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(word, 160, 50); }
  g.fillStyle = color; g.fillText(word, 160, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const basicMats = {};
function basic(color) {
  if (!basicMats[color]) basicMats[color] = new THREE.MeshBasicMaterial({ color });
  return basicMats[color];
}
const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
const flashTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,230,1)'); grd.addColorStop(0.35, 'rgba(255,220,120,0.9)'); grd.addColorStop(1, 'rgba(255,160,40,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const ringGeo = new THREE.RingGeometry(0.85, 1, 40);
const puffTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(200,195,185,0.9)'); grd.addColorStop(0.6, 'rgba(170,165,155,0.35)'); grd.addColorStop(1, 'rgba(150,145,140,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const rippleGeo = new THREE.RingGeometry(0.7, 1, 28);

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.shake = 0;
    this.hurt = 0;
  }

  add(obj, life, update) {
    this.scene.add(obj);
    this.items.push({ obj, life, max: life, update });
  }

  text(word, x, y, z, { color = '#ffffff', box = null, scale = 1.2, life = 0.8, rise = 1.4 } = {}) {
    const mat = new THREE.SpriteMaterial({ map: wordTexture(word, color, box), transparent: true, depthTest: false });
    const s = new THREE.Sprite(mat);
    s.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
    s.renderOrder = 999;
    this.add(s, life, (it, dt) => {
      const t = 1 - it.life / it.max;
      const pop = t < 0.1 ? t / 0.1 : 1;
      s.scale.set(3.3 * scale * pop, scale * pop, 1);
      s.position.y += rise * dt;
      mat.opacity = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
    });
  }

  number(n, x, y, z, color = '#ffffff') {
    this.text(String(Math.round(n)), x, y, z, { color, scale: 0.6, life: 0.55, rise: 1.8 });
  }

  tracer(a, b, color = 0xfff3a0, width = 0.05) {
    const len = a.distanceTo(b);
    if (len < 0.05) return;
    const m = new THREE.Mesh(unitBox, basic(color));
    m.scale.set(width, width, len);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    this.add(m, 0.06);
  }

  flash(pos, size = 0.6) {
    const mat = new THREE.SpriteMaterial({ map: flashTex, transparent: true, depthTest: false, blending: THREE.AdditiveBlending });
    const s = new THREE.Sprite(mat);
    s.position.copy(pos);
    s.scale.set(size * 1.4, size * 1.4, 1);
    s.renderOrder = 997;
    this.add(s, 0.05);
  }

  sparks(x, y, z, color = 0xffe14d, n = 5, speed = 5) {
    const mat = basic(color);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(sparkGeo, mat);
      m.position.set(x, y, z);
      const v = new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed);
      this.add(m, 0.35 + Math.random() * 0.2, (it, dt) => {
        v.y -= 18 * dt;
        m.position.addScaledVector(v, dt);
        m.scale.setScalar(it.life / it.max);
      });
    }
  }

  // Gegner besiegt: Staubwolke am Boden
  derez(x, z, h = 1.8) {
    for (let i = 0; i < 6; i++) this.puff(x + (Math.random() - 0.5) * 0.8, 0.2 + Math.random() * h * 0.4, z + (Math.random() - 0.5) * 0.8, 1.4, 0.7);
  }

  // Staub-/Rauchwölkchen (Einschläge, Landungen)
  puff(x, y, z, size = 0.5, life = 0.45) {
    const mat = new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0.55 });
    const s = new THREE.Sprite(mat);
    s.position.set(x, y, z);
    const vy = 0.4 + Math.random() * 0.5;
    this.add(s, life, (it, dt) => {
      const t = 1 - it.life / it.max;
      s.scale.setScalar(size * (0.4 + t));
      s.position.y += vy * dt;
      mat.opacity = 0.55 * (1 - t);
    });
  }

  // Schockwelle eines Nahkampftreffers: Ring in Schlagrichtung, Lichtblitz, Speedlines
  shock(x, y, z, dx, dz, s = 1) {
    const yaw = Math.atan2(dx, dz);
    for (let k = 0; k < (s > 1 ? 2 : 1); k++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xd9efff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
      const r = new THREE.Mesh(ringGeo, mat);
      r.position.set(x + dx * 0.25 * k, y, z + dz * 0.25 * k);
      r.rotation.y = yaw;
      const life = 0.22 + k * 0.08;
      this.add(r, life, (it) => {
        const t = 1 - it.life / it.max;
        r.scale.setScalar((0.2 + t * 1.3) * s);
        r.position.x += dx * 0.06 * s; r.position.z += dz * 0.06 * s;
        mat.opacity = 0.85 * (1 - t);
        if (it.life <= 0) mat.dispose();
      });
    }
    this.flash(new THREE.Vector3(x, y, z), 0.5 * s);
    const n = Math.round(3 + s * 3);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(unitBox, basic(0xeaf6ff));
      const ox = (Math.random() - 0.5) * 0.7 * s, oy = (Math.random() - 0.5) * 0.7 * s;
      const len = 0.5 + Math.random() * 0.8 * s;
      m.position.set(x - dz * ox, y + oy, z + dx * ox);
      m.rotation.y = yaw;
      m.scale.set(0.02, 0.02, len);
      const sp = 9 + Math.random() * 8;
      this.add(m, 0.12 + Math.random() * 0.08, (it, dt) => {
        m.position.x += dx * sp * dt; m.position.z += dz * sp * dt;
        m.scale.z = len * (it.life / it.max);
      });
    }
  }

  boom(x, z, radius) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, depthWrite: false });
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat);
    s.position.set(x, 0.8, z);
    this.add(s, 0.45, (it) => {
      const t = 1 - it.life / it.max;
      s.scale.setScalar(0.3 + radius * Math.min(1, t * 2.5));
      mat.opacity = 1 - t;
      if (it.life <= 0) { s.geometry.dispose(); mat.dispose(); }
    });
    const mat2 = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, depthWrite: false });
    const s2 = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), mat2);
    s2.position.set(x, 1.0, z);
    this.add(s2, 0.3, (it) => {
      const t = 1 - it.life / it.max;
      s2.scale.setScalar(0.2 + radius * 0.6 * Math.min(1, t * 3));
      mat2.opacity = 1 - t;
      if (it.life <= 0) { s2.geometry.dispose(); mat2.dispose(); }
    });
    this.sparks(x, 1, z, 0xffc070, 12, 11);
    this.ring(x, z, radius * 1.1, 0xffa040);
  }

  ring(x, z, radius, color = 0x29e0ff, y = 0.15) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const r = new THREE.Mesh(ringGeo, mat);
    r.rotation.x = -Math.PI / 2;
    r.position.set(x, y, z);
    this.add(r, 0.35, (it) => {
      const t = 1 - it.life / it.max;
      r.scale.setScalar(0.3 + radius * t);
      mat.opacity = 1 - t;
      if (it.life <= 0) mat.dispose();
    });
  }

  // Luftwelle hinter Kugeln in der Zeitlupe
  ripple(x, y, z, yaw, color = 0xd6ffe3) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    const r = new THREE.Mesh(rippleGeo, mat);
    r.position.set(x, y, z);
    r.rotation.y = yaw;
    this.add(r, 0.5, (it) => {
      const t = 1 - it.life / it.max;
      r.scale.setScalar(0.1 + t * 0.5);
      mat.opacity = 0.5 * (1 - t);
      if (it.life <= 0) mat.dispose();
    });
  }

  dust(x, z) {
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; this.puff(x + Math.cos(a) * 0.5, 0.15, z + Math.sin(a) * 0.5, 0.9, 0.5); }
  }

  // Nachbild einer Figur (Dash, Flip, Zeitlupe)
  ghost(model, color = 0x3dff7a) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    const g = new THREE.Group();
    g.position.copy(model.root.position);
    g.rotation.copy(model.root.rotation);
    const c = model.spin.clone(true);
    c.traverse((o) => { if (o.isMesh) o.material = mat; });
    g.add(c);
    this.add(g, 0.28, (it) => {
      mat.opacity = 0.35 * (it.life / it.max);
      if (it.life <= 0) mat.dispose();
    });
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      if (it.update) it.update(it, dt);
      if (it.life <= 0) {
        this.scene.remove(it.obj);
        if (it.obj.isSprite) it.obj.material.dispose();
        this.items.splice(i, 1);
      }
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.hurt = Math.max(0, this.hurt - dt * 3);
  }
}
