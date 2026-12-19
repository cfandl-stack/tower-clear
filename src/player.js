import { CLASSES, WEAPONS, MOVE, COMBO, r2, lerpAngle } from './config.js';
import { makePlayerModel, animateHumanoid, setGun, makeTextSprite, setFlash } from './models.js';

// Animations-Bits fürs Netz
export const AN = { slide: 1, dash: 2, wallR: 4, wallL: 8, air: 16, kick: 32, up: 64 };

export class Player {
  constructor(id, clsId, isLocal, scene) {
    this.id = id;
    this.clsId = clsId;
    this.cls = CLASSES[clsId];
    this.isLocal = isLocal;
    this.x = 0; this.z = 0; this.y = 0; this.yaw = 0;
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.grounded = true; this.jumps = 0; this.airDash = 1; this.coyote = 0;
    this.dashT = 0; this.dashCd = 0; this.dashDir = [0, 1];
    this.slideT = 0;
    this.wall = 0; this.wallN = [0, 0]; this.wallT = 0; this.wallCd = 0;
    this.flipT = 0; this.flipType = 0; this.flipId = 0;
    this.kickT = 0; this.flyKick = false; this.kickHit = null;
    this.comboStep = -1; this.comboT = 0; this.comboLast = -1; this.comboWindow = 0; this.comboQueued = false;
    this.comboDir = [0, 1]; this.comboSpeed = 0; this.comboHit = false;
    this.focus = 40;
    this.maxHp = this.cls.hp; this.hp = this.maxHp; this.armor = 0;
    this.weapons = ['fists']; this.ammo = {}; this.cur = 0;
    this.cd1 = 0; this.cd2 = 0; this.fireCd = 0; this.meleeCd = 0;
    this.dodgeT = 0;
    this.downed = false; this.dead = false; this.bleed = 0; this.healRevive = 0;
    this.firingT = 0; this.punchT = 0; this.moving = false; this.aiming = false; this.hurtT = 0;
    this.kills = 0; this.hasState = isLocal;
    this.netX = 0; this.netZ = 0; this.netY = 0; this.netYaw = 0; this.remoteW = 'fists'; this.an = 0;
    this.ghostT = 0; this.onGhost = null; this.btGhost = false;
    this.loadout = null;
    this.model = makePlayerModel(clsId, id);
    scene.add(this.model.root);
    this.label = makeTextSprite(`P${id + 1} ${this.cls.name}`, { color: id === 0 ? '#bfe6ff' : '#ffd9a8', size: 0.85 });
    this.label.position.y = 2.45;
    this.label.visible = !isLocal;
    this.model.root.add(this.label);
    this.help = makeTextSprite('HILFE!', { color: '#ffffff', bg: 'rgba(190,40,40,0.9)', size: 1.1 });
    this.help.position.y = 1.4;
    this.help.visible = false;
    this.model.root.add(this.help);
  }

  get weaponId() { return this.isLocal ? this.weapons[this.cur] : this.remoteW; }
  get weapon() { return WEAPONS[this.weapons[this.cur]]; }
  get standing() { return !this.dead && !this.downed; }
  get sliding() { return this.isLocal ? this.slideT > 0 : (this.an & AN.slide) !== 0; }

  animBits() {
    return (this.slideT > 0 ? AN.slide : 0) | (this.dashT > 0 ? AN.dash : 0) | (this.wall > 0 ? AN.wallR : 0) | (this.wall < 0 ? AN.wallL : 0) |
      (!this.grounded ? AN.air : 0) | (this.kickT > 0 ? AN.kick : 0) | (this.vy > 0 ? AN.up : 0);
  }

  serialize() {
    return {
      x: r2(this.x), z: r2(this.z), py: r2(this.y), y: r2(this.yaw), hp: Math.ceil(this.hp), mh: this.maxHp, ar: Math.round(this.armor),
      w: this.weapons[this.cur], dn: this.downed, dd: this.dead, f: this.firingT > 0 ? 1 : 0, m: this.moving ? 1 : 0,
      pu: this.punchT > 0 ? 1 : 0, k: this.kills, bl: Math.ceil(this.bleed),
      an: this.animBits(), fi: this.flipId, ft: this.flipType, dg: this.dodgeT > 0 ? 1 : 0,
    };
  }

  applyRemote(s) {
    if (!s) return;
    if (!this.hasState) { this.x = s.x; this.z = s.z; this.y = s.py || 0; }
    this.netX = s.x; this.netZ = s.z; this.netY = s.py || 0; this.netYaw = s.y;
    this.hp = s.hp; this.maxHp = s.mh; this.armor = s.ar;
    this.downed = s.dn; this.dead = s.dd; this.remoteW = s.w;
    if (s.f) this.firingT = 0.2;
    if (s.pu) this.punchT = 0.15;
    this.moving = !!s.m; this.kills = s.k; this.bleed = s.bl;
    this.an = s.an || 0;
    if (s.dg) this.dodgeT = 0.12;
    if (s.fi != null && s.fi !== this.flipId) { if (this.hasState) { this.flipT = MOVE.flipT; this.flipType = s.ft; } this.flipId = s.fi; }
    this.hasState = true;
  }

  takeDamage(dmg) {
    if (this.dead || this.downed || this.dodgeT > 0) return 0;
    let rest = dmg;
    if (this.armor > 0) { const ab = Math.min(this.armor, dmg * 0.66); this.armor -= ab; rest -= ab; }
    this.hp -= rest;
    this.hurtT = 0.12;
    if (this.hp <= 0) { this.hp = 0; this.downed = true; this.bleed = 30; this.healRevive = 0; this.resetMotion(); }
    return rest;
  }

  resetMotion() {
    this.dashT = 0; this.slideT = 0; this.wall = 0; this.flipT = 0; this.kickT = 0; this.flyKick = false; this.comboStep = -1;
  }

  // Partner: Kombo-Schlag abspielen (nur Darstellung)
  playCombo(m) {
    if (m == null || !COMBO[m]) return;
    this.comboStep = m; this.comboT = 0;
  }

  revive(frac = 0.4) {
    this.downed = false; this.dead = false;
    this.hp = Math.max(this.hp, Math.round(this.maxHp * frac));
    this.bleed = 0;
  }

  saveLoadout() {
    this.loadout = { weapons: [...this.weapons], ammo: { ...this.ammo }, cur: this.cur, armor: this.armor, hp: this.hp, focus: this.focus };
  }

  restoreLoadout() {
    const l = this.loadout;
    if (!l) return;
    this.weapons = [...l.weapons]; this.ammo = { ...l.ammo }; this.cur = l.cur; this.armor = l.armor; this.focus = l.focus;
    this.hp = Math.max(l.hp, Math.round(this.maxHp * 0.5));
  }

  onFloorStart(restart, spawn) {
    this.x = spawn.x; this.z = spawn.z; this.y = 0; this.netX = spawn.x; this.netZ = spawn.z; this.netY = 0;
    this.vx = this.vz = this.vy = 0; this.grounded = true;
    this.yaw = Math.PI / 4; this.netYaw = this.yaw;
    this.resetMotion();
    if (this.isLocal) {
      if (restart) { this.restoreLoadout(); this.downed = false; this.dead = false; }
      else {
        if (this.dead || this.downed) { this.dead = false; this.downed = false; this.hp = Math.max(this.hp, Math.round(this.maxHp * 0.5)); }
        this.saveLoadout();
      }
      this.cd1 = 0; this.cd2 = 0; this.bleed = 0; this.dodgeT = 0;
    }
    this.model.root.position.set(this.x, 0, this.z);
  }

  updateVisual(dt) {
    if (!this.isLocal) {
      const k = 1 - Math.exp(-14 * dt);
      this.x += (this.netX - this.x) * k;
      this.z += (this.netZ - this.z) * k;
      this.y += (this.netY - this.y) * (1 - Math.exp(-20 * dt));
      this.yaw = lerpAngle(this.yaw, this.netYaw, k);
      this.dodgeT = Math.max(0, this.dodgeT - dt);
    }
    this.firingT = Math.max(0, this.firingT - dt);
    this.punchT = Math.max(0, this.punchT - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.flipT = Math.max(0, this.flipT - dt);
    if (!this.isLocal && this.comboStep >= 0) { this.comboT += dt; if (this.comboT >= COMBO[this.comboStep].dur) this.comboStep = -1; }
    const an = this.isLocal ? this.animBits() : this.an;
    const m = this.model;
    m.root.visible = !this.dead;
    m.root.position.set(this.x, this.y, this.z);
    m.root.rotation.y = this.yaw;
    const wid = this.weaponId;
    setGun(m, wid);
    m.vest.visible = this.armor > 0;
    setFlash(m, this.hurtT > 0);
    let flip = 0, flipAxis = 'x';
    if (this.flipT > 0 && !this.downed) {
      const t = 1 - this.flipT / MOVE.flipT;
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const a = e * Math.PI * 2;
      const ft = this.flipType;
      flip = ft === 0 ? a : ft === 1 ? -a : ft === 2 ? a : -a;
      flipAxis = ft <= 1 ? 'x' : 'z';
    }
    const dash = (an & AN.dash) !== 0;
    animateHumanoid(m, dt, {
      moving: this.moving, speed: this.isLocal ? Math.hypot(this.vx, this.vz) / 4.2 : this.cls.speed / 4.2,
      armed: wid !== 'fists' && !this.downed, punch: this.punchT > 0, downed: this.downed,
      air: (an & AN.air) !== 0 && !(an & (AN.wallL | AN.wallR)), vy: an & AN.up ? 1 : -1, slide: (an & AN.slide) !== 0, dash,
      wall: an & AN.wallR ? 1 : an & AN.wallL ? -1 : 0, kick: (an & AN.kick) !== 0, flip, flipAxis, firing: this.firingT > 0.1,
      combo: this.comboStep >= 0 && !this.downed ? { m: this.comboStep, t: Math.min(1, this.comboT / COMBO[this.comboStep].dur), hit: COMBO[this.comboStep].hit } : null,
    });
    // Nachbilder bei Dash, Flips und in der Zeitlupe
    this.ghostT -= dt;
    const combo = this.comboStep >= 0;
    const want = dash || combo || (this.flipT > 0 && this.flipT < MOVE.flipT * 0.8) || (this.btGhost && this.moving) || (an & AN.slide);
    if (want && this.ghostT <= 0 && this.onGhost && !this.dead) {
      this.ghostT = dash ? 0.025 : combo ? 0.07 : this.btGhost ? 0.06 : 0.045;
      this.onGhost(this);
    }
    this.help.visible = this.downed && !this.isLocal;
    this.label.visible = !this.isLocal && !this.downed;
  }

  dispose(scene) {
    scene.remove(this.model.root);
  }
}
