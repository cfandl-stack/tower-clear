export const CELL = 2;
export const GRID = 26;
export const WALL_H = 3.4;
export const WORLD = CELL * GRID;
export const TOP_FLOOR = 10;
export const NET_RATE = 1 / 20;
export const PLAYER_R = 0.42;

// Bewegung: schnell, mit Sprüngen, Flips, Dash, Slide, Wallrun und Zeitlupe
export const MOVE = {
  gravity: 30, jump: 10.5, doubleJump: 9.8,
  dashSpeed: 26, dashT: 0.15, dashCd: 0.4, iframes: 0.24,
  slideT: 0.9, slideSpeed: 15.5,
  flipT: 0.46,
  wallT: 1.15, wallSpeed: 10, wallJumpOut: 8.5, wallJumpUp: 10.5,
  flyKickSpeed: 19, flyKickT: 0.28,
  btScale: 0.28, btMin: 25, btDrain: 17,
};

export const CLASSES = {
  bollwerk: {
    id: 'bollwerk', name: 'Bollwerk', hp: 150, speed: 7.6, color: 0x29e0ff, size: 1.08,
    desc: 'Breites Kreuz, bodenlanger Mantel. Hält viel aus.',
    a1: { name: 'Firewall', cd: 14, desc: 'Energiewand: blockiert Gegner und deren Kugeln. Eure Schüsse gehen durch.' },
    a2: { name: 'Kraftstoß', cd: 6, desc: 'Stößt Gegner vor dir weg und betäubt sie.' },
    reviveTime: 3, meleeMul: 1.4,
  },
  techniker: {
    id: 'techniker', name: 'Techniker', hp: 100, speed: 8.6, color: 0x7dff5a, size: 1.0,
    desc: 'Flinker Hacker mit Gadgets.',
    a1: { name: 'Sentry', cd: 20, desc: 'Stellt ein automatisches Geschütz auf (16 s).' },
    a2: { name: 'Patch', cd: 16, desc: 'Wirft eine Heilzone. Belebt auch Partner am Boden.' },
    reviveTime: 1.5, meleeMul: 1,
  },
};

export const WEAPONS = {
  fists:   { id: 'fists', name: 'Nahkampf', melee: true, dmg: 24, rate: 2.6, range: 2.4, knock: 8 },
  pistol:  { id: 'pistol', name: 'Pistolen', dmg: 20, rate: 5, spread: 0.025, pellets: 1, ammo: 60, max: 140, knock: 2 },
  smg:     { id: 'smg', name: 'MP', dmg: 11, rate: 11, spread: 0.07, pellets: 1, ammo: 150, max: 300, knock: 1.2 },
  shotgun: { id: 'shotgun', name: 'Schrotflinte', dmg: 11, rate: 1.3, spread: 0.16, pellets: 8, ammo: 20, max: 40, knock: 3 },
  rifle:   { id: 'rifle', name: 'Sturmgewehr', dmg: 19, rate: 7.5, spread: 0.03, pellets: 1, ammo: 120, max: 240, knock: 2 },
  rocket:  { id: 'rocket', name: 'Raketenwerfer', dmg: 110, rate: 0.9, spread: 0, pellets: 1, ammo: 6, max: 12, projectile: true, radius: 3.8, knock: 14 },
};

export const ENEMIES = {
  grunt:  { name: 'Agent', hp: 45, speed: 4.5, r: 0.45, dmg: 10, kind: 'melee', range: 1.7, windup: 0.35, cd: 1.1 },
  guard:  { name: 'SWAT', hp: 55, speed: 3.8, r: 0.45, dmg: 9, kind: 'ranged', range: 18, cd: 1.4, projSpeed: 17 },
  bomber: { name: 'Virus', hp: 28, speed: 7.4, r: 0.42, dmg: 38, kind: 'bomber', radius: 3.3 },
  brute:  { name: 'Hüne', hp: 280, speed: 3.1, r: 0.85, dmg: 28, kind: 'brute', range: 2.8, windup: 0.75, cd: 1.9 },
  boss:   { name: 'Der Administrator', hp: 3000, speed: 3.4, r: 1.3, dmg: 12, kind: 'boss' },
};
export const ENEMY_TYPES = Object.keys(ENEMIES);

export function themeFor(floor) {
  if (floor === 0) return 'lobby';
  if (floor === TOP_FLOOR) return 'penthouse';
  if (floor >= 7) return 'office';
  if (floor >= 4) return 'lab';
  return 'server';
}

// Alle Themen dunkel mit leuchtenden Akzenten
export const THEMES = {
  penthouse: { name: 'Das Erwachen', floor: 0x0c120f, wall: 0x18211c, trim: 0x00ff66, grid: '#0b4d24', deco: ['sofa', 'plant', 'desk'] },
  office:    { name: 'Großraumbüro', floor: 0x111613, wall: 0x232b26, trim: 0x39ff88, grid: '#124a26', deco: ['desk', 'desk', 'plant', 'crate'] },
  lab:       { name: 'Labor', floor: 0x0b1316, wall: 0x16292b, trim: 0x2bd9ec, grid: '#0d4048', deco: ['tank', 'crate', 'desk'] },
  server:    { name: 'Serverfarm', floor: 0x050807, wall: 0x0f1712, trim: 0x00ff66, grid: '#0a3a1a', deco: ['rack', 'rack', 'crate'] },
  lobby:     { name: 'Lobby', floor: 0x141414, wall: 0x222322, trim: 0x00ff66, grid: '#1c3a26', deco: ['plant', 'sofa'] },
};

export const BUTTONS = {
  pad: { interact: 'X', swap: 'Y', a1: 'RB', a2: 'LB', jump: 'A', dash: 'B', melee: 'R3', focus: 'L3', fire: 'RT', aim: 'LT' },
  key: { interact: 'F', swap: 'R', a1: 'E', a2: 'Q', jump: 'Leertaste', dash: 'Shift', melee: 'V', focus: 'C', fire: 'LMB', aim: 'RMB' },
};

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const r2 = (v) => Math.round(v * 100) / 100;
export function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
