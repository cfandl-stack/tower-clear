import * as THREE from 'three';
import { ENEMIES, ENEMY_TYPES, lerpAngle } from './config.js';
import { makeEnemyModel, animateHumanoid, setFlash } from './models.js';

const barBgMat = new THREE.SpriteMaterial({ color: 0x111111, depthTest: false });
const barFgMat = new THREE.SpriteMaterial({ color: 0xff3b3b, depthTest: false });

export class Enemy {
  constructor(id, type, x, z, scale, scene) {
    this.id = id;
    this.type = type;
    this.ti = ENEMY_TYPES.indexOf(type);
    this.def = ENEMIES[type];
    this.x = x; this.z = z; this.vx = 0; this.vz = 0;
    this.rot = Math.random() * Math.PI * 2;
    const sc = scale || { hp: 1, dmg: 1 };
    this.maxHp = Math.round(this.def.hp * sc.hp); this.hp = this.maxHp;
    this.dmg = this.def.dmg * sc.dmg;
    this.r = this.def.r;
    this.alert = false; this.state = 'move'; this.timer = 0; this.cd = 0.5 + Math.random();
    this.stun = 0; this.flash = 0; this.flags = 0; this.hpFrac = 1; this.shootT = 0;
    this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = 0;
    this.kb = type === 'brute' ? 0.35 : type === 'boss' ? 0.08 : 1;
    this.phaseT = 3; this.summonT = 12; this.burst = 0;
    this.netX = x; this.netZ = z; this.netRot = this.rot;
    this.dead = false; this.moving = false;
    this.model = makeEnemyModel(type);
    this.model.root.position.set(x, 0, z);
    scene.add(this.model.root);
    const h = 2.05 * (this.model.size || 1) + 0.2;
    const w = type === 'boss' ? 0 : 0.9 * Math.max(1, this.model.size * 0.8);
    this.barW = w;
    this.barBg = new THREE.Sprite(barBgMat); this.barBg.scale.set(w + 0.06, 0.14, 1); this.barBg.position.y = h;
    this.barFg = new THREE.Sprite(barFgMat); this.barFg.center.set(0, 0.5); this.barFg.scale.set(w, 0.09, 1);
    this.barFg.position.set(-w / 2, h, 0);
    this.barBg.renderOrder = 990; this.barFg.renderOrder = 991;
    this.barBg.visible = this.barFg.visible = false;
    this.model.root.add(this.barBg, this.barFg);
  }

  computeFlags() {
    return (this.state === 'windup' || this.state === 'chargeWind' ? 1 : 0) |
      (this.stun > 0 ? 2 : 0) |
      (this.state === 'fuse' ? 4 : 0) |
      (this.state === 'attack' || this.shootT > 0 || this.state === 'charge' ? 8 : 0) |
      (this.moving ? 16 : 0);
  }

  updateVisual(dt, wdt, isHost, time) {
    if (!isHost) {
      const k = 1 - Math.exp(-15 * dt);
      this.x += (this.netX - this.x) * k;
      this.z += (this.netZ - this.z) * k;
      this.rot = lerpAngle(this.rot, this.netRot, k);
    } else {
      this.hpFrac = this.hp / this.maxHp;
      this.flags = this.computeFlags();
    }
    const fl = this.flags;
    const m = this.model;
    m.root.position.set(this.x, 0, this.z);
    m.root.rotation.y = this.rot;
    animateHumanoid(m, wdt, {
      moving: (fl & 16) !== 0, speed: this.def.speed / 3.5,
      armed: this.type === 'guard', windup: (fl & 1) !== 0, punch: (fl & 8) !== 0 && this.type !== 'guard', firing: (fl & 8) !== 0,
    });
    m.body.rotation.z = fl & 2 ? Math.sin(time * 25) * 0.18 : 0;
    if (this.type === 'bomber') m.root.visible = Math.random() > 0.04; // Virus flackert
    this.flash = Math.max(0, this.flash - dt);
    const blink = (fl & 4) !== 0 && Math.floor(time * 12) % 2 === 0;
    setFlash(m, this.flash > 0 || blink);
    if (m.fuse) m.fuse.visible = Math.floor(time * 8) % 2 === 0 || (fl & 4) !== 0;
    const show = this.hpFrac < 0.999 && this.barW > 0;
    this.barBg.visible = this.barFg.visible = show;
    if (show) this.barFg.scale.x = Math.max(0.001, this.barW * this.hpFrac);
  }

  dispose(scene) {
    scene.remove(this.model.root);
    this.model.root.traverse((o) => {
      if (o.material && !o.material.userData.shared && o.material !== barBgMat && o.material !== barFgMat) o.material.dispose();
    });
  }
}

function physics(e, g, dt) {
  e.x += e.vx * dt; e.z += e.vz * dt;
  const k = Math.exp(-6 * dt);
  e.vx *= k; e.vz *= k;
  g.collideEnemy(e);
}

// ---------- KI (läuft nur beim Host) ----------
export function enemyAI(e, g, dt) {
  const d = e.def;
  e.cd -= dt;
  e.shootT = Math.max(0, e.shootT - dt);
  e.moving = false;
  if (e.state === 'fuse') {
    e.timer -= dt;
    if (e.timer <= 0) g.bomberExplode(e);
    physics(e, g, dt);
    return;
  }
  if (e.stun > 0) {
    e.stun -= dt;
    if (e.state !== 'charge') e.state = 'move';
    physics(e, g, dt);
    return;
  }
  const tgt = g.targetFor(e);
  if (!tgt) { physics(e, g, dt); return; }
  let dx = tgt.x - e.x, dz = tgt.z - e.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  dx /= dist; dz /= dist;
  if (!e.alert) {
    if (dist < 5 || (dist < 15 && g.level.los(e.x, e.z, tgt.x, tgt.z))) g.alertEnemy(e);
    else { physics(e, g, dt); return; }
  }
  const los = dist < 30 && g.level.los(e.x, e.z, tgt.x, tgt.z);
  let mx = 0, mz = 0, face = null, spd = d.speed;

  switch (d.kind) {
    case 'melee':
    case 'brute': {
      if (e.state === 'windup') {
        e.timer -= dt; face = [dx, dz];
        if (e.timer <= 0) {
          e.state = 'attack'; e.timer = 0.3;
          if (d.kind === 'brute') {
            // Stampfer: Schockwelle am Boden, Springen weicht aus
            for (const p of g.players) if (g.isTargetable(p) && g.reach(p, 0.6) && Math.hypot(p.x - e.x, p.z - e.z) < d.range + 0.6) g.hurtPlayer(p, e.dmg, e.x, e.z);
            g.fxAll({ k: 'ring', x: e.x, z: e.z, r: d.range + 0.4, c: 0xff5a5a });
            g.fxAll({ k: 'text', x: e.x, z: e.z, w: 'STAMPF', c: '#ff8080' });
          } else if (dist < d.range + 0.5 && g.reach(tgt, 1.3)) {
            g.hurtPlayer(tgt, e.dmg, e.x, e.z);
          }
        }
        break;
      }
      if (e.state === 'attack') { e.timer -= dt; if (e.timer <= 0) e.state = 'move'; break; }
      if (dist < d.range && e.cd <= 0) { e.state = 'windup'; e.timer = d.windup; e.cd = d.cd; break; }
      [mx, mz] = g.pathDir(e, tgt, los, dist, dx, dz);
      break;
    }
    case 'ranged': {
      if (los && dist < d.range) {
        face = [dx, dz];
        e.strafeT -= dt;
        if (e.strafeT <= 0) { e.strafeT = 1 + Math.random() * 1.5; e.strafe = Math.random() < 0.5 ? 1 : -1; }
        if (dist < 6) { mx = -dx; mz = -dz; } else { mx = -dz * e.strafe * 0.6; mz = dx * e.strafe * 0.6; }
        spd = d.speed * 0.7;
        if (e.cd <= 0) {
          e.cd = d.cd * (0.75 + Math.random() * 0.5);
          e.shootT = 0.2;
          const a = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.12;
          g.spawnProjectile({ x: e.x + Math.sin(a) * 0.7, z: e.z + Math.cos(a) * 0.7, vx: Math.sin(a) * d.projSpeed, vz: Math.cos(a) * d.projSpeed, o: 'e', k: 'bullet', dmg: e.dmg, r: 0.2 });
        }
      } else {
        [mx, mz] = g.pathDir(e, tgt, los, dist, dx, dz);
      }
      break;
    }
    case 'bomber': {
      if (dist < 1.9) {
        e.state = 'fuse'; e.timer = 0.55;
        g.fxAll({ k: 'text', x: e.x, z: e.z, w: 'ÜBERLAST', c: '#ff5a5a' });
        break;
      }
      [mx, mz] = g.pathDir(e, tgt, los, dist, dx, dz);
      break;
    }
    case 'boss': {
      const r = bossAI(e, g, dt, tgt, dist, dx, dz, los);
      mx = r[0]; mz = r[1]; face = r[2]; if (r[3]) spd = r[3];
      break;
    }
  }

  const ml = Math.hypot(mx, mz);
  if (ml > 0.01) {
    e.x += mx * spd * dt; e.z += mz * spd * dt;
    e.moving = true;
    if (!face) face = [mx, mz];
  }
  if (face) e.rot = lerpAngle(e.rot, Math.atan2(face[0], face[1]), 1 - Math.exp(-10 * dt));
  physics(e, g, dt);
}

function bossAI(e, g, dt, tgt, dist, dx, dz, los) {
  const enraged = e.hp < e.maxHp * 0.5;
  const rm = enraged ? 0.65 : 1;
  e.summonT -= dt;
  if (e.state === 'chargeWind') {
    e.timer -= dt;
    if (e.timer <= 0) { e.state = 'charge'; e.timer = 0.85; e.cdx = dx; e.cdz = dz; e.hitSet = new Set(); }
    return [0, 0, [dx, dz]];
  }
  if (e.state === 'charge') {
    e.timer -= dt;
    for (const p of g.players) {
      if (g.isTargetable(p) && g.reach(p, 1.6) && !e.hitSet.has(p.id) && Math.hypot(p.x - e.x, p.z - e.z) < e.r + 0.7) {
        e.hitSet.add(p.id);
        g.hurtPlayer(p, e.dmg * 2.2, e.x, e.z);
        g.fxAll({ k: 'text', x: p.x, z: p.z, w: 'CRASH', c: '#ff8080' });
      }
    }
    if (e.timer <= 0) { e.state = 'move'; e.phaseT = 1.5 * rm; }
    return [e.cdx, e.cdz, [e.cdx, e.cdz], 15];
  }
  if (e.state === 'ring' || e.state === 'spray') {
    e.timer -= dt;
    if (e.timer <= 0) {
      if (e.state === 'ring') {
        const n = enraged ? 22 : 16, off = Math.random() * Math.PI;
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * Math.PI * 2;
          g.spawnProjectile({ x: e.x + Math.sin(a) * 1.6, z: e.z + Math.cos(a) * 1.6, vx: Math.sin(a) * 9, vz: Math.cos(a) * 9, o: 'e', k: 'boss', dmg: e.dmg, r: 0.34 });
        }
        e.timer = 0.6;
      } else {
        const a = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.35;
        g.spawnProjectile({ x: e.x + Math.sin(a) * 1.6, z: e.z + Math.cos(a) * 1.6, vx: Math.sin(a) * 15, vz: Math.cos(a) * 15, o: 'e', k: 'boss', dmg: e.dmg * 0.8, r: 0.28 });
        e.timer = 0.11;
      }
      e.shootT = 0.15;
      if (--e.burst <= 0) { e.state = 'move'; e.phaseT = 2.2 * rm; }
    }
    return [0, 0, [dx, dz]];
  }
  if (e.summonT <= 0) { e.summonT = 16 * rm; g.bossSummon(e); }
  e.phaseT -= dt;
  if (e.phaseT <= 0) {
    const r = Math.random();
    if (r < 0.35) { e.state = 'ring'; e.burst = enraged ? 4 : 3; e.timer = 0.3; }
    else if (r < 0.7 && los) { e.state = 'spray'; e.burst = enraged ? 16 : 10; e.timer = 0.3; }
    else { e.state = 'chargeWind'; e.timer = 0.9; g.fxAll({ k: 'text', x: e.x, z: e.z, w: 'sudo rm -rf', c: '#ff8080' }); }
    return [0, 0, [dx, dz]];
  }
  if (dist > 7) { const p = g.pathDir(e, tgt, los, dist, dx, dz); return [p[0], p[1], null, 3.2]; }
  return [-dz * 0.5, dx * 0.5, [dx, dz], 2.5];
}
