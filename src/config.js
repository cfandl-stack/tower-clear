export const CELL = 2;
export const GRID = 26;
export const WALL_H = 3.4;
export const WORLD = CELL * GRID;
export const TOP_FLOOR = 10;
export const NET_RATE = 1 / 20;
export const PLAYER_R = 0.45;

export const CLASSES = {
  bollwerk: {
    id: 'bollwerk', name: 'Bollwerk', hp: 150, speed: 5.3, color: 0x2f7bff, size: 1.12,
    desc: 'Robuster Brocken mit Energieschild.',
    a1: { name: 'Schildwand', cd: 14, desc: 'Energiewand: blockiert Gegner und deren Kugeln. Eure Schüsse gehen durch.' },
    a2: { name: 'Schildstoß', cd: 6, desc: 'Stößt Gegner vor dir weg und betäubt sie.' },
    reviveTime: 3, meleeMul: 1.4,
  },
  techniker: {
    id: 'techniker', name: 'Techniker', hp: 100, speed: 6.5, color: 0xff8a1f, size: 1.0,
    desc: 'Flinker Bastler mit Gadgets.',
    a1: { name: 'Geschütz', cd: 20, desc: 'Stellt ein automatisches Geschütz auf (16 s).' },
    a2: { name: 'Heilpaket', cd: 16, desc: 'Wirft eine Heilzone. Belebt auch Partner am Boden.' },
    reviveTime: 1.5, meleeMul: 1,
  },
};

export const WEAPONS = {
  fists:   { id: 'fists', name: 'Fäuste', melee: true, dmg: 22, rate: 2.6, range: 2.2, knock: 7 },
  pistol:  { id: 'pistol', name: 'Pistole', dmg: 20, rate: 4.5, spread: 0.025, pellets: 1, ammo: 48, max: 120, knock: 2 },
  smg:     { id: 'smg', name: 'MP', dmg: 11, rate: 11, spread: 0.07, pellets: 1, ammo: 150, max: 300, knock: 1.2 },
  shotgun: { id: 'shotgun', name: 'Schrotflinte', dmg: 11, rate: 1.3, spread: 0.16, pellets: 8, ammo: 20, max: 40, knock: 3 },
  rifle:   { id: 'rifle', name: 'Sturmgewehr', dmg: 19, rate: 7.5, spread: 0.03, pellets: 1, ammo: 120, max: 240, knock: 2 },
  rocket:  { id: 'rocket', name: 'Raketenwerfer', dmg: 110, rate: 0.9, spread: 0, pellets: 1, ammo: 6, max: 12, projectile: true, radius: 3.8, knock: 14 },
};

export const ENEMIES = {
  grunt:  { name: 'Anzugträger', hp: 45, speed: 3.7, r: 0.5, dmg: 10, kind: 'melee', range: 1.7, windup: 0.35, cd: 1.1 },
  guard:  { name: 'Security', hp: 55, speed: 3.3, r: 0.5, dmg: 9, kind: 'ranged', range: 17, cd: 1.4, projSpeed: 13 },
  bomber: { name: 'Praktikant', hp: 28, speed: 6.4, r: 0.45, dmg: 38, kind: 'bomber', radius: 3.3 },
  brute:  { name: 'Brocken', hp: 280, speed: 2.7, r: 0.9, dmg: 28, kind: 'brute', range: 2.8, windup: 0.75, cd: 1.9 },
  boss:   { name: 'Der CEO', hp: 3000, speed: 3.2, r: 1.4, dmg: 12, kind: 'boss' },
};
export const ENEMY_TYPES = Object.keys(ENEMIES);

export function themeFor(floor) {
  if (floor === 0) return 'lobby';
  if (floor === TOP_FLOOR) return 'penthouse';
  if (floor >= 7) return 'office';
  if (floor >= 4) return 'lab';
  return 'server';
}

export const THEMES = {
  penthouse: { name: 'Penthouse', floor: 0xd8c09a, wall: 0xf3ece0, trim: 0xc9a24a, deco: ['sofa', 'plant', 'desk'] },
  office:    { name: 'Büro', floor: 0x5d82ab, wall: 0xe9e4d6, trim: 0x8a97ab, deco: ['desk', 'desk', 'plant', 'crate'] },
  lab:       { name: 'Labor', floor: 0xd8e6e8, wall: 0xa9dcc9, trim: 0x3f9a80, deco: ['tank', 'crate', 'desk'] },
  server:    { name: 'Serverraum', floor: 0x3d4252, wall: 0x6f7d9c, trim: 0x2bd9ec, deco: ['rack', 'rack', 'crate'] },
  lobby:     { name: 'Lobby', floor: 0xeee6d2, wall: 0xc8ad7c, trim: 0xd4a017, deco: ['plant', 'sofa'] },
};

export const BUTTONS = {
  pad: { interact: 'X', swap: 'Y', a1: 'RB', a2: 'LB', dodge: 'A', melee: 'B', fire: 'RT', aim: 'LT' },
  key: { interact: 'F', swap: 'R', a1: 'E', a2: 'Q', dodge: 'Leertaste', melee: 'V', fire: 'LMB', aim: 'RMB' },
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const r2 = (v) => Math.round(v * 100) / 100;
export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
