import * as THREE from 'three';
import { WORLD } from './config.js';
import { RNG } from './rng.js';
import { stdMat } from './models.js';

function windowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128);
  const rng = new RNG(7);
  for (let y = 2; y < 128; y += 6) for (let x = 2; x < 64; x += 5) {
    if (!rng.chance(0.32)) continue;
    const v = rng.next();
    g.fillStyle = v < 0.7 ? `rgba(40,255,120,${0.35 + rng.next() * 0.5})` : `rgba(220,255,230,${0.4 + rng.next() * 0.4})`;
    g.fillRect(x, y, 3, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

// Nächtliche Stadt unter dem Tower (bewegt sich pro Stockwerk nach oben)
export function makeCity() {
  const group = new THREE.Group();
  const rng = new RNG(4242);
  const c = WORLD / 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), stdMat(0x030504, { rough: 0.9 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(c, 0, c);
  group.add(ground);
  const roadMat = new THREE.MeshBasicMaterial({ color: 0x06331a });
  for (let i = -6; i <= 6; i++) {
    const r1 = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1200), roadMat);
    r1.rotation.x = -Math.PI / 2; r1.position.set(c + i * 70 + 35, 0.05, c); group.add(r1);
    const r2 = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1.5), roadMat);
    r2.rotation.x = -Math.PI / 2; r2.position.set(c, 0.05, c + i * 70 + 35); group.add(r2);
  }
  const N = 260;
  const mat = stdMat(0x0a110d, { rough: 0.25, metal: 0.7, emissive: 0xffffff, emissiveMap: windowTexture(), emissiveIntensity: 1.1 });
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), s = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < N * 3 && n < N; i++) {
    const a = rng.range(0, Math.PI * 2), rad = rng.range(60, 420);
    const x = c + Math.cos(a) * rad, z = c + Math.sin(a) * rad;
    if (((x - c + 35) % 70 + 70) % 70 < 14 || ((z - c + 35) % 70 + 70) % 70 < 14) continue;
    const w = rng.range(10, 24), d = rng.range(10, 24), h = rng.chance(0.12) ? rng.range(60, 110) : rng.range(10, 50);
    pos.set(x, h / 2, z); s.set(w, h, d); m4.compose(pos, q, s);
    im.setMatrixAt(n, m4);
    n++;
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  group.add(im);
  return group;
}

export function makeTower() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(WORLD + 0.4, 1, WORLD + 0.4), stdMat(0x07100b, { rough: 0.1, metal: 0.9 }));
  m.position.set(WORLD / 2, -0.5, WORLD / 2);
  return m;
}
