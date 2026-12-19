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
    const th = this.theme, G = GRID, g = this.group, W = G * CELL;
    this.obstH = new Float32Array(G * G);
    // Boden
    const floorMat = stdMat(0xffffff, { map: makeFloorTexture(th), rough: th.floorType === 'carpet' ? 0.95 : th.floorType === 'marble' ? 0.12 : 0.4, metal: 0.05 });
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, W), floorMat);
    fl.rotation.x = -Math.PI / 2; fl.position.set(W / 2, 0, W / 2);
    g.add(fl);
    // Decke mit Rasterplatten
    const ceilMat = new THREE.MeshLambertMaterial({ map: makeCeilingTexture(th), emissive: th.ceil, emissiveIntensity: 0.55 });
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(W, W), ceilMat);
    ce.rotation.x = Math.PI / 2; ce.position.set(W / 2, WALL_H, W / 2);
    g.add(ce);

    const walls = [], borders = [], obst = [], pillars = [], lights = [];
    for (let z = 0; z < G; z++) for (let x = 0; x < G; x++) {
      const v = this.cell(x, z);
      if (v === WALL) walls.push([x, z]);
      else if (v === BORDER) borders.push([x, z]);
      else if (v === OBST) obst.push([x, z]);
      else if (v === PILLAR) pillars.push([x, z]);
      if (x % 3 === 1 && z % 3 === 1 && x > 0 && z > 0 && x < G - 1 && z < G - 1 && v !== WALL) lights.push([x, z]);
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
    // Innenwände: vom Boden bis zur Decke, mit Sockelleiste
    inst(new THREE.BoxGeometry(CELL, WALL_H, CELL), stdMat(0xffffff, { map: makeWallTexture(th), rough: 0.85, metal: 0 }), walls, WALL_H / 2);
    const baseMat = stdMat(th.base, { rough: 0.5, metal: 0.1 });
    inst(new THREE.BoxGeometry(CELL + 0.03, 0.12, CELL + 0.03), baseMat, walls, 0.06);

    // Außenfassade: raumhohe Fenster, Brüstung, Pfosten
    const sillH = 0.55, glassH = WALL_H - sillH - 0.25;
    inst(new THREE.BoxGeometry(CELL, sillH, CELL), stdMat(darken(th.wall, 0.8), { rough: 0.7, metal: 0.05 }), borders, sillH / 2);
    inst(new THREE.BoxGeometry(CELL, 0.25, CELL), stdMat(darken(th.wall, 0.85), { rough: 0.7, metal: 0.05 }), borders, WALL_H - 0.125);
    const glassMat = stdMat(0x9fb6bf, { transparent: true, opacity: 0.16, rough: 0.05, metal: 0.6, depthWrite: false });
    inst(new THREE.BoxGeometry(CELL, glassH, CELL), glassMat, borders, sillH + glassH / 2);
    const frameMat = stdMat(0x3a3e42, { rough: 0.35, metal: 0.7 });
    inst(new THREE.BoxGeometry(0.1, glassH, 0.1), frameMat, borders, sillH + glassH / 2);
    inst(new THREE.BoxGeometry(CELL + 0.02, 0.06, CELL + 0.02), frameMat, borders, sillH + 0.03);

    // Deckenleuchten (leuchtende Paneele)
    const lampMat = new THREE.MeshBasicMaterial({ color: th.light });
    inst(new THREE.BoxGeometry(1.25, 0.04, 0.62), lampMat, lights, WALL_H - 0.02);

    for (const [x, z] of obst) {
      const d = makeDeco(rng.pick(th.deco), rng);
      d.position.set((x + 0.5) * CELL, 0, (z + 0.5) * CELL);
      d.rotation.y += rng.int(0, 3) * (Math.PI / 2);
      this.obstH[this.idx(x, z)] = d.userData.h;
      g.add(d);
    }
    for (const [x, z] of pillars) {
      const d = makeDeco('pillar', rng, WALL_H);
      d.position.set((x + 0.5) * CELL, 0, (z + 0.5) * CELL);
      g.add(d);
    }
    if (this.floor === TOP_FLOOR) {
      const pod = makeDeco('pod');
      pod.position.set(2.4, 0, 3.0);
      pod.rotation.y = Math.PI / 2;
      g.add(pod);
    }

    // Ausgang: Treppenhaus mit Bodenmarkierung und Notausgangs-Schild
    const ex = new THREE.Group();
    ex.position.set(this.exit.x, 0, this.exit.z);
    const stairs = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: makeStairsTexture() }));
    stairs.rotation.x = -Math.PI / 2; stairs.position.y = 0.012; ex.add(stairs);
    this.padMat = new THREE.MeshBasicMaterial({ color: 0xd23b3b, transparent: true, opacity: 0.85, depthWrite: false });
    const pad = new THREE.Mesh(new THREE.RingGeometry(2.05, 2.25, 4, 1), this.padMat);
    pad.rotation.x = -Math.PI / 2; pad.rotation.z = Math.PI / 4; pad.position.y = 0.02; ex.add(pad);
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xd23b3b, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.3, WALL_H, 4, 1, true), this.beamMat);
    beam.rotation.y = Math.PI / 4; beam.position.y = WALL_H / 2; ex.add(beam);
    this.signs = [
      makeTextSprite(this.floor === 0 ? 'AUSGANG – GESPERRT' : 'TREPPE – GESPERRT', { color: '#ffffff', bg: 'rgba(170,30,30,0.92)', size: 1.1 }),
      makeTextSprite(this.floor === 0 ? 'AUSGANG ►' : 'TREPPE ▼', { color: '#ffffff', bg: 'rgba(20,140,70,0.95)', size: 1.3 }),
    ];
    for (const sg of this.signs) { sg.position.y = 3.4; ex.add(sg); }
    g.add(ex);
    this.exitGroup = ex;
  }

  setExitOpen(open) {
    const c = open ? 0x2fbf62 : 0xd23b3b;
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

// ---------- Texturen (prozedural, realistisch) ----------
const hex = (c) => '#' + new THREE.Color(c).getHexString();
function shade(c, f) { const k = new THREE.Color(c); k.multiplyScalar(f); return '#' + k.getHexString(); }
function speckle(g, w, h, n, alpha, light = true) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = light ? `rgba(255,255,255,${Math.random() * alpha})` : `rgba(0,0,0,${Math.random() * alpha})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

// Eine Textur deckt 4 m x 4 m ab
function makeFloorTexture(th) {
  const S = 512, rep = (GRID * CELL) / 4;
  const c = th.floor;
  return canvasTex((g) => {
    g.fillStyle = hex(c); g.fillRect(0, 0, S, S);
    switch (th.floorType) {
      case 'wood': {
        const rows = 16, rh = S / rows;
        for (let r = 0; r < rows; r++) {
          let x = -Math.random() * 200;
          while (x < S) {
            const len = 140 + Math.random() * 180;
            g.fillStyle = shade(c, 0.82 + Math.random() * 0.3); g.fillRect(x, r * rh, len, rh);
            for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(40,20,5,${0.05 + Math.random() * 0.08})`; g.fillRect(x, r * rh + Math.random() * rh, len, 1); }
            g.fillStyle = 'rgba(20,10,0,0.55)'; g.fillRect(x, r * rh, 2, rh);
            x += len;
          }
          g.fillStyle = 'rgba(20,10,0,0.5)'; g.fillRect(0, r * rh, S, 1.5);
        }
        break;
      }
      case 'carpet': {
        speckle(g, S, S, 26000, 0.09, true); speckle(g, S, S, 26000, 0.12, false);
        const t = S / 8;
        for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.035)'; g.fillRect(i * t, j * t, t, t); }
        g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1;
        for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
        break;
      }
      case 'tile': case 'raised': {
        const n = th.floorType === 'tile' ? 8 : 6, t = S / n;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          g.fillStyle = shade(c, 0.95 + Math.random() * 0.08); g.fillRect(i * t, j * t, t, t);
          if (th.floorType === 'raised' && Math.random() < 0.2) { // gelochte Lüftungsplatte
            g.fillStyle = 'rgba(0,0,0,0.35)';
            for (let a = 6; a < t - 4; a += 7) for (let b = 6; b < t - 4; b += 7) g.fillRect(i * t + a, j * t + b, 2.5, 2.5);
          }
        }
        speckle(g, S, S, 6000, 0.06, false);
        g.strokeStyle = th.floorType === 'tile' ? 'rgba(80,85,85,0.6)' : 'rgba(20,22,24,0.7)'; g.lineWidth = th.floorType === 'tile' ? 2 : 3;
        for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
        break;
      }
      case 'marble': {
        const n = 4, t = S / n;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
          g.fillStyle = shade(c, 0.94 + Math.random() * 0.1); g.fillRect(i * t, j * t, t, t);
          for (let v = 0; v < 3; v++) {
            g.strokeStyle = `rgba(90,80,70,${0.1 + Math.random() * 0.15})`; g.lineWidth = 0.6 + Math.random() * 1.2;
            g.beginPath(); let x = i * t + Math.random() * t, y = j * t;
            g.moveTo(x, y);
            for (let k = 0; k < 8; k++) { x += (Math.random() - 0.45) * 30; y += t / 8; g.lineTo(Math.max(i * t, Math.min(i * t + t, x)), y); }
            g.stroke();
          }
        }
        g.strokeStyle = 'rgba(60,55,50,0.35)'; g.lineWidth = 1.5;
        for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * t, 0); g.lineTo(i * t, S); g.moveTo(0, i * t); g.lineTo(S, i * t); g.stroke(); }
        break;
      }
    }
  }, S, S, [rep, rep]);
}

// Verputzte Wand (bzw. Metallpaneele im Serverraum), eine Textur pro Wandseite 2 m x Raumhöhe
function makeWallTexture(th) {
  const c = th.wall;
  return canvasTex((g, w, h) => {
    g.fillStyle = hex(c); g.fillRect(0, 0, w, h);
    speckle(g, w, h, 5000, 0.05, true); speckle(g, w, h, 5000, 0.06, false);
    // leichter Verlauf: oben heller (Deckenlicht), unten dunkler
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, 'rgba(255,255,255,0.10)'); grd.addColorStop(0.7, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,0.14)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (th.floorType === 'raised') {
      g.strokeStyle = 'rgba(30,34,38,0.55)'; g.lineWidth = 2;
      for (let y = 0; y <= h; y += h / 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    } else if (th.floorType === 'marble') {
      g.strokeStyle = 'rgba(70,60,50,0.3)'; g.lineWidth = 1.5;
      for (let y = 0; y <= h; y += h / 5) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    }
  }, 128, 384);
}

// Rasterdecke 60 cm
function makeCeilingTexture(th) {
  const S = 256, rep = (GRID * CELL) / 2.4;
  return canvasTex((g) => {
    g.fillStyle = hex(th.ceil); g.fillRect(0, 0, S, S);
    speckle(g, S, S, 9000, 0.05, false);
    g.strokeStyle = 'rgba(120,125,130,0.55)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, S); g.moveTo(0, i * 64); g.lineTo(S, i * 64); g.stroke(); }
  }, S, S, [rep, rep]);
}

// Draufsicht auf eine Treppe nach unten
function makeStairsTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 10; i++) {
    const v = 150 - i * 13;
    g.fillStyle = `rgb(${v},${v + 2},${v + 4})`; g.fillRect(16, 16 + i * 22.4, 224, 22.4);
    g.fillStyle = 'rgba(255,210,60,0.8)'; g.fillRect(16, 16 + i * 22.4, 224, 3);
  }
  // Warnstreifen am Rand
  g.save(); g.beginPath(); g.rect(0, 0, 256, 256); g.rect(16, 16, 224, 224); g.clip('evenodd');
  for (let k = -256; k < 512; k += 24) { g.fillStyle = (k / 24) % 2 ? '#1b1b1b' : '#f2c230'; g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 12, 0); g.lineTo(k + 268, 256); g.lineTo(k + 256, 256); g.fill(); }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
