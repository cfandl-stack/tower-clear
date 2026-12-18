import { CLASSES, WEAPONS, r2, lerpAngle } from './config.js';
import { makePlayerModel, animateHumanoid, setGun, makeTextSprite, setFlash } from './models.js';

export class Player {
  constructor(id, clsId, isLocal, scene) {
    this.id = id;
    this.clsId = clsId;
    this.cls = CLASSES[clsId];
    this.isLocal = isLocal;
    this.x = 0; this.z = 0; this.yaw = 0;
    this.maxHp = this.cls.hp; this.hp = this.maxHp; this.armor = 0;
    this.weapons = ['fists']; this.ammo = {}; this.cur = 0;
    this.cd1 = 0; this.cd2 = 0; this.fireCd = 0; this.meleeCd = 0;
    this.dodgeT = 0; this.dodgeCd = 0; this.dodgeDir = [0, 1];
    this.downed = false; this.dead = false; this.bleed = 0; this.healRevive = 0;
    this.firingT = 0; this.punchT = 0; this.moving = false; this.aiming = false; this.hurtT = 0;
    this.kills = 0; this.hasState = isLocal;
    this.netX = 0; this.netZ = 0; this.netYaw = 0; this.remoteW = 'fists';
    this.loadout = null;
    this.model = makePlayerModel(clsId, id);
    scene.add(this.model.root);
    this.label = makeTextSprite(`P${id + 1} ${this.cls.name}`, { color: id === 0 ? '#7fb8ff' : '#ffb36b', size: 0.9 });
    this.label.position.y = 2.75;
    this.label.visible = !isLocal;
    this.model.root.add(this.label);
    this.help = makeTextSprite('HILFE!', { color: '#ffffff', bg: '#d62828', size: 1.1 });
    this.help.position.y = 1.9;
    this.help.visible = false;
    this.model.root.add(this.help);
  }

  get weaponId() { return this.isLocal ? this.weapons[this.cur] : this.remoteW; }
  get weapon() { return WEAPONS[this.weapons[this.cur]]; }
  get standing() { return !this.dead && !this.downed; }

  serialize() {
    return {
      x: r2(this.x), z: r2(this.z), y: r2(this.yaw), hp: Math.ceil(this.hp), mh: this.maxHp, ar: Math.round(this.armor),
      w: this.weapons[this.cur], dn: this.downed, dd: this.dead, f: this.firingT > 0 ? 1 : 0, m: this.moving ? 1 : 0,
      pu: this.punchT > 0 ? 1 : 0, k: this.kills, bl: Math.ceil(this.bleed),
    };
  }

  applyRemote(s) {
    if (!s) return;
    if (!this.hasState) { this.x = s.x; this.z = s.z; }
    this.netX = s.x; this.netZ = s.z; this.netYaw = s.y;
    this.hp = s.hp; this.maxHp = s.mh; this.armor = s.ar;
    this.downed = s.dn; this.dead = s.dd; this.remoteW = s.w;
    if (s.f) this.firingT = 0.2;
    if (s.pu) this.punchT = 0.15;
    this.moving = !!s.m; this.kills = s.k; this.bleed = s.bl;
    this.hasState = true;
  }

  takeDamage(dmg) {
    if (this.dead || this.downed || this.dodgeT > 0) return 0;
    let rest = dmg;
    if (this.armor > 0) { const ab = Math.min(this.armor, dmg * 0.66); this.armor -= ab; rest -= ab; }
    this.hp -= rest;
    this.hurtT = 0.12;
    if (this.hp <= 0) { this.hp = 0; this.downed = true; this.bleed = 30; this.healRevive = 0; }
    return rest;
  }

  revive(frac = 0.4) {
    this.downed = false; this.dead = false;
    this.hp = Math.max(this.hp, Math.round(this.maxHp * frac));
    this.bleed = 0;
  }

  saveLoadout() {
    this.loadout = { weapons: [...this.weapons], ammo: { ...this.ammo }, cur: this.cur, armor: this.armor, hp: this.hp };
  }

  restoreLoadout() {
    const l = this.loadout;
    if (!l) return;
    this.weapons = [...l.weapons]; this.ammo = { ...l.ammo }; this.cur = l.cur; this.armor = l.armor;
    this.hp = Math.max(l.hp, Math.round(this.maxHp * 0.5));
  }

  onFloorStart(restart, spawn) {
    this.x = spawn.x; this.z = spawn.z; this.netX = spawn.x; this.netZ = spawn.z;
    this.yaw = Math.PI / 4; this.netYaw = this.yaw;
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
      this.yaw = lerpAngle(this.yaw, this.netYaw, k);
    }
    this.firingT = Math.max(0, this.firingT - dt);
    this.punchT = Math.max(0, this.punchT - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    const m = this.model;
    m.root.visible = !this.dead;
    m.root.position.set(this.x, 0, this.z);
    m.root.rotation.y = this.yaw;
    const wid = this.weaponId;
    setGun(m, wid);
    m.vest.visible = this.armor > 0;
    setFlash(m, this.hurtT > 0);
    animateHumanoid(m, dt, {
      moving: this.moving, speed: this.cls.speed / 5, armed: wid !== 'fists' && !this.downed,
      punch: this.punchT > 0, downed: this.downed,
    });
    this.help.visible = this.downed && !this.isLocal;
    this.label.visible = !this.isLocal && !this.downed;
  }

  dispose(scene) {
    scene.remove(this.model.root);
  }
}
