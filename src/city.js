import * as THREE from 'three';
import { WORLD } from './config.js';
import { RNG } from './rng.js';
import { toonMat } from './models.js';

// Stadt unter dem Tower (bewegt sich pro Stockwerk nach oben) + Wolken
export function makeCity() {
  const group = new THREE.Group();
  const rng = new RNG(4242);
  const c = WORLD / 2;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), toonMat(0x8a9a7b));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(c, 0, c);
  group.add(ground);
  // Straßen
  const roadMat = toonMat(0x4a4f57);
  for (let i = -6; i <= 6; i++) {
    const r1 = new THREE.Mesh(new THREE.PlaneGeometry(12, 1200), roadMat);
    r1.rotation.x = -Math.PI / 2; r1.position.set(c + i * 70 + 35, 0.05, c); group.add(r1);
    const r2 = new THREE.Mesh(new THREE.PlaneGeometry(1200, 12), roadMat);
    r2.rotation.x = -Math.PI / 2; r2.position.set(c, 0.05, c + i * 70 + 35); group.add(r2);
  }
  const colors = [0xf4a259, 0x5b8e7d, 0xbc4b51, 0x8cb8ff, 0xf4e285, 0xa78bfa, 0xe9e9e9, 0x6fa8dc, 0xffadad];
  const N = 260;
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), toonMat(0xffffff), N);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), s = new THREE.Vector3();
  const col = new THREE.Color();
  let n = 0;
  for (let i = 0; i < N * 3 && n < N; i++) {
    const a = rng.range(0, Math.PI * 2), rad = rng.range(60, 420);
    const x = c + Math.cos(a) * rad, z = c + Math.sin(a) * rad;
    if (((x - c + 35) % 70 + 70) % 70 < 14 || ((z - c + 35) % 70 + 70) % 70 < 14) continue;
    const w = rng.range(10, 24), d = rng.range(10, 24), h = rng.chance(0.12) ? rng.range(60, 110) : rng.range(10, 50);
    pos.set(x, h / 2, z); s.set(w, h, d); m4.compose(pos, q, s);
    im.setMatrixAt(n, m4);
    im.setColorAt(n, col.setHex(rng.pick(colors)));
    n++;
  }
  im.count = n;
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  group.add(im);
  return group;
}

export function makeTower() {
  const m = new THREE.Mesh(new THREE.BoxGeometry(WORLD + 0.4, 1, WORLD + 0.4), toonMat(0x5f8fbf));
  m.position.set(WORLD / 2, -0.5, WORLD / 2);
  return m;
}

export function makeClouds() {
  const group = new THREE.Group();
  const rng = new RNG(99);
  const mat = toonMat(0xffffff, { fog: false });
  const geo = new THREE.SphereGeometry(1, 12, 8);
  for (let i = 0; i < 22; i++) {
    const cl = new THREE.Group();
    const a = rng.range(0, Math.PI * 2), r = rng.range(90, 300);
    cl.position.set(WORLD / 2 + Math.cos(a) * r, rng.range(10, 45), WORLD / 2 + Math.sin(a) * r);
    const k = rng.int(3, 5);
    for (let j = 0; j < k; j++) {
      const s = new THREE.Mesh(geo, mat);
      const sc = rng.range(5, 10);
      s.scale.set(sc * 1.3, sc * 0.7, sc);
      s.position.set(j * 7 - k * 3.5, rng.range(-1, 2), rng.range(-3, 3));
      cl.add(s);
    }
    group.add(cl);
  }
  return group;
}
