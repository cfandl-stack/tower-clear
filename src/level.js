import * as THREE from 'three';
import { CELL, GRID, WALL_H, TOP_FLOOR, THEMES, themeFor } from './config.js';
import { RNG } from './rng.js';
import { stdMat, makeDeco, makeTextSprite } from './models.js';

export const FREE = 0, WALL = 1, BORDER = 2, OBST = 3, PILLAR = 4;
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Level {
  constructor(floor, seed) {
    this.floor = floor;
    this.seed = seed;
    this.themeId = themeFor(floor);
    this.theme = THEMES[this.themeId];
    this.grid = new Uint8Array(GRID * GRID);
    const rng = new RNG(seed);
    this.generate(rng);
    this.group = new THREE.Group();
    this.build(rng);
  }

  // ---------- Gitter-Abfragen ----------
  idx(cx, cz) { return cz * GRID + cx; }
  cell(cx, cz) {
    if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return BORDER;
    return this.grid[cz * GRID + cx];
  }
  set(cx, cz, v) { this.grid[cz * GRID + cx] = v; }
  solid(cx, cz) { return this.cell(cx, cz) !== FREE; }
  wallOnly(cx, cz) { const v = this.cell(cx, cz); return v === WALL || v === BORDER || v === PILLAR; }
  solidAt(x, z) { return this.solid(Math.floor(x / CELL), Math.floor(z / CELL)); }

  // ---------- Generierung ----------
  generate(rng) {
    const G = GRID;
    for (let i = 0; i < G; i++) {
      this.set(i, 0, BORDER); this.set(i, G - 1, BORDER); this.set(0, i, BORDER); this.set(G - 1, i, BORDER);
    }
    this.startCell = { x: 2, z: 2 };
    this.exitCell = { x: G - 3, z: G - 3 };
    if (this.floor === 0) this.genLobby(rng); else this.genRooms(rng);
    for (let z = 1; z <= 4; z++) for (let x = 1; x <= 4; x++) this.set(x, z, FREE);
    for (let z = G - 5; z <= G - 2; z++) for (let x = G - 5; x <= G - 2; x++) this.set(x, z, FREE);
    this.ensureConnected(rng);
    this.startDist = this.bfs([[this.startCell.x, this.startCell.z]]);
    this.freeCells = [];
    for (let z = 1; z < G - 1; z++) for (let x = 1; x < G - 1; x++) {
      if (this.cell(x, z) === FREE && this.startDist[this.idx(x, z)] >= 0) this.freeCells.push([x, z]);
    }
    const sx = (this.startCell.x + 0.5) * CELL, sz = (this.startCell.z + 0.5) * CELL;
    this.spawn = [{ x: sx - 0.9, z: sz }, { x: sx + 0.9, z: sz }];
    this.exit = { x: (this.exitCell.x + 0.5) * CELL, z: (this.exitCell.z + 0.5) * CELL };
    this.center = { x: (G / 2) * CELL, z: (G / 2) * CELL };
  }

  genRooms(rng) {
    const leaves = [];
    const split = (r, depth) => {
      const canV = r.w >= 10, canH = r.h >= 10;
      if (depth >= 4 || (!canV && !canH) || (depth >= 2 && rng.chance(0.25))) { leaves.push(r); return; }
      const vertical = canV && (!canH || r.w > r.h || (r.w === r.h && rng.chance(0.5)));
      if (vertical) {
        const sx = r.x + rng.int(4, r.w - 5);
        for (let z = r.z; z < r.z + r.h; z++) this.set(sx, z, WALL);
        const doors = r.h > 12 ? 2 : 1;
        for (let i = 0; i < doors; i++) { const dz = r.z + rng.int(1, r.h - 3); this.set(sx, dz, FREE); this.set(sx, dz + 1, FREE); }
        split({ x: r.x, z: r.z, w: sx - r.x, h: r.h }, depth + 1);
        split({ x: sx + 1, z: r.z, w: r.x + r.w - sx - 1, h: r.h }, depth + 1);
      } else {
        const sz = r.z + rng.int(4, r.h - 5);
        for (let x = r.x; x < r.x + r.w; x++) this.set(x, sz, WALL);
        const doors = r.w > 12 ? 2 : 1;
        for (let i = 0; i < doors; i++) { const dx = r.x + rng.int(1, r.w - 3); this.set(dx, sz, FREE); this.set(dx + 1, sz, FREE); }
        split({ x: r.x, z: r.z, w: r.w, h: sz - r.z }, depth + 1);
        split({ x: r.x, z: sz + 1, w: r.w, h: r.z + r.h - sz - 1 }, depth + 1);
      }
    };
    split({ x: 1, z: 1, w: GRID - 2, h: GRID - 2 }, 0);
    this.rooms = leaves;
    for (const r of leaves) {
      const n = Math.floor((r.w * r.h) / 12);
      for (let i = 0; i < n * 3 && n > 0; i++) {
        const cx = r.x + rng.int(1, Math.max(1, r.w - 2));
        const cz = r.z + rng.int(1, Math.max(1, r.h - 2));
        if (this.inZone(cx, cz)) continue;
        let ok = true;
        for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) if (this.cell(cx + dx, cz + dz) !== FREE) { ok = false; break; }
        if (ok) this.set(cx, cz, OBST);
      }
    }
  }

  genLobby(rng) {
    for (const x of [6, 11, 14, 19]) for (const z of [6, 11, 14, 19]) this.set(x, z, PILLAR);
    for (let i = 0; i < 10; i++) {
      const cx = rng.int(3, GRID - 4), cz = rng.int(3, GRID - 4);
      if (this.inZone(cx, cz)) continue;
      let ok = true;
      for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) if (this.cell(cx + dx, cz + dz) !== FREE) { ok = false; break; }
      if (ok) this.set(cx, cz, OBST);
    }
    this.rooms = [{ x: 1, z: 1, w: GRID - 2, h: GRID - 2 }];
  }

  inZone(cx, cz) {
    return (cx <= 5 && cz <= 5) || (cx >= GRID - 6 && cz >= GRID - 6);
  }

  ensureConnected(rng) {
    for (let iter = 0; iter < 300; iter++) {
      const d = this.bfs([[this.startCell.x, this.startCell.z]]);
      const cands = [];
      for (let z = 1; z < GRID - 1; z++) for (let x = 1; x < GRID - 1; x++) {
        const v = this.cell(x, z);
        if (v === FREE || v === BORDER) continue;
        const pairs = [[[x - 1, z], [x + 1, z]], [[x, z - 1], [x, z + 1]]];
        for (const [a, b] of pairs) {
          if (this.cell(a[0], a[1]) !== FREE || this.cell(b[0], b[1]) !== FREE) continue;
          const ra = d[this.idx(a[0], a[1])] >= 0, rb = d[this.idx(b[0], b[1])] >= 0;
          if (ra !== rb) { cands.push([x, z]); break; }
        }
      }
      if (!cands.length) return;
      const [x, z] = rng.pick(cands);
      this.set(x, z, FREE);
    }
  }

  bfs(sources) {
    const dist = new Int16Array(GRID * GRID).fill(-1);
    const q = [];
    for (const [x, z] of sources) {
      if (x < 0 || z < 0 || x >= GRID || z >= GRID) continue;
      const i = this.idx(x, z);
      if (dist[i] !== -1) continue;
      dist[i] = 0; q.push(i);
    }
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % GRID, z = (i / GRID) | 0, d = dist[i] + 1;
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS8[k][0], nz = z + DIRS8[k][1];
        if (this.solid(nx, nz)) continue;
        const ni = this.idx(nx, nz);
        if (dist[ni] !== -1) continue;
        dist[ni] = d; q.push(ni);
      }
    }
    return dist;
  }

  // Richtung zum günstigsten Nachbarfeld im Flussfeld
  flowStep(flow, x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const cur = flow[this.idx(Math.max(0, Math.min(GRID - 1, cx)), Math.max(0, Math.min(GRID - 1, cz)))];
    let best = cur < 0 ? 32767 : cur, bx = 0, bz = 0, found = false;
    for (const [dx, dz] of DIRS8) {
      const nx = cx + dx, nz = cz + dz;
      if (this.solid(nx, nz)) continue;
      if (dx && dz && (this.solid(cx + dx, cz) || this.solid(cx, cz + dz))) continue;
      const v = flow[this.idx(nx, nz)];
      if (v < 0) continue;
      if (v < best) { best = v; bx = nx; bz = nz; found = true; }
    }
    if (!found) return null;
    const tx = (bx + 0.5) * CELL - x, tz = (bz + 0.5) * CELL - z;
    const l = Math.hypot(tx, tz) || 1;
    return [tx / l, tz / l];
  }

  // ---------- Physik ----------
  raycast(ox, oz, dx, dz, maxT, wallsOnly = false) {
    const test = wallsOnly ? (x, z) => this.wallOnly(x, z) : (x, z) => this.solid(x, z);
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
    if (test(cx, cz)) return 0;
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
    const tdz = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
    let tmx = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : Infinity;
    let tmz = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : Infinity;
    let t = 0;
    for (let n = 0; n < 200; n++) {
      if (tmx < tmz) { cx += stepX; t = tmx; tmx += tdx; } else { cz += stepZ; t = tmz; tmz += tdz; }
      if (t > maxT) return maxT;
      if (test(cx, cz)) return t;
    }
    return maxT;
  }

  los(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    if (d < 0.01) return true;
    return this.raycast(ax, az, (bx - ax) / d, (bz - az) / d, d) >= d - 0.01;
  }

  // Spieler: niedrige Hindernisse kann man überspringen und darauf stehen
  collidePlayer(p, r) {
    for (let pass = 0; pass < 2; pass++) {
      const x0 = Math.floor((p.x - r) / CELL), x1 = Math.floor((p.x + r) / CELL);
      const z0 = Math.floor((p.z - r) / CELL), z1 = Math.floor((p.z + r) / CELL);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
        const v = this.cell(cx, cz);
        if (v === FREE) continue;
        if (v === OBST && this.obstH[this.idx(cx, cz)] <= p.y + 0.35) continue;
        pushOutOfBox(p, r, cx * CELL, cz * CELL, (cx + 1) * CELL, (cz + 1) * CELL);
      }
    }
  }

  // Bodenhöhe unter dem Spieler (Hindernisse, auf die man von oben kommt)
  groundAt(x, z, r, y) {
    let h = 0;
    const rr = r * 0.7;
    const x0 = Math.floor((x - rr) / CELL), x1 = Math.floor((x + rr) / CELL);
    const z0 = Math.floor((z - rr) / CELL), z1 = Math.floor((z + rr) / CELL);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      if (this.cell(cx, cz) !== OBST) continue;
      const oh = this.obstH[this.idx(cx, cz)];
      if (oh <= y + 0.35 && oh > h) h = oh;
    }
    return h;
  }

  // Steht auf der Seite -n eine Wand (für Wallrun)? n = Wandnormale
  hasWall(x, z, r, n) {
    const d = r + 0.35;
    return this.wallOnly(Math.floor((x - n[0] * d) / CELL), Math.floor((z - n[1] * d) / CELL));
  }

  collideCircle(p, r) {
    let hit = false;
    for (let pass = 0; pass < 2; pass++) {
      const x0 = Math.floor((p.x - r) / CELL), x1 = Math.floor((p.x + r) / CELL);
      const z0 = Math.floor((p.z - r) / CELL), z1 = Math.floor((p.z + r) / CELL);
      for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
        if (!this.solid(cx, cz)) continue;
        if (pushOutOfBox(p, r, cx * CELL, cz * CELL, (cx + 1) * CELL, (cz + 1) * CELL)) hit = true;
      }
    }
    return hit;
  }

  // ---------- Darstellung ----------
  build(rng) {
    const th = this.theme, G = GRID, g = this.group;
    this.obstH = new Float32Array(G * G);
    const ft = makeFloorTexture(th);
    const floorMat = stdMat(0xffffff, { map: ft.map, emissive: 0xffffff, emissiveMap: ft.glow, emissiveIntensity: 0.9, rough: 0.15, metal: 0.4 });
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(G * CELL, G * CELL), floorMat);
    fl.rotation.x = -Math.PI / 2; fl.position.set((G * CELL) / 2, 0, (G * CELL) / 2);
    g.add(fl);

    const walls = [], borders = [], obst = [], pillars = [];
    for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) {
      const v = this.cell(x, z);
      if (v === WALL) walls.push([x, z]);
      else if (v === BORDER) borders.push([x, z]);
      else if (v === OBST) obst.push([x, z]);
      else if (v === PILLAR) pillars.push([x, z]);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
    const inst = (geo, mat, list, y, scale = [1, 1, 1]) => {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, z], i) => { pos.set((x + 0.5) * CELL, y, (z + 0.5) * CELL); s.set(scale[0], scale[1], scale[2]); m4.compose(pos, q, s); im.setMatrixAt(i, m4); });
      im.instanceMatrix.needsUpdate = true;
      g.add(im);
      return im;
    };
    const wallGeo = new THREE.BoxGeometry(CELL, WALL_H, CELL);
    const wallMat = stdMat(0xffffff, { map: makeWallTexture(th.wall), rough: 0.3, metal: 0.45 });
    inst(wallGeo, wallMat, walls, WALL_H / 2);
    const trimMat = new THREE.MeshBasicMaterial({ color: th.trim });
    inst(new THREE.BoxGeometry(CELL * 1.01, 0.05, CELL * 1.01), trimMat, walls, WALL_H - 0.25);
    inst(new THREE.BoxGeometry(CELL * 1.01, 0.04, CELL * 1.01), trimMat, walls, 0.2);
    inst(new THREE.BoxGeometry(CELL, 0.1, CELL), stdMat(0x050505, { rough: 0.2, metal: 0.6 }), walls, WALL_H + 0.05);

    const lowGeo = new THREE.BoxGeometry(CELL, 0.9, CELL);
    inst(lowGeo, stdMat(darken(th.wall, 0.7), { rough: 0.25, metal: 0.5 }), borders, 0.45);
    const glassH = WALL_H - 1.2;
    const glassMat = stdMat(0x0a2a18, { transparent: true, opacity: 0.3, rough: 0.05, metal: 0.9, depthWrite: false });
    inst(new THREE.BoxGeometry(CELL, glassH, CELL), glassMat, borders, 0.9 + glassH / 2);
    inst(new THREE.BoxGeometry(CELL, 0.06, CELL), trimMat, borders, 0.93);
    inst(new THREE.BoxGeometry(CELL, 0.3, CELL), stdMat(0x0a0a0a, { rough: 0.2, metal: 0.6 }), borders, WALL_H - 0.15);
    inst(new THREE.BoxGeometry(0.12, glassH, 0.12), stdMat(0x0a0a0a, { rough: 0.2, metal: 0.7 }), borders, 0.9 + glassH / 2);

    for (const [x, z] of obst) {
      const d = makeDeco(rng.pick(th.deco), rng);
      d.position.set((x + 0.5) * CELL, 0, (z + 0.5) * CELL);
      d.rotation.y += rng.int(0, 3) * (Math.PI / 2);
      this.obstH[this.idx(x, z)] = d.userData.h;
      g.add(d);
    }
    for (const [x, z] of pillars) {
      const d = makeDeco('pillar', rng);
      d.position.set((x + 0.5) * CELL, 0, (z + 0.5) * CELL);
      g.add(d);
    }
    if (this.floor === TOP_FLOOR) {
      const pod = makeDeco('pod');
      pod.position.set(2.4, 0, 3.0);
      pod.rotation.y = Math.PI / 2;
      g.add(pod);
    }

    // Ausgang / Treppe
    const ex = new THREE.Group();
    ex.position.set(this.exit.x, 0, this.exit.z);
    this.padMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.4, depthWrite: false });
    const pad = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.4, 48), this.padMat);
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.03; ex.add(pad);
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 5, 32, 1, true), this.beamMat);
    beam.position.y = 2.5; ex.add(beam);
    const steps = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.45), stdMat(0x0a0a0a, { rough: 0.2, metal: 0.6 }));
      st.position.set(0, 0.03 + i * 0.001, -0.7 + i * 0.47); steps.add(st);
    }
    ex.add(steps);
    this.signs = [
      makeTextSprite(this.floor === 0 ? 'AUSGANG [GESPERRT]' : 'EXIT ▼ [GESPERRT]', { color: '#ff5a5a', bg: 'rgba(20,0,0,0.75)', size: 1.3 }),
      makeTextSprite(this.floor === 0 ? 'AUSGANG' : 'EXIT ▼', { color: '#7dffb0', bg: 'rgba(0,20,8,0.75)', size: 1.5 }),
    ];
    for (const s of this.signs) { s.position.y = 3.6; ex.add(s); }
    g.add(ex);
    this.exitGroup = ex;
  }

  setExitOpen(open) {
    const c = open ? 0x00ff66 : 0xff2a2a;
    this.padMat.color.setHex(c);
    this.beamMat.color.setHex(c);
    this.signs[0].visible = !open; this.signs[1].visible = open;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) { if (m.userData.shared) continue; if (m.map) m.map.dispose(); if (m.emissiveMap) m.emissiveMap.dispose(); m.dispose(); }
    });
    this.group.removeFromParent();
  }
}

export function pushOutOfBox(p, r, minX, minZ, maxX, maxZ) {
  const qx = Math.max(minX, Math.min(p.x, maxX)), qz = Math.max(minZ, Math.min(p.z, maxZ));
  const dx = p.x - qx, dz = p.z - qz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d);
  } else {
    const l = p.x - minX, rr = maxX - p.x, t = p.z - minZ, b = maxZ - p.z;
    const m = Math.min(l, rr, t, b);
    if (m === l) p.x = minX - r; else if (m === rr) p.x = maxX + r; else if (m === t) p.z = minZ - r; else p.z = maxZ + r;
  }
  return true;
}

function darken(hex, f) {
  const c = new THREE.Color(hex); c.multiplyScalar(f); return c.getHex();
}

function canvasTex(draw, w = 256, h = 256, repeat = null) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  return tex;
}

// Dunkle, glänzende Fliesen + leuchtendes Gitter (als Emissive-Map)
function makeFloorTexture(th) {
  const base = new THREE.Color(th.floor);
  const map = canvasTex((g) => {
    g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, 256, 256);
    const l = base.clone().lerp(new THREE.Color(0xffffff), 0.04);
    g.fillStyle = '#' + l.getHexString(); g.fillRect(4, 4, 120, 120); g.fillRect(132, 132, 120, 120);
    g.strokeStyle = '#000'; g.lineWidth = 3;
    g.strokeRect(0, 0, 256, 256); g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128);
  }, 256, 256, [GRID / 2, GRID / 2]);
  const glowTex = canvasTex((g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = th.grid; g.lineWidth = 2;
    g.strokeRect(1, 1, 254, 254);
    g.fillStyle = th.grid;
    for (const [x, y] of [[0, 0], [128, 0], [0, 128], [128, 128]]) g.fillRect(x - 3, y - 3, 6, 6);
  }, 256, 256, [GRID / 2, GRID / 2]);
  return { map, glow: glowTex };
}

// Wandpaneele mit Fugen
function makeWallTexture(color) {
  const base = new THREE.Color(color);
  return canvasTex((g) => {
    g.fillStyle = '#' + base.getHexString(); g.fillRect(0, 0, 128, 256);
    const d = base.clone().multiplyScalar(0.55);
    g.strokeStyle = '#' + d.getHexString(); g.lineWidth = 3;
    for (let y = 0; y <= 256; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
    g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 256); g.stroke();
    const l = base.clone().lerp(new THREE.Color(0xffffff), 0.06);
    g.fillStyle = '#' + l.getHexString();
    for (let y = 4; y < 256; y += 64) { g.fillRect(4, y, 56, 2); g.fillRect(68, y, 56, 2); }
  }, 128, 256);
}
