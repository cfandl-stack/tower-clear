import * as THREE from 'three';
import { toonMat } from './models.js';

const texCache = new Map();
function wordTexture(word, color, burst) {
  const key = word + '|' + color + '|' + burst;
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  if (burst) {
    g.fillStyle = burst; g.strokeStyle = '#111'; g.lineWidth = 5;
    g.beginPath();
    const n = 12;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2;
      const r = i % 2 ? 36 : 60;
      const x = 128 + Math.cos(a) * r * 1.9, y = 64 + Math.sin(a) * r;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); g.fill(); g.stroke();
  }
  g.font = '62px Bangers, Impact, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#111'; g.strokeText(word, 128, 68);
  g.fillStyle = color; g.fillText(word, 128, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const tracerMats = {};
function tracerMat(color) {
  if (!tracerMats[color]) tracerMats[color] = new THREE.MeshBasicMaterial({ color });
  return tracerMats[color];
}
const sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const flashTex = (() => wordTexture('', '#fff', '#ffe14d'))();

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.shake = 0;
    this.impact = 0;
  }

  add(obj, life, update) {
    this.scene.add(obj);
    this.items.push({ obj, life, max: life, update });
  }

  text(word, x, y, z, { color = '#ffe14d', burst = null, scale = 1.3, life = 0.8, rise = 1.4 } = {}) {
    const mat = new THREE.SpriteMaterial({ map: wordTexture(word, color, burst), transparent: true, depthTest: false });
    const s = new THREE.Sprite(mat);
    s.position.set(x + (Math.random() - 0.5) * 0.6, y, z + (Math.random() - 0.5) * 0.6);
    s.renderOrder = 999;
    this.add(s, life, (it, dt) => {
      const t = 1 - it.life / it.max;
      const pop = t < 0.15 ? t / 0.15 * 1.25 : 1.25 - Math.min(0.25, (t - 0.15) * 1.5);
      s.scale.set(2 * scale * pop, scale * pop, 1);
      s.position.y += rise * dt;
      mat.opacity = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
    });
  }

  number(n, x, y, z, color = '#ffffff') {
    this.text(String(Math.round(n)), x, y, z, { color, scale: 0.7, life: 0.6, rise: 1.8 });
  }

  tracer(a, b, color = 0xfff3a0, width = 0.07) {
    const len = a.distanceTo(b);
    if (len < 0.05) return;
    const m = new THREE.Mesh(unitBox, tracerMat(color));
    m.scale.set(width, width, len);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    this.add(m, 0.06);
  }

  flash(pos, size = 0.6) {
    const mat = new THREE.SpriteMaterial({ map: flashTex, transparent: true, depthTest: false });
    const s = new THREE.Sprite(mat);
    s.position.copy(pos);
    s.scale.set(size * 2, size, 1);
    s.material.rotation = Math.random() * Math.PI;
    s.renderOrder = 997;
    this.add(s, 0.05);
  }

  sparks(x, y, z, color = 0xffe14d, n = 5, speed = 5) {
    const mat = tracerMat(color);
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

  boom(x, z, radius) {
    const mat = toonMat(0xff8c1a, { transparent: true, emissive: 0xff5a00, emissiveIntensity: 0.6 });
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), mat);
    s.position.set(x, 0.8, z);
    this.add(s, 0.45, (it) => {
      const t = 1 - it.life / it.max;
      s.scale.setScalar(0.3 + radius * Math.min(1, t * 2.5));
      mat.opacity = 1 - t;
      if (it.life <= 0) { s.geometry.dispose(); mat.dispose(); }
    });
    const mat2 = toonMat(0xffe14d, { transparent: true });
    const s2 = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), mat2);
    s2.position.set(x, 1.0, z);
    this.add(s2, 0.3, (it) => {
      const t = 1 - it.life / it.max;
      s2.scale.setScalar(0.2 + radius * 0.6 * Math.min(1, t * 3));
      mat2.opacity = 1 - t;
      if (it.life <= 0) { s2.geometry.dispose(); mat2.dispose(); }
    });
    this.sparks(x, 1, z, 0x333333, 10, 10);
    this.text(Math.random() < 0.5 ? 'KABUMM!' : 'BOOM!', x, 2.6, z, { color: '#ffef5a', burst: '#ff4d2e', scale: 2.2, life: 0.9 });
  }

  ring(x, z, radius, color = 0x4cc9ff) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const r = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), mat);
    r.rotation.x = -Math.PI / 2;
    r.position.set(x, 0.15, z);
    this.add(r, 0.35, (it) => {
      const t = 1 - it.life / it.max;
      r.scale.setScalar(0.3 + radius * t);
      mat.opacity = 1 - t;
      if (it.life <= 0) { r.geometry.dispose(); mat.dispose(); }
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
    this.impact = Math.max(0, this.impact - dt);
  }
}
