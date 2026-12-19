import * as THREE from 'three';
import { CELL, TOP_FLOOR, WEAPONS, ENEMY_TYPES, NET_RATE, PLAYER_R, BUTTONS, MOVE, COMBO, COMBO_WINDOW, WALL_H, clamp, r2, lerpAngle } from './config.js';
import { RNG } from './rng.js';
import { Level, pushOutOfBox } from './level.js';
import { Player } from './player.js';
import { Enemy, enemyAI } from './enemies.js';
import { FX } from './fx.js';
import { makePickupModel, makeTurretModel, makeShieldWallModel, makeHealZoneModel, makeProjectileModel } from './models.js';
import { makeCity, makeTower } from './city.js';
import { sfx, setSlowmo } from './audio.js';
import { setupScene } from './render.js';

const NORMALS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const BULLET_Y = 1.2;

export class Game {
  constructor({ net, isHost, classes, hud, input, env, onEnd }) {
    this.net = net; this.isHost = isHost; this.online = !!net;
    this.localId = isHost ? 0 : 1;
    this.hud = hud; this.input = input; this.onEnd = onEnd;
    this.idPrefix = isHost ? 'h' : 'c';
    this.nextId = 1;

    this.scene = new THREE.Scene();
    setupScene(this.scene, env);
    this.camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 900);
    this.city = makeCity(); this.scene.add(this.city);
    this.tower = makeTower(); this.scene.add(this.tower);
    this.fx = new FX(this.scene);

    this.players = classes.map((c, i) => new Player(i, c, i === this.localId, this.scene));
    this.local = this.players[this.localId];
    this.partner = this.players.find((p) => p !== this.local) || null;
    for (const p of this.players) p.onGhost = (pl) => this.fx.ghost(pl.model, pl.id === 0 ? 0x8fd3ff : 0xffc98a);

    this.enemies = new Map(); this.projectiles = new Map(); this.pickups = new Map();
    this.walls = new Map(); this.turrets = new Map(); this.healZones = new Map();
    this.floor = TOP_FLOOR; this.level = null; this.flow = null; this.flowTimer = 0;
    this.exitOpen = false; this.enemiesLeft = 0; this.bossFrac = null;
    this.time = 0; this.wtime = 0; this.failTimer = -1; this.exitTimer = 0; this.netTimer = 0;
    this.ended = false; this.paused = false; this.loaded = false;
    this.camYaw = Math.PI / 4; this.camPitch = 0.15; this.aimBlend = 0;
    this.camPos = new THREE.Vector3(); this.camY = 0; this.camRoll = 0; this.fovKick = 0;
    this.prompt = ''; this.reviveProg = 0;
    this.bt = { local: false, partner: false }; this.worldScale = 1; this.hitStop = 0; this.pulse = 0;
    this.startTime = performance.now();

    if (isHost) this.startFloor(TOP_FLOOR);
    else this.hud.toast('Warte auf den Host...', 3);
  }

  send(t, d) { if (this.net) this.net.send(t, d); }
  newId() { return this.idPrefix + this.nextId++; }

  // =====================================================================
  // Stockwerke
  // =====================================================================
  startFloor(floor, restart = false) {
    const seed = restart ? this.floorSeed : (Math.random() * 1e9) | 0;
    this.loadFloor(floor, seed, restart);
    const rng = new RNG(seed ^ 0x5bd1e995);
    this.spawnFloorEnemies(rng);
    const list = this.spawnFloorPickups(rng);
    this.send('floor', { floor, seed, restart, pickups: list });
  }

  loadFloor(floor, seed, restart) {
    this.clearEntities();
    if (this.level) this.level.dispose();
    this.floor = floor; this.floorSeed = seed;
    this.level = new Level(floor, seed);
    this.scene.add(this.level.group);
    const h = floor === 0 ? 0.6 : floor * 4.2 + 18;
    this.city.position.y = -h;
    this.tower.scale.y = h; this.tower.position.y = -h / 2 - 0.02;
    this.exitOpen = false; this.failTimer = -1; this.exitTimer = 0; this.bossFrac = null;
    this.level.setExitOpen(false);
    for (const p of this.players) p.onFloorStart(restart, this.level.spawn[p.id]);
    this.camYaw = Math.PI / 4; this.camPitch = 0.15; this.camY = 0;
    this.flow = null; this.flowTimer = 0;
    this.bt.local = false; this.bt.partner = false;
    this.loaded = true;
    this.hud.transition(floor);
    if (restart) this.hud.toast('Neustart: Stockwerk wird neu geladen', 2.5);
    sfx.floor();
  }

  clearEntities() {
    for (const e of this.enemies.values()) e.dispose(this.scene);
    for (const m of [this.projectiles, this.pickups, this.walls, this.turrets, this.healZones]) {
      for (const o of m.values()) this.scene.remove(o.mesh);
      m.clear();
    }
    this.enemies.clear();
  }

  spawnFloorEnemies(rng) {
    const L = this.level, d = TOP_FLOOR - this.floor, np = this.players.length;
    const scale = { hp: (1 + 0.12 * d) * (np === 2 ? 1.15 : 1), dmg: 1 + 0.08 * d };
    this.enemyScale = scale;
    const cells = rng.shuffle(L.freeCells.filter(([x, z]) => L.startDist[L.idx(x, z)] >= 8));
    const pos = (c) => [(c[0] + 0.5) * CELL + rng.range(-0.4, 0.4), (c[1] + 0.5) * CELL + rng.range(-0.4, 0.4)];
    if (this.floor === 0) {
      this.addEnemy('boss', L.center.x, L.center.z, { hp: scale.hp * (np === 2 ? 1.4 : 1), dmg: scale.dmg });
      for (let i = 0; i < 4 && i < cells.length; i++) this.addEnemy('guard', ...pos(cells[i]), scale);
      return;
    }
    const count = this.floor === TOP_FLOOR ? (np === 2 ? 4 : 3) : Math.round((3 + d * 1.7) * (np === 2 ? 1.45 : 1));
    const weights = { grunt: 5, guard: d >= 1 ? 3 + d * 0.3 : 0, bomber: d >= 3 ? 2 : 0, brute: d >= 5 ? 0.8 + (d - 5) * 0.35 : 0 };
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    for (let i = 0; i < count && i < cells.length; i++) {
      let r = rng.next() * total, type = 'grunt';
      for (const [k, w] of Object.entries(weights)) { if ((r -= w) <= 0) { type = k; break; } }
      this.addEnemy(type, ...pos(cells[i]), scale);
    }
  }

  addEnemy(type, x, z, scale, alert = false) {
    const id = this.newId();
    const e = new Enemy(id, type, x, z, scale, this.scene);
    e.alert = alert;
    this.enemies.set(id, e);
    this.enemiesLeft = this.enemies.size;
    return e;
  }

  spawnFloorPickups(rng) {
    const L = this.level, d = TOP_FLOOR - this.floor, np = this.players.length;
    const used = new Set();
    const list = [];
    const place = (kind, w, minD, maxD) => {
      let cands = L.freeCells.filter(([x, z]) => { const i = L.idx(x, z), sd = L.startDist[i]; return sd >= minD && sd <= maxD && !used.has(i); });
      if (!cands.length) cands = L.freeCells.filter(([x, z]) => !used.has(L.idx(x, z)) && L.startDist[L.idx(x, z)] >= 2);
      if (!cands.length) return;
      const [x, z] = rng.pick(cands);
      used.add(L.idx(x, z));
      const data = { id: this.newId(), kind, w, x: (x + 0.5) * CELL, z: (z + 0.5) * CELL };
      list.push(data);
      this.createPickup(data);
    };
    if (this.floor === TOP_FLOOR) {
      place('weapon', 'pistol', 3, 9);
      if (np === 2) place('weapon', 'pistol', 3, 12);
      place('health', null, 6, 40);
    } else if (this.floor === 0) {
      for (let i = 0; i < 4; i++) place('ammo', null, 2, 60);
      for (let i = 0; i < 3; i++) place('health', null, 2, 60);
      for (let i = 0; i < 2; i++) place('armor', null, 2, 60);
      place('weapon', 'rocket', 2, 20);
    } else {
      const pool = d <= 2 ? ['pistol', 'smg'] : d <= 5 ? ['smg', 'shotgun', 'rifle'] : ['shotgun', 'rifle', 'rocket', 'smg'];
      const nw = 1 + (np === 2 ? 1 : 0) + (rng.chance(0.4) ? 1 : 0);
      for (let i = 0; i < nw; i++) place('weapon', rng.pick(pool), 3, 60);
      for (let i = 0; i < 2 + Math.floor(d / 2); i++) place('ammo', null, 2, 60);
      for (let i = 0; i < 1 + (d > 3 ? 1 : 0); i++) place('health', null, 4, 60);
      if (d >= 1 && rng.chance(0.7)) place('armor', null, 4, 60);
    }
    return list;
  }

  // =====================================================================
  // Hauptschleife
  // =====================================================================
  update(dt) {
    if (this.ended) return;
    this.time += dt;
    this.updateBulletTime(dt);
    const hs = this.hitStop > 0 ? 0.06 : 1; // Trefferstopp: Welt kurz einfrieren
    this.hitStop = Math.max(0, this.hitStop - dt);
    const wdt = dt * this.worldScale * hs;
    this.wtime += wdt;
    if (this.loaded) {
      this.updateLocalPlayer(dt * (hs < 1 ? 0.35 : 1));
      if (this.isHost) this.hostUpdate(dt, wdt);
      this.updateProjectiles(wdt, dt);
      this.updateWorldObjects(dt, wdt);
    }
    for (const p of this.players) p.updateVisual(dt * (hs < 1 ? 0.35 : 1));
    for (const e of this.enemies.values()) e.updateVisual(dt, wdt, this.isHost, this.wtime);
    this.fx.update(dt);
    if (this.loaded) this.updateCamera(dt);
    if (this.net) {
      this.netTimer -= dt;
      if (this.netTimer <= 0) { this.netTimer = NET_RATE; this.sendState(); }
    }
    this.hud.update(this, dt);
  }

  sendState() {
    if (this.isHost) {
      const e = [];
      for (const en of this.enemies.values()) e.push([en.id, en.ti, r2(en.x), r2(en.z), r2(en.rot), r2(en.hpFrac), en.flags]);
      this.send('snap', { e, p: this.local.serialize(), left: this.enemiesLeft, open: this.exitOpen, b: this.bossFrac });
    } else {
      this.send('state', this.local.serialize());
    }
  }

  // ---------- Zeitlupe (gemeinsam für beide Spieler) ----------
  setBulletTime(on) {
    const p = this.local;
    if (on && (p.focus < MOVE.btMin || !p.standing)) { if (on) { this.hud.toast('Fokus zu niedrig', 1); sfx.click(); } return; }
    if (this.bt.local === on) return;
    this.bt.local = on;
    this.send('bt', { on });
    if (on) sfx.btOn(); else sfx.btOff();
  }

  updateBulletTime(dt) {
    const p = this.local;
    if (this.bt.local) {
      p.focus -= MOVE.btDrain * dt;
      if (p.focus <= 0 || !p.standing) { p.focus = Math.max(0, p.focus); this.setBulletTime(false); }
    }
    const any = this.bt.local || this.bt.partner;
    let target = any ? MOVE.btScale : 1;
    if (this.pulse > 0) { this.pulse -= dt; target = Math.min(target, 0.35); } // kurzer Zeitlupen-Puls beim Finisher
    this.worldScale += (target - this.worldScale) * (1 - Math.exp(-9 * dt));
    for (const pl of this.players) pl.btGhost = any;
    setSlowmo(1 - (this.worldScale - MOVE.btScale) / (1 - MOVE.btScale));
  }

  gainFocus(n) {
    const p = this.local;
    p.focus = Math.min(100, p.focus + (this.bt.local ? n * 0.25 : n));
  }

  // ---------- Lokaler Spieler ----------
  updateLocalPlayer(dt) {
    const p = this.local, inp = this.input, s = inp.cur;
    const paused = this.paused;
    if (!paused) {
      const sens = p.aiming ? 0.55 : 1;
      this.camYaw -= s.lookX * sens;
      this.camPitch = clamp(this.camPitch + s.lookY * sens, -0.45, 0.7);
    }
    p.cd1 = Math.max(0, p.cd1 - dt); p.cd2 = Math.max(0, p.cd2 - dt);
    p.fireCd -= dt; p.meleeCd -= dt; p.dashCd -= dt; p.wallCd -= dt; p.coyote -= dt;
    if (p.comboStep < 0) { p.comboWindow -= dt; if (p.comboWindow <= 0) p.comboLast = -1; }
    p.dodgeT = Math.max(0, p.dodgeT - dt);
    this.prompt = '';
    if (p.dead) { p.moving = false; this.reviveProg = 0; return; }
    // Sicherheitsnetz: ungültige Werte (NaN) nie weiterlaufen lassen
    if (!Number.isFinite(this.camYaw)) this.camYaw = 0;
    if (!Number.isFinite(p.x + p.z + p.y + p.vx + p.vz + p.vy)) {
      const sp = this.level.spawn[p.id]; p.x = sp.x; p.z = sp.z; p.y = 0; p.vx = p.vz = p.vy = 0; p.resetMotion();
    }

    const f = [Math.sin(this.camYaw), Math.cos(this.camYaw)], r = [-f[1], f[0]];
    let ix = 0, iz = 0;
    if (!paused) { ix = f[0] * s.moveY + r[0] * s.moveX; iz = f[1] * s.moveY + r[1] * s.moveX; }
    const ilen = Math.hypot(ix, iz);
    const act = !paused && !p.downed;
    p.aiming = act && s.aim;
    const base = p.cls.speed * (p.aiming ? 0.72 : 1) * (p.downed ? 0.22 : 1);

    if (act && inp.pressed('focus')) this.setBulletTime(!this.bt.local);
    if (act && inp.pressed('jump')) this.doJump(p, ix, iz, ilen, base);
    if (act && inp.pressed('dash')) this.doDash(p, ix, iz, ilen, f);
    if (act && inp.pressed('melee')) this.doMelee(p);

    // --- horizontale Bewegung
    if (p.dashT > 0) {
      p.dashT -= dt;
      p.vx = p.dashDir[0] * MOVE.dashSpeed; p.vz = p.dashDir[1] * MOVE.dashSpeed;
      if (!p.grounded) p.vy = Math.max(p.vy, 0);
      if (p.dashT <= 0) {
        if (p.grounded && s.dash && act) {
          p.slideT = MOVE.slideT;
          p.vx = p.dashDir[0] * MOVE.slideSpeed; p.vz = p.dashDir[1] * MOVE.slideSpeed;
          sfx.slide();
        } else {
          const sp = base * 1.2;
          p.vx = p.dashDir[0] * sp; p.vz = p.dashDir[1] * sp;
        }
      }
    } else if (p.kickT > 0 && p.flyKick) {
      p.kickT -= dt;
      this.flyKickHits(p);
      if (p.kickT <= 0) p.flyKick = false;
    } else if (p.slideT > 0) {
      p.slideT -= dt;
      const k = Math.exp(-1.3 * dt);
      p.vx *= k; p.vz *= k;
      const sp = Math.hypot(p.vx, p.vz);
      if (ilen > 0.2 && sp > 0.1) {
        const t = 1 - Math.exp(-2.5 * dt);
        let nx = p.vx / sp + (ix / ilen - p.vx / sp) * t, nz = p.vz / sp + (iz / ilen - p.vz / sp) * t;
        const nl = Math.hypot(nx, nz) || 1;
        p.vx = (nx / nl) * sp; p.vz = (nz / nl) * sp;
      }
      if (sp < 4.5 || !p.grounded || (!s.dash && p.slideT < MOVE.slideT - 0.3)) p.slideT = 0;
    } else if (p.comboStep >= 0) {
      this.updateCombo(p, dt);
    } else if (p.wall) {
      this.updateWallrun(p, dt);
    } else {
      const cur = Math.hypot(p.vx, p.vz);
      if (p.grounded) {
        const acc = 85 * dt;
        let dx = ix * base - p.vx, dz = iz * base - p.vz;
        const dl = Math.hypot(dx, dz);
        if (dl > acc) { dx *= acc / dl; dz *= acc / dl; }
        p.vx += dx; p.vz += dz;
        if (p.kickT > 0) { p.kickT -= dt; p.vx *= 0.3; p.vz *= 0.3; }
      } else if (ilen > 0.1) {
        // In der Luft: Schwung behalten, aber lenken können
        const tgt = Math.max(base, cur - 3 * dt);
        const acc = 26 * dt;
        let dx = (ix / Math.max(1, ilen)) * tgt - p.vx, dz = (iz / Math.max(1, ilen)) * tgt - p.vz;
        const dl = Math.hypot(dx, dz);
        if (dl > acc) { dx *= acc / dl; dz *= acc / dl; }
        p.vx += dx; p.vz += dz;
      } else {
        const k = Math.exp(-1.2 * dt); p.vx *= k; p.vz *= k;
      }
    }

    // --- vertikal
    if (!p.wall && !(p.dashT > 0 && !p.grounded) && !(p.flyKick && p.kickT > 0)) p.vy -= MOVE.gravity * (p.vy < 0 ? 1.3 : 1) * dt;
    p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
    this.level.collidePlayer(p, PLAYER_R);
    const ceil = WALL_H - 1.95;
    if (p.y > ceil) { p.y = ceil; if (p.vy > 0) p.vy = 0; }
    if (p.y < 1.3) {
      for (const e of this.enemies.values()) {
        const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz), min = e.r + PLAYER_R;
        if (d < min && d > 0.001) { p.x += (dx / d) * (min - d) * 0.6; p.z += (dz / d) * (min - d) * 0.6; }
      }
      this.level.collidePlayer(p, PLAYER_R);
    }
    const gh = this.level.groundAt(p.x, p.z, PLAYER_R, p.y);
    if (p.y <= gh) {
      if (!p.grounded) this.onLand(p);
      p.y = gh; p.vy = 0; p.grounded = true; p.jumps = 0; p.airDash = 1; p.coyote = 0.12;
      if (p.wall) this.endWallrun(p);
    } else if (p.y > gh + 0.05 && p.grounded) {
      p.grounded = false; p.coyote = 0.12; p.slideT = 0;
    } else if (p.grounded) p.y = gh;

    // Wallrun starten
    const hsp = Math.hypot(p.vx, p.vz);
    if (!p.grounded && !p.wall && p.dashT <= 0 && !p.flyKick && p.wallCd <= 0 && p.y > 0.35 && hsp > 5 && ilen > 0.3 && act) this.tryWallrun(p, hsp);

    p.moving = hsp > 0.8;
    // Schritte
    if (p.grounded && hsp > 2 && p.slideT <= 0 && p.comboStep < 0) {
      p.stepAcc = (p.stepAcc || 0) + hsp * dt;
      if (p.stepAcc > 1.75) { p.stepAcc = 0; sfx.step(clamp(hsp / 8, 0.5, 1)); }
    }
    const shooting = (s.fire || p.firingT > 0) && !p.downed;
    if (p.comboStep >= 0) { /* Blickrichtung kommt von der Kombo */ }
    else if ((p.aiming || shooting) && !paused) p.yaw = lerpAngle(p.yaw, this.camYaw, 1 - Math.exp(-25 * dt));
    else if (p.moving && p.flipT <= 0) p.yaw = lerpAngle(p.yaw, Math.atan2(p.vx, p.vz), 1 - Math.exp(-14 * dt));
    if (p.wall) this.gainFocus(3 * dt);

    this.healZoneEffects(dt);
    if (paused) return;

    if (p.downed) {
      p.bleed -= dt;
      if (p.bleed <= 0) {
        p.downed = false; p.dead = true;
        this.hud.toast(this.partner ? 'Ausgeschieden! Dein Partner muss es allein schaffen.' : 'Ausgeschieden!', 3);
      }
      return;
    }

    if (inp.pressed('swap') && p.weapons.length > 1) { p.cur = (p.cur + 1) % p.weapons.length; p.fireCd = Math.max(p.fireCd, 0.15); sfx.click(); }
    if (s.fire && p.fireCd <= 0) this.fireWeapon(p, p.weapon);
    if (inp.pressed('a1') && p.cd1 <= 0) this.useAbility(1);
    if (inp.pressed('a2') && p.cd2 <= 0) this.useAbility(2);
    this.handleInteract(dt);
  }

  doJump(p, ix, iz, ilen, base) {
    p.comboStep = -1;
    if (p.slideT > 0 && p.grounded) {
      // Sprung aus dem Slide: Schwung mitnehmen
      p.slideT = 0; p.vy = MOVE.jump * 0.95; p.grounded = false; p.jumps = 1;
      p.vx *= 1.1; p.vz *= 1.1;
      sfx.jump();
      return;
    }
    if (p.wall) {
      const n = p.wallN, side = p.wall;
      const tvx = p.vx, tvz = p.vz;
      this.endWallrun(p);
      p.vx = tvx * 0.85 + n[0] * MOVE.wallJumpOut; p.vz = tvz * 0.85 + n[1] * MOVE.wallJumpOut;
      p.vy = MOVE.wallJumpUp; p.jumps = 1; p.airDash = 1; p.wallCd = 0.25;
      this.startFlip(p, side > 0 ? 2 : 3);
      this.gainFocus(5);
      sfx.flip();
      return;
    }
    if (p.grounded || p.coyote > 0) {
      p.vy = MOVE.jump; p.grounded = false; p.coyote = 0; p.jumps = 1;
      sfx.jump();
      return;
    }
    if (p.jumps < 2) {
      p.vy = MOVE.doubleJump; p.jumps = 2;
      // Flip-Richtung relativ zur Blickrichtung der Figur
      let type = 1;
      if (ilen > 0.2) {
        const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
        const fwd = (ix * fx + iz * fz) / ilen, right = (ix * -fz + iz * fx) / ilen;
        type = Math.abs(right) > Math.abs(fwd) ? (right > 0 ? 2 : 3) : fwd >= 0 ? 0 : 1;
        const sp = Math.max(Math.hypot(p.vx, p.vz), base * 1.1);
        p.vx = (ix / ilen) * sp; p.vz = (iz / ilen) * sp;
      }
      this.startFlip(p, type);
      this.gainFocus(3);
      sfx.flip();
    }
  }

  startFlip(p, type) {
    p.flipT = MOVE.flipT; p.flipType = type; p.flipId = (p.flipId + 1) % 1000;
  }

  doDash(p, ix, iz, ilen, f) {
    if (p.dashCd > 0) return;
    if (!p.grounded && p.airDash <= 0 && !p.wall) return;
    p.comboStep = -1;
    const dir = ilen > 0.15 ? [ix / ilen, iz / ilen] : [f[0], f[1]];
    if (p.wall) this.endWallrun(p);
    if (!p.grounded) p.airDash--;
    p.slideT = 0;
    p.dashDir = dir; p.dashT = MOVE.dashT; p.dashCd = MOVE.dashCd; p.dodgeT = MOVE.iframes;
    p.vy = Math.max(p.vy, 0);
    sfx.dodge();
  }

  tryWallrun(p, hsp) {
    for (const n of NORMALS) {
      if (!this.level.hasWall(p.x, p.z, PLAYER_R, n)) continue;
      const vn = p.vx * n[0] + p.vz * n[1];
      if (Math.abs(vn) > hsp * 0.6) continue;
      let tx = p.vx - n[0] * vn, tz = p.vz - n[1] * vn;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const sp = Math.max(hsp, MOVE.wallSpeed);
      p.vx = tx * sp; p.vz = tz * sp;
      p.wallN = n; p.wallT = MOVE.wallT;
      // Wand rechts oder links von der Laufrichtung?
      const rx = -tz, rz = tx;
      p.wall = (-n[0] * rx + -n[1] * rz) > 0 ? 1 : -1;
      p.vy = Math.max(p.vy, MOVE.wallClimb);
      p.jumps = 1; p.airDash = 1; p.flipT = 0;
      sfx.wallrun();
      return;
    }
  }

  updateWallrun(p, dt) {
    p.wallT -= dt;
    p.vy -= MOVE.gravity * 0.28 * dt;
    if (p.wallT <= 0 || !this.level.hasWall(p.x, p.z, PLAYER_R, p.wallN)) this.endWallrun(p);
  }

  endWallrun(p) {
    if (!p.wall) return;
    p.wall = 0; p.wallCd = 0.3;
  }

  onLand(p) {
    const hard = p.vy < -13;
    if (hard) { this.fx.shake = Math.min(1, this.fx.shake + 0.12); this.fx.dust(p.x, p.z); }
    sfx.land(hard);
    if (p.flyKick) { p.flyKick = false; p.kickT = 0; }
  }

  btn(name) { return (this.input.usingGamepad ? BUTTONS.pad : BUTTONS.key)[name]; }

  computeAim(p) {
    const f = [Math.sin(this.camYaw), Math.cos(this.camYaw)], r = [-f[1], f[0]];
    const cx = this.camPos.x, cz = this.camPos.z;
    const t0 = Math.max(0, (p.x - cx) * f[0] + (p.z - cz) * f[1]);
    const ox = cx + f[0] * t0, oz = cz + f[1] * t0;
    const hit = this.raycastShot(ox, oz, f[0], f[1], 80);
    const tx = ox + f[0] * hit.t, tz = oz + f[1] * hit.t;
    let mx = p.x + f[0] * 0.5 + r[0] * 0.2, mz = p.z + f[1] * 0.5 + r[1] * 0.2;
    if (this.level.solidAt(mx, mz) && p.y < 1) { mx = p.x; mz = p.z; }
    let dx = tx - mx, dz = tz - mz;
    const L = Math.hypot(dx, dz);
    if (L < 1.5) { dx = f[0]; dz = f[1]; } else { dx /= L; dz /= L; }
    if (this.input.usingGamepad) {
      let best = null, bestAng = p.aiming ? 0.12 : 0.085;
      for (const e of this.enemies.values()) {
        const ex = e.x - mx, ez = e.z - mz, d = Math.hypot(ex, ez);
        if (d > 40 || d < 0.5) continue;
        const ang = Math.acos(clamp((ex * dx + ez * dz) / d, -1, 1)) - Math.atan(e.r / d) * 0.5;
        if (ang < bestAng && this.level.los(mx, mz, e.x, e.z)) { best = e; bestAng = ang; }
      }
      if (best) { const ex = best.x - mx, ez = best.z - mz, d = Math.hypot(ex, ez); dx = ex / d; dz = ez / d; }
    }
    return { mx, mz, dx, dz };
  }

  raycastShot(ox, oz, dx, dz, max) {
    let t = this.level.raycast(ox, oz, dx, dz, max);
    let enemy = null;
    for (const e of this.enemies.values()) {
      const R = e.r + 0.15;
      const fx = ox - e.x, fz = oz - e.z;
      const b = fx * dx + fz * dz, c = fx * fx + fz * fz - R * R;
      const disc = b * b - c;
      if (disc < 0) continue;
      let te = -b - Math.sqrt(disc);
      if (te < 0) { if (c < 0) te = 0; else continue; }
      if (te < t) { t = te; enemy = e; }
    }
    return { t, enemy };
  }

  fireWeapon(p, w) {
    if (w.melee) { this.doMelee(p); p.fireCd = 0.1; return; }
    const ammo = p.ammo[w.id] || 0;
    if (ammo <= 0) {
      p.fireCd = 0.35; sfx.click();
      this.hud.toast(`Keine Munition! [${this.btn('swap')}] Waffe wechseln`, 1.2);
      return;
    }
    p.ammo[w.id] = ammo - 1;
    p.fireCd = 1 / w.rate;
    p.firingT = 0.15;
    const aim = this.computeAim(p);
    const my = 1.4 + p.y * 0.9;
    // Doppelpistolen: abwechselnd links und rechts
    let ox = 0, oz = 0;
    if (w.id === 'pistol') { p.akimbo = !p.akimbo; const sgn = p.akimbo ? 1 : -1; ox = -aim.dz * 0.3 * sgn; oz = aim.dx * 0.3 * sgn; }
    const muzzle = new THREE.Vector3(aim.mx + ox, my, aim.mz + oz);
    this.fx.flash(muzzle, w.id === 'shotgun' || w.id === 'rocket' ? 0.9 : 0.55);
    sfx.shot(w.id);
    this.fx.shake = Math.min(1, this.fx.shake + (w.id === 'rocket' ? 0.25 : w.id === 'shotgun' ? 0.15 : 0.04));
    if (w.projectile) {
      this.fireRocket(aim.mx, aim.mz, aim.dx, aim.dz, p.id);
      return;
    }
    const ends = [];
    const end = new THREE.Vector3();
    for (let i = 0; i < w.pellets; i++) {
      const spread = w.spread * (p.aiming ? 0.45 : 1) * (p.moving ? 1.2 : 1);
      const a = Math.atan2(aim.dx, aim.dz) + (Math.random() - 0.5) * 2 * spread;
      const dx = Math.sin(a), dz = Math.cos(a);
      const hit = this.raycastShot(aim.mx, aim.mz, dx, dz, 70);
      const ex = aim.mx + dx * hit.t, ez = aim.mz + dz * hit.t;
      ends.push([r2(ex), r2(ez)]);
      end.set(ex, 1.2, ez);
      this.fx.tracer(muzzle, end);
      if (hit.enemy) this.hitEnemyLocal(hit.enemy, w.dmg, dx * w.knock, dz * w.knock, 0, ex, ez);
      else if (hit.t < 70) { this.fx.sparks(ex, 1.2, ez, 0xffd59a, 3, 4); this.fx.puff(ex, 1.2, ez); }
    }
    this.send('shot', { x: r2(muzzle.x), z: r2(muzzle.z), y: r2(my), e: ends, w: w.id });
  }

  hitEnemyLocal(e, dmg, kx, kz, stun, hx, hz) {
    e.flash = 0.1;
    const big = dmg >= 15;
    this.fx.number(dmg, hx, 2.2, hz, big ? '#ffe08a' : '#ffffff');
    this.fx.sparks(hx, 1.3, hz, 0xfff0d0, 3, 4);
    this.hud.hit(e.hp - dmg <= 0);
    sfx.hit();
    this.gainFocus(dmg * 0.06);
    if (this.isHost) this.damageEnemy(e.id, dmg, kx, kz, stun, this.localId);
    else this.send('hit', { id: e.id, d: dmg, kx: r2(kx), kz: r2(kz), s: stun });
  }

  fireRocket(x, z, dx, dz, by) {
    const data = { x, z, vx: dx * 22, vz: dz * 22, o: 'p', k: 'rocket', dmg: WEAPONS.rocket.dmg, r: 0.3, by };
    if (this.isHost) this.spawnProjectile(data);
    else this.send('rocket', data);
  }

  // Nahkampf: am Boden eine Schlag-Kombo (5 Schläge), in der Luft ein Flugtritt
  doMelee(p) {
    if (p.downed) return;
    if (!p.grounded && !p.wall) {
      if (p.flyKick || p.meleeCd > 0) return;
      p.meleeCd = 0.25;
      const t = this.meleeTarget(p, 7);
      const dir = t ? t.dir : [Math.sin(this.camYaw), Math.cos(this.camYaw)];
      p.yaw = Math.atan2(dir[0], dir[1]);
      p.flyKick = true; p.kickT = MOVE.flyKickT; p.kickHit = new Set();
      p.vx = dir[0] * MOVE.flyKickSpeed; p.vz = dir[1] * MOVE.flyKickSpeed; p.vy = -2.5;
      p.dodgeT = Math.max(p.dodgeT, 0.15);
      sfx.swing(2);
      this.send('punch', {});
      return;
    }
    // Läuft gerade ein Schlag? Dann den nächsten vormerken.
    if (p.comboStep >= 0) {
      const mv = COMBO[p.comboStep];
      if (p.comboT > mv.dur * 0.25) p.comboQueued = true;
      return;
    }
    const next = p.comboWindow > 0 && p.comboLast >= 0 ? (p.comboLast + 1) % COMBO.length : 0;
    this.startCombo(p, next);
  }

  // Nächster Gegner in Blickrichtung (für Ausrichtung und Vorstoß)
  meleeTarget(p, maxD) {
    const f = [Math.sin(this.camYaw), Math.cos(this.camYaw)];
    let best = null, bs = Infinity;
    for (const e of this.enemies.values()) {
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > maxD + e.r || d < 0.01) continue;
      const dot = (dx * f[0] + dz * f[1]) / d;
      if (dot < 0.15) continue;
      const s = d * (1.7 - dot);
      if (s < bs) { bs = s; best = { e, d, dir: [dx / d, dz / d] }; }
    }
    return best;
  }

  startCombo(p, i) {
    const mv = COMBO[i];
    p.comboStep = i; p.comboLast = i; p.comboT = 0; p.comboHit = false; p.comboQueued = false;
    const t = this.meleeTarget(p, 5);
    const dir = t ? t.dir : [Math.sin(this.camYaw), Math.cos(this.camYaw)];
    p.comboDir = dir;
    p.yaw = Math.atan2(dir[0], dir[1]);
    // Vorstoß: bis knapp vor das Ziel, höchstens mv.lunge m/s
    const gap = t ? Math.max(0, t.d - (t.e.r + 0.75)) : 0.5;
    p.comboSpeed = Math.min(mv.lunge, gap / Math.max(0.05, mv.dur * mv.hit));
    p.slideT = 0;
    sfx.swing(i);
    this.send('combo', { m: i });
  }

  updateCombo(p, dt) {
    const mv = COMBO[p.comboStep];
    p.comboT += dt;
    const t = p.comboT / mv.dur;
    const sp = t < mv.hit ? p.comboSpeed : p.comboSpeed * 0.1;
    p.vx = p.comboDir[0] * sp; p.vz = p.comboDir[1] * sp;
    if (!p.comboHit && t >= mv.hit) { p.comboHit = true; this.comboImpact(p, mv); }
    if (t >= 1) {
      p.comboStep = -1; p.comboWindow = COMBO_WINDOW;
      if (p.comboQueued) this.startCombo(p, (p.comboLast + 1) % COMBO.length);
    }
  }

  comboImpact(p, mv) {
    const f = p.comboDir;
    const dmg = WEAPONS.fists.dmg * p.cls.meleeMul * mv.dmg;
    let hits = 0;
    for (const e of [...this.enemies.values()]) {
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
      if (d > mv.range + e.r) continue;
      if (d > 0.01 && (dx * f[0] + dz * f[1]) / d < mv.arc) continue;
      const nx = d > 0.01 ? dx / d : f[0], nz = d > 0.01 ? dz / d : f[1];
      hits++;
      this.hitEnemyLocal(e, dmg, nx * mv.knock, nz * mv.knock, mv.stun, e.x, e.z);
      this.fxAll({ k: 'shock', x: r2(e.x - nx * e.r * 0.6), y: 1.35 + p.y, z: r2(e.z - nz * e.r * 0.6), dx: r2(nx), dz: r2(nz), s: mv.fin ? 1.6 : mv.id === 'spin' ? 1.1 : 0.8 });
    }
    const hx = p.x + f[0] * 1.0, hz = p.z + f[1] * 1.0;
    if (hits) {
      this.hitStop = mv.fin ? 0.14 : 0.055;
      this.fx.shake = Math.min(1, this.fx.shake + (mv.fin ? 0.35 : 0.08));
      this.fovKick = mv.fin ? -8 : -3;
      this.gainFocus(1.5 + hits);
      if (mv.fin) { this.pulse = 0.45; this.fxAll({ k: 'ring', x: r2(hx), z: r2(hz), r: 4, c: 0xcfe9ff }); }
    } else {
      this.fx.shock(hx, 1.35 + p.y, hz, f[0], f[1], 0.35); // Luftverwirbelung auch ohne Treffer
    }
  }

  flyKickHits(p) {
    const dmg = WEAPONS.fists.dmg * p.cls.meleeMul * 1.8;
    for (const e of [...this.enemies.values()]) {
      if (p.kickHit.has(e.id)) continue;
      if (Math.hypot(e.x - p.x, e.z - p.z) > e.r + 0.9) continue;
      p.kickHit.add(e.id);
      const nx = p.vx / MOVE.flyKickSpeed, nz = p.vz / MOVE.flyKickSpeed;
      this.hitEnemyLocal(e, dmg, nx * 16, nz * 16, 0.9, e.x, e.z);
      this.fxAll({ k: 'shock', x: r2(e.x - nx * e.r * 0.6), y: 1.4 + p.y * 0.5, z: r2(e.z - nz * e.r * 0.6), dx: r2(nx), dz: r2(nz), s: 1.3 });
      this.fx.shake = Math.min(1, this.fx.shake + 0.15);
      this.hitStop = 0.08;
      // Abprallen: in der Luft weiter kombinieren
      p.flyKick = false; p.kickT = 0; p.vy = 8; p.vx *= -0.25; p.vz *= -0.25;
      p.airDash = 1; p.jumps = 1; p.meleeCd = 0.12;
      this.startFlip(p, 1);
      this.gainFocus(4);
      break;
    }
  }

  useAbility(n) {
    const p = this.local, c = p.clsId;
    const f = [Math.sin(this.camYaw), Math.cos(this.camYaw)];
    p.yaw = this.camYaw;
    sfx.ability();
    if (c === 'bollwerk' && n === 1) {
      const alongX = Math.abs(f[1]) >= Math.abs(f[0]);
      const data = { id: this.newId(), x: r2(p.x + f[0] * 2.2), z: r2(p.z + f[1] * 2.2), hx: alongX ? 2.4 : 0.3, hz: alongX ? 0.3 : 2.4, dur: 9 };
      this.createWall(data); this.send('wall', data);
      p.cd1 = p.cls.a1.cd;
    } else if (c === 'bollwerk' && n === 2) {
      const d = TOP_FLOOR - this.floor;
      for (const e of [...this.enemies.values()]) {
        const dx = e.x - p.x, dz = e.z - p.z, dist = Math.hypot(dx, dz);
        if (dist > 4.8 + e.r || dist < 0.01) continue;
        if ((dx * f[0] + dz * f[1]) / dist < 0.64) continue;
        this.hitEnemyLocal(e, 30 + d * 4, (dx / dist) * 18, (dz / dist) * 18, 1.3, e.x, e.z);
      }
      const fxd = { k: 'ring', x: r2(p.x + f[0] * 1.5), z: r2(p.z + f[1] * 1.5), r: 4.5, c: 0x29e0ff };
      this.playFx(fxd); this.send('fx', fxd);
      const t = { k: 'text', x: fxd.x, z: fxd.z, w: 'KRAFTSTOSS', c: '#cfe9ff' };
      this.playFx(t); this.send('fx', t);
      p.cd2 = p.cls.a2.cd;
    } else if (c === 'techniker' && n === 1) {
      let x = p.x + f[0] * 1.4, z = p.z + f[1] * 1.4;
      if (this.level.solidAt(x, z)) { x = p.x; z = p.z; }
      const data = { id: this.newId(), x: r2(x), z: r2(z), dur: 16, owner: p.id };
      this.createTurret(data); this.send('turret', data);
      p.cd1 = p.cls.a1.cd;
    } else if (c === 'techniker' && n === 2) {
      const dist = Math.max(0, Math.min(5, this.level.raycast(p.x, p.z, f[0], f[1], 6) - 0.8));
      const data = { id: this.newId(), x: r2(p.x + f[0] * dist), z: r2(p.z + f[1] * dist), dur: 7, r: 3.5 };
      this.createHealZone(data); this.send('heal', data);
      p.cd2 = p.cls.a2.cd;
    }
  }

  handleInteract(dt) {
    const p = this.local, s = this.input.cur, q = this.partner;
    if (q && q.downed && !q.dead && Math.hypot(q.x - p.x, q.z - p.z) < 2.4) {
      this.prompt = `[${this.btn('interact')}] halten: Partner neu starten`;
      if (s.interact) {
        this.reviveProg += dt / p.cls.reviveTime;
        if (this.reviveProg >= 1) {
          this.reviveProg = 0;
          this.send('revive', {});
          q.downed = false;
          sfx.revive();
          this.fx.text('WIEDER DA', q.x, 2.6, q.z, { color: '#ffffff', box: '#58c27d', scale: 1.3 });
        }
      } else this.reviveProg = 0;
      return;
    }
    this.reviveProg = 0;
    let cand = null, nd = 1.8;
    for (const pk of this.pickups.values()) {
      const d = Math.hypot(pk.x - p.x, pk.z - p.z);
      if (d > 1.8 || p.y > 1.5) continue;
      const k = pk.data.kind;
      if (k === 'health' && p.hp < p.maxHp) this.requestTake(pk);
      else if (k === 'armor' && p.armor < 100) this.requestTake(pk);
      else if (k === 'ammo' && p.weapons.some((w) => w !== 'fists' && (p.ammo[w] || 0) < WEAPONS[w].max)) this.requestTake(pk);
      else if (k === 'weapon') {
        if (p.weapons.includes(pk.data.w)) { if ((p.ammo[pk.data.w] || 0) < WEAPONS[pk.data.w].max) this.requestTake(pk); }
        else if (d < nd) { nd = d; cand = pk; }
      }
    }
    if (cand) {
      const w = WEAPONS[cand.data.w];
      const replace = p.weapons.length >= 3 ? ` (ersetzt ${WEAPONS[p.weapons[p.cur === 0 ? 1 : p.cur]].name})` : '';
      this.prompt = `[${this.btn('interact')}] ${w.name} aufheben${replace}`;
      if (this.input.pressed('interact')) this.requestTake(cand);
    } else if (this.input.pressed('interact') && p.meleeCd <= 0) {
      this.doMelee(p); // nichts zum Aufheben: X ist Nahkampf
    }
  }

  requestTake(pk) {
    if (pk.pending > this.time) return;
    pk.pending = this.time + 1;
    if (this.isHost) this.takePickup(pk.id, this.localId);
    else this.send('reqPickup', { id: pk.id });
  }

  applyPickup(d) {
    const p = this.local;
    if (d.kind === 'weapon') {
      const w = WEAPONS[d.w];
      const add = d.ammo ?? w.ammo;
      if (!p.weapons.includes(d.w)) {
        if (p.weapons.length < 3) { p.weapons.push(d.w); p.cur = p.weapons.length - 1; }
        else {
          const slot = p.cur === 0 ? 1 : p.cur;
          const old = p.weapons[slot];
          this.dropWeapon(old, p.ammo[old] || 0, p.x, p.z);
          delete p.ammo[old];
          p.weapons[slot] = d.w; p.cur = slot;
        }
        this.hud.toast(`${w.name}!`, 1.5);
        this.fx.text(w.name.toUpperCase(), p.x, 2.8, p.z, { color: '#ffffff', scale: 1.1 });
      }
      p.ammo[d.w] = Math.min(w.max, (p.ammo[d.w] || 0) + add);
    } else if (d.kind === 'ammo') {
      for (const id of p.weapons) if (id !== 'fists') p.ammo[id] = Math.min(WEAPONS[id].max, (p.ammo[id] || 0) + Math.ceil(WEAPONS[id].max * 0.35));
      this.fx.text('+MUNITION', p.x, 2.6, p.z, { color: '#ffe27d', scale: 0.9 });
    } else if (d.kind === 'health') {
      p.hp = Math.min(p.maxHp, p.hp + 40);
      this.fx.text('+40 HP', p.x, 2.6, p.z, { color: '#ff8a8a', scale: 1 });
    } else if (d.kind === 'armor') {
      p.armor = Math.min(100, p.armor + 50);
      this.fx.text('+PANZERUNG', p.x, 2.6, p.z, { color: '#8ad0ff', scale: 1 });
    }
    sfx.pickup();
  }

  dropWeapon(w, ammo, x, z) {
    if (ammo <= 0) return;
    const data = { kind: 'weapon', w, ammo, x: r2(x + 0.6), z: r2(z + 0.6) };
    if (this.isHost) this.spawnPickup(data);
    else this.send('reqDrop', data);
  }

  healZoneEffects(dt) {
    const p = this.local;
    let inZone = false;
    for (const hz of this.healZones.values()) if (Math.hypot(hz.x - p.x, hz.z - p.z) < hz.r) inZone = true;
    if (!inZone) { p.healRevive = 0; return; }
    if (p.downed) {
      p.healRevive += dt;
      if (p.healRevive > 1.5) { p.revive(0.4); p.healRevive = 0; sfx.revive(); this.hud.toast('Neu gestartet!', 1.5); }
    } else if (!p.dead) p.hp = Math.min(p.maxHp, p.hp + 14 * dt);
  }

  // ---------- Kamera ----------
  updateCamera(dt) {
    const p = this.local;
    let tx = p.x, tz = p.z, ty = p.y;
    if (p.dead && this.partner && !this.partner.dead) { tx = this.partner.x; tz = this.partner.z; ty = this.partner.y; }
    this.aimBlend += ((p.aiming ? 1 : 0) - this.aimBlend) * (1 - Math.exp(-12 * dt));
    this.camY += (ty - this.camY) * (1 - Math.exp(-10 * dt));
    this.fovKick += ((p.dashT > 0 ? 10 : p.slideT > 0 ? 5 : 0) - this.fovKick) * (1 - Math.exp(-10 * dt));
    this.camRoll += ((p.wall ? -p.wall * 0.13 : 0) - this.camRoll) * (1 - Math.exp(-8 * dt));
    const k = this.aimBlend;
    const dist = 5.0 - 2.1 * k, shoulder = 0.8 - 0.15 * k;
    const h = (p.downed ? 1.1 : p.slideT > 0 ? 1.15 : 1.7) + this.camY * 0.9;
    const yaw = this.camYaw, pitch = this.camPitch;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
    const px = tx + rx * shoulder, pz = tz + rz * shoulder;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const d3 = new THREE.Vector3(fx * cp, -sp, fz * cp);
    let cx = px - d3.x * dist, cy = h - d3.y * dist, cz = pz - d3.z * dist;
    const vx = cx - tx, vz = cz - tz, L = Math.hypot(vx, vz);
    if (L > 0.01) {
      const t = this.level.raycast(tx, tz, vx / L, vz / L, L + 0.3, true);
      if (t < L + 0.3) {
        const kk = Math.max(0.05, (t - 0.3) / L);
        cx = tx + vx * kk; cz = tz + vz * kk;
      }
    }
    cy = clamp(cy, 0.4, WALL_H - 0.3);
    this.camPos.set(cx, cy, cz);
    const sh = this.fx.shake * 0.25;
    this.camera.position.set(cx + (Math.random() - 0.5) * sh, cy + (Math.random() - 0.5) * sh, cz + (Math.random() - 0.5) * sh);
    this.camera.lookAt(px + d3.x * 20, h + d3.y * 20, pz + d3.z * 20);
    if (Math.abs(this.camRoll) > 0.001) this.camera.rotateZ(this.camRoll);
    const bt = 1 - (this.worldScale - MOVE.btScale) / (1 - MOVE.btScale);
    const fov = 72 - 18 * k + this.fovKick - bt * 6;
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }

  get btAmount() { return clamp(1 - (this.worldScale - MOVE.btScale) / (1 - MOVE.btScale), 0, 1); }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  // =====================================================================
  // Host: Simulation
  // =====================================================================
  hostUpdate(dt, wdt) {
    this.flowTimer -= dt;
    if (this.flowTimer <= 0) {
      this.flowTimer = 0.25;
      const src = this.players.filter((p) => this.isTargetable(p)).map((p) => [Math.floor(p.x / CELL), Math.floor(p.z / CELL)]);
      this.flow = src.length ? this.level.bfs(src) : null;
    }
    for (const e of [...this.enemies.values()]) if (!e.dead) enemyAI(e, this, wdt);
    const arr = [...this.enemies.values()];
    for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
      const a = arr[i], b = arr[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.r + b.r;
      if (d < min && d > 0.001) {
        const push = (min - d) / 2, nx = dx / d, nz = dz / d;
        a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      }
    }
    const boss = arr.find((e) => e.type === 'boss');
    this.bossFrac = boss ? Math.max(0, boss.hp / boss.maxHp) : null;
    this.updateTurretsHost(wdt);

    const anyStanding = this.players.some((p) => p.standing);
    if (!anyStanding && this.failTimer < 0) {
      this.failTimer = 3;
      this.broadcastToast('ALLE OFFLINE! Stockwerk startet neu...', 3);
    }
    if (this.failTimer >= 0) {
      this.failTimer -= dt;
      if (this.failTimer < 0) this.startFloor(this.floor, true);
      return;
    }
    if (this.exitOpen) {
      const ex = this.level.exit;
      const need = this.players.filter((p) => !p.dead);
      const inZone = need.filter((p) => !p.downed && Math.hypot(p.x - ex.x, p.z - ex.z) < 2.6);
      if (need.length && inZone.length === need.length) {
        this.exitTimer += dt;
        if (this.exitTimer > 0.8) {
          this.exitTimer = 0;
          if (this.floor === 0) this.win();
          else this.startFloor(this.floor - 1);
        }
      } else {
        this.exitTimer = 0;
        if (inZone.length && !this._waitToast) { this._waitToast = true; this.broadcastToast('Wartet auf euren Partner am Exit!', 2); }
        if (!inZone.length) this._waitToast = false;
      }
    }
  }

  isTargetable(p) { return p.standing; }
  // Trifft ein Angriff auf Höhe "h" die Figur? (Springen und Sliden weichen aus)
  reach(p, h) { return p.y < h && !(p.dodgeT > 0); }
  bodyHit(p, y, r) { const top = p.y + (p.sliding ? 0.85 : 1.8); return p.y < y + r && top > y - r; }

  targetFor(e) {
    let best = null, bd = Infinity;
    for (const p of this.players) {
      if (!this.isTargetable(p)) continue;
      const d = Math.hypot(p.x - e.x, p.z - e.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  alertEnemy(e) {
    e.alert = true;
    if (Math.random() < 0.3) this.fxAll({ k: 'text', x: e.x, z: e.z, w: '!', c: '#ff8080' });
    for (const o of this.enemies.values()) if (!o.alert && Math.hypot(o.x - e.x, o.z - e.z) < 9) o.alert = true;
  }

  pathDir(e, tgt, los, dist, dx, dz) {
    if (los && dist < 10) return [dx, dz];
    if (!this.flow) return [dx, dz];
    return this.level.flowStep(this.flow, e.x, e.z) || [dx, dz];
  }

  collideEnemy(e) {
    this.level.collideCircle(e, e.r);
    for (const w of this.walls.values()) pushOutOfBox(e, e.r, w.x - w.hx, w.z - w.hz, w.x + w.hx, w.z + w.hz);
    for (const p of this.players) {
      if (p.dead || p.y > 1.3) continue;
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz), min = e.r + PLAYER_R;
      if (d < min && d > 0.001) { e.x += (dx / d) * (min - d) * 0.5; e.z += (dz / d) * (min - d) * 0.5; }
    }
    this.level.collideCircle(e, e.r);
  }

  damageEnemy(id, dmg, kx, kz, stun, by) {
    const e = this.enemies.get(id);
    if (!e || e.dead) return;
    e.hp -= dmg;
    e.vx += kx * e.kb; e.vz += kz * e.kb;
    if (stun) e.stun = Math.max(e.stun, stun * (e.type === 'boss' ? 0.15 : e.type === 'brute' ? 0.5 : 1));
    e.flash = 0.1;
    if (!e.alert) this.alertEnemy(e);
    if (e.hp <= 0) this.killEnemy(e, by);
  }

  killEnemy(e, by, silent = false) {
    if (e.dead) return;
    e.dead = true;
    this.enemies.delete(e.id);
    e.dispose(this.scene);
    this.onEnemyDied({ id: e.id, x: r2(e.x), z: r2(e.z), by, s: silent, h: r2(e.model.size * 1.8) });
    this.send('died', { id: e.id, x: r2(e.x), z: r2(e.z), by, s: silent, h: r2(e.model.size * 1.8) });
    if (!silent) {
      const r = Math.random();
      if (e.type === 'brute') {
        const d = TOP_FLOOR - this.floor;
        const pool = d <= 5 ? ['shotgun', 'rifle'] : ['rifle', 'rocket', 'shotgun'];
        if (Math.random() < 0.5) this.spawnPickup({ kind: 'weapon', w: pool[(Math.random() * pool.length) | 0], x: r2(e.x), z: r2(e.z) });
        else this.spawnPickup({ kind: 'ammo', x: r2(e.x), z: r2(e.z) });
      } else if (e.type !== 'boss' && r < 0.24) {
        const k = Math.random();
        this.spawnPickup({ kind: k < 0.55 ? 'ammo' : k < 0.85 ? 'health' : 'armor', x: r2(e.x), z: r2(e.z) });
      }
    }
    if (e.type === 'boss') {
      for (const o of [...this.enemies.values()]) this.killEnemy(o, null, true);
      this.broadcastToast('DER ADMINISTRATOR IST ERLEDIGT! Ab zum Ausgang!', 4);
    }
    this.enemiesLeft = this.enemies.size;
    if (this.enemiesLeft === 0 && !this.exitOpen) this.openExit();
  }

  onEnemyDied(d) {
    const e = this.enemies.get(d.id);
    if (e) { this.enemies.delete(d.id); e.dispose(this.scene); }
    this.fx.derez(d.x, d.z, d.h || 1.8);
    if (!d.s) {
      
      if (d.by === this.localId) { this.local.kills++; sfx.kill(); this.gainFocus(7); }
    }
  }

  openExit() {
    this.exitOpen = true;
    this.level.setExitOpen(true);
    const msg = this.floor === 0 ? 'Ausgang offen! Raus hier!' : 'Stockwerk sauber! Ab zum Exit ▼';
    this.hud.toast(msg, 3); sfx.floor();
    this.send('exit', { msg });
  }

  bomberExplode(e) {
    const { x, z } = e;
    this.killEnemy(e, null, true);
    this.explode(x, z, e.def.radius, e.dmg, 'e', null);
  }

  explode(x, z, radius, dmg, src, by) {
    this.fxAll({ k: 'boom', x: r2(x), z: r2(z), r: radius });
    for (const e of [...this.enemies.values()]) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < radius + e.r) {
        const f = 1 - 0.5 * Math.min(1, d / radius);
        const nx = (e.x - x) / (d || 1), nz = (e.z - z) / (d || 1);
        this.damageEnemy(e.id, dmg * f, nx * 12, nz * 12, 0.4, by);
      }
    }
    if (src === 'e') {
      for (const p of this.players) {
        if (!this.isTargetable(p) || !this.reach(p, 2.4)) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < radius + 0.4) this.hurtPlayer(p, dmg * (1 - 0.5 * Math.min(1, d / radius)), x, z);
      }
    }
  }

  hurtPlayer(p, dmg, sx, sz) {
    if (p.isLocal) this.applyLocalDamage(dmg);
    else this.send('hurt', { d: r2(dmg), x: r2(sx), z: r2(sz) });
  }

  applyLocalDamage(dmg) {
    const p = this.local;
    const wasDown = p.downed;
    const taken = p.takeDamage(dmg);
    if (taken <= 0) return;
    this.hud.damage(); sfx.hurt();
    this.fx.shake = Math.min(1, this.fx.shake + 0.3);
    this.fx.hurt = Math.min(1, this.fx.hurt + 0.6);
    if (!wasDown && p.downed) {
      sfx.down();
      this.fx.hurt = 1;
      this.setBulletTime(false);
      this.hud.toast(this.partner && this.partner.standing ? `OFFLINE! Partner muss dich mit [${BUTTONS.pad.interact}/${BUTTONS.key.interact}] neu starten` : 'OFFLINE!', 3);
    }
  }

  bossSummon(boss) {
    const types = ['grunt', 'bomber', 'guard'];
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      let x = boss.x + Math.sin(a) * 3.5, z = boss.z + Math.cos(a) * 3.5;
      if (this.level.solidAt(x, z)) { x = boss.x; z = boss.z; }
      this.addEnemy(types[i], x, z, this.enemyScale, true);
    }
    this.fxAll({ k: 'text', x: boss.x, z: boss.z, w: 'VERSTÄRKUNG', c: '#ff8080' });
  }

  updateTurretsHost(dt) {
    const d = TOP_FLOOR - this.floor;
    for (const t of this.turrets.values()) {
      t.fireT -= dt;
      let best = null, bd = 17;
      for (const e of this.enemies.values()) {
        const dist = Math.hypot(e.x - t.x, e.z - t.z);
        if (dist < bd && this.level.los(t.x, t.z, e.x, e.z)) { bd = dist; best = e; }
      }
      t.target = best;
      if (best && t.fireT <= 0) {
        t.fireT = 0.22;
        const nx = (best.x - t.x) / (bd || 1), nz = (best.z - t.z) / (bd || 1);
        const shot = { x: r2(t.x), z: r2(t.z), e: [[r2(best.x), r2(best.z)]], w: 'turret', y: 1.05 };
        this.playShot(shot, true); this.send('shot', shot);
        this.damageEnemy(best.id, 7 + d, nx * 1, nz * 1, 0, t.owner);
      }
    }
  }

  // ---------- Projektile ----------
  spawnProjectile(d) {
    d.id = this.newId();
    this.createProjectile(d);
    this.send('proj', d);
  }

  createProjectile(d) {
    const p = { ...d, life: d.k === 'rocket' ? 4 : 3.5, rip: 0, nm: false };
    p.mesh = makeProjectileModel(d.k);
    p.mesh.position.set(d.x, BULLET_Y, d.z);
    p.mesh.rotation.y = Math.atan2(d.vx, d.vz);
    this.scene.add(p.mesh);
    this.projectiles.set(d.id, p);
    const dist = Math.hypot(d.x - this.local.x, d.z - this.local.z);
    if (d.o === 'e') sfx.enemyShot(clamp(1 - dist / 35, 0.1, 1));
  }

  removeProjectile(id) {
    const p = this.projectiles.get(id);
    if (!p) return;
    this.scene.remove(p.mesh);
    this.projectiles.delete(id);
  }

  updateProjectiles(wdt, dt) {
    const slow = this.worldScale < 0.7;
    const me = this.local;
    for (const p of [...this.projectiles.values()]) {
      p.x += p.vx * wdt; p.z += p.vz * wdt; p.life -= wdt;
      p.mesh.position.set(p.x, BULLET_Y, p.z);
      if (slow && p.o === 'e') {
        p.rip -= dt;
        if (p.rip <= 0) { p.rip = 0.08; this.fx.ripple(p.x, BULLET_Y, p.z, Math.atan2(p.vx, p.vz)); }
      }
      let dead = p.life <= 0 ? 'time' : null;
      if (!dead && this.level.solidAt(p.x, p.z)) dead = 'wall';
      if (!dead && p.o === 'e') {
        for (const w of this.walls.values()) {
          if (Math.abs(p.x - w.x) < w.hx + p.r && Math.abs(p.z - w.z) < w.hz + p.r) {
            dead = 'shield'; this.fx.sparks(p.x, BULLET_Y, p.z, 0x29e0ff, 4, 4); break;
          }
        }
        // Knapp ausgewichen? (Sprung, Slide oder Dash) -> Fokus
        if (!dead && !p.nm && me.standing && Math.hypot(me.x - p.x, me.z - p.z) < p.r + PLAYER_R + 0.25) {
          if (!this.bodyHit(me, BULLET_Y, p.r) || me.dodgeT > 0) {
            p.nm = true;
            this.gainFocus(7);
            this.fx.text('KNAPP!', me.x, 2.9 + me.y, me.z, { color: '#ffffff', scale: 0.7, life: 0.6 });
            sfx.nearMiss();
          }
        }
      }
      if (this.isHost && !dead) {
        if (p.o === 'e') {
          for (const pl of this.players) {
            if (this.isTargetable(pl) && Math.hypot(pl.x - p.x, pl.z - p.z) < p.r + PLAYER_R + 0.05 && this.bodyHit(pl, BULLET_Y, p.r) && !(pl.dodgeT > 0)) {
              this.hurtPlayer(pl, p.dmg, p.x, p.z); dead = 'hit'; break;
            }
          }
        } else {
          for (const e of this.enemies.values()) if (Math.hypot(e.x - p.x, e.z - p.z) < e.r + p.r + 0.1) { dead = 'hit'; break; }
        }
      }
      if (dead) {
        if (this.isHost) {
          if (p.k === 'rocket') this.explode(p.x - p.vx * 0.02, p.z - p.vz * 0.02, WEAPONS.rocket.radius, p.dmg, 'p', p.by);
          if (dead === 'hit' || p.k === 'rocket') this.send('projRm', { id: p.id });
        }
        this.removeProjectile(p.id);
      }
    }
  }

  // ---------- Pickups ----------
  createPickup(d) {
    if (this.pickups.has(d.id)) return;
    const mesh = makePickupModel(d.kind, d.w);
    mesh.position.set(d.x, 0, d.z);
    this.scene.add(mesh);
    this.pickups.set(d.id, { id: d.id, x: d.x, z: d.z, data: d, mesh, pending: 0, phase: Math.random() * 6 });
  }

  spawnPickup(d) {
    d.id = this.newId();
    this.createPickup(d);
    this.send('pickup', d);
  }

  removePickup(id) {
    const pk = this.pickups.get(id);
    if (!pk) return null;
    this.scene.remove(pk.mesh);
    this.pickups.delete(id);
    return pk;
  }

  takePickup(id, by) {
    const pk = this.removePickup(id);
    if (!pk) return;
    this.send('pickupTaken', { id, by });
    if (by === this.localId) this.applyPickup(pk.data);
  }

  // ---------- Fähigkeiten-Objekte ----------
  createWall(d) {
    const mesh = makeShieldWallModel(d.hx, d.hz);
    mesh.position.set(d.x, 0, d.z);
    this.scene.add(mesh);
    this.walls.set(d.id, { ...d, t: d.dur, mesh });
    
    this.fx.ring(d.x, d.z, 3, 0x29e0ff);
  }

  createTurret(d) {
    const mesh = makeTurretModel();
    mesh.position.set(d.x, 0, d.z);
    this.scene.add(mesh);
    this.turrets.set(d.id, { ...d, t: d.dur, mesh, fireT: 0.5, yaw: 0, target: null });
    
  }

  createHealZone(d) {
    const mesh = makeHealZoneModel(d.r);
    mesh.position.set(d.x, 0, d.z);
    this.scene.add(mesh);
    this.healZones.set(d.id, { ...d, t: d.dur, mesh });
    
  }

  updateWorldObjects(dt, wdt) {
    for (const [id, w] of this.walls) {
      w.t -= dt;
      w.mesh.userData.mat.opacity = 0.28 + 0.12 * Math.sin(this.time * 8) + (w.t < 2 ? (Math.floor(this.time * 10) % 2) * -0.2 : 0);
      if (w.t <= 0) { this.scene.remove(w.mesh); this.walls.delete(id); }
    }
    for (const [id, h] of this.healZones) {
      h.t -= dt;
      h.mesh.userData.plus.position.y = 1.3 + Math.sin(this.time * 4) * 0.2;
      if (h.t <= 0) { this.scene.remove(h.mesh); this.healZones.delete(id); }
    }
    for (const [id, t] of this.turrets) {
      t.t -= dt;
      let tgt = t.target;
      if (!this.isHost) {
        let bd = 17; tgt = null;
        for (const e of this.enemies.values()) { const d = Math.hypot(e.x - t.x, e.z - t.z); if (d < bd) { bd = d; tgt = e; } }
      }
      if (tgt && !tgt.dead) t.yaw = lerpAngle(t.yaw, Math.atan2(tgt.x - t.x, tgt.z - t.z), 1 - Math.exp(-12 * wdt));
      t.mesh.userData.head.rotation.y = t.yaw;
      if (t.t <= 0) { this.scene.remove(t.mesh); this.turrets.delete(id); this.fx.text('OFFLINE', t.x, 1.8, t.z, { color: '#999999', scale: 0.8 }); }
    }
    for (const pk of this.pickups.values()) {
      const it = pk.mesh.userData.item;
      it.position.y = 0.8 + Math.sin(this.time * 3 + pk.phase) * 0.15;
      it.rotation.y += dt * 1.8;
    }
  }

  // ---------- Effekte (für beide Seiten) ----------
  fxAll(d) { this.playFx(d); this.send('fx', d); }

  playFx(d) {
    const dist = Math.hypot(d.x - this.local.x, d.z - this.local.z);
    if (d.k === 'boom') {
      this.fx.boom(d.x, d.z, d.r);
      sfx.boom(clamp(1 - dist / 50, 0.15, 1));
      this.fx.shake = Math.min(1, this.fx.shake + clamp(1 - dist / 20, 0, 0.8));
    } else if (d.k === 'ring') this.fx.ring(d.x, d.z, d.r, d.c);
    else if (d.k === 'shock') { this.fx.shock(d.x, d.y, d.z, d.dx, d.dz, d.s); if (d.s > 0.7) sfx.punch(d.s > 1.2 ? 2 : 1, clamp(1 - dist / 30, 0.2, 1)); }
    else if (d.k === 'text') this.fx.text(d.w, d.x, 2.8, d.z, { color: d.c || '#ffffff', scale: 1 });
  }

  playShot(d, local = false) {
    const y = d.y || 1.4;
    const a = new THREE.Vector3(d.x, y, d.z);
    const b = new THREE.Vector3();
    for (const [ex, ez] of d.e) { b.set(ex, 1.2, ez); this.fx.tracer(a, b, d.w === 'turret' ? 0x9dffc0 : 0xfff3a0, d.w === 'turret' ? 0.04 : 0.05); }
    this.fx.flash(a, 0.5);
    const dist = Math.hypot(d.x - this.local.x, d.z - this.local.z);
    sfx.shot(d.w, clamp(1 - dist / 40, 0.08, 1) * (local ? 0.7 : 0.8));
  }

  broadcastToast(msg, dur) { this.hud.toast(msg, dur); this.send('toast', { msg, dur }); }

  win() {
    const stats = this.stats();
    this.send('win', stats);
    this.end(stats);
  }

  stats() {
    return { time: Math.round((performance.now() - this.startTime) / 1000), kills: this.players.map((p) => ({ id: p.id, cls: p.cls.name, kills: p.kills })) };
  }

  end(stats) {
    this.ended = true;
    setSlowmo(0);
    sfx.win();
    if (this.onEnd) this.onEnd(stats);
  }

  // =====================================================================
  // Netzwerk-Nachrichten
  // =====================================================================
  onMsg(m) {
    const d = m.d;
    switch (m.t) {
      // --- vom Host ---
      case 'floor':
        this.loadFloor(d.floor, d.seed, d.restart);
        for (const pk of d.pickups) this.createPickup(pk);
        break;
      case 'snap': this.onSnap(d); break;
      case 'pickup': this.createPickup(d); break;
      case 'pickupTaken': {
        const pk = this.removePickup(d.id);
        if (pk && d.by === this.localId) this.applyPickup(pk.data);
        break;
      }
      case 'hurt': this.applyLocalDamage(d.d); break;
      case 'proj': this.createProjectile(d); break;
      case 'projRm': this.removeProjectile(d.id); break;
      case 'died': this.onEnemyDied(d); break;
      case 'exit':
        this.exitOpen = true; if (this.level) this.level.setExitOpen(true);
        this.hud.toast(d.msg, 3); sfx.floor();
        break;
      case 'toast': this.hud.toast(d.msg, d.dur); break;
      case 'win': this.end(d); break;
      // --- vom Client ---
      case 'state': if (this.partner) this.partner.applyRemote(d); break;
      case 'hit': if (this.isHost) this.damageEnemy(d.id, d.d, d.kx, d.kz, d.s, this.partner ? this.partner.id : 1); break;
      case 'reqPickup': if (this.isHost) this.takePickup(d.id, this.partner.id); break;
      case 'reqDrop': if (this.isHost) this.spawnPickup(d); break;
      case 'rocket': if (this.isHost) this.spawnProjectile(d); break;
      // --- beide Richtungen ---
      case 'wall': this.createWall(d); break;
      case 'turret': this.createTurret(d); break;
      case 'heal': this.createHealZone(d); break;
      case 'shot': this.playShot(d); if (this.partner) this.partner.firingT = 0.2; break;
      case 'punch': if (this.partner) this.partner.punchT = 0.18; break;
      case 'combo': if (this.partner) this.partner.playCombo(d.m); break;
      case 'fx': this.playFx(d); break;
      case 'bt': this.bt.partner = !!d.on; if (d.on) sfx.btOn(); break;
      case 'revive':
        if (this.local.downed) { this.local.revive(0.4); sfx.revive(); this.hud.toast('Neu gestartet! Danke, Partner!', 2); }
        break;
    }
  }

  onSnap(s) {
    if (!this.loaded) return;
    const seen = new Set();
    for (const a of s.e) {
      const [id, ti, x, z, rot, hpf, fl] = a;
      seen.add(id);
      let e = this.enemies.get(id);
      if (!e) {
        e = new Enemy(id, ENEMY_TYPES[ti], x, z, null, this.scene);
        e.rot = rot;
        this.enemies.set(id, e);
      }
      e.netX = x; e.netZ = z; e.netRot = rot; e.hpFrac = hpf; e.flags = fl;
      e.hp = hpf * e.maxHp;
    }
    for (const [id, e] of this.enemies) if (!seen.has(id)) { e.dispose(this.scene); this.enemies.delete(id); }
    if (this.partner) this.partner.applyRemote(s.p);
    this.enemiesLeft = s.left;
    if (s.open && !this.exitOpen) { this.exitOpen = true; this.level.setExitOpen(true); }
    this.bossFrac = s.b;
  }

  dispose() {
    setSlowmo(0);
    this.clearEntities();
    if (this.level) this.level.dispose();
    this.scene.traverse((o) => {
      if (o.geometry && !o.isSprite) o.geometry.dispose();
    });
  }
}
