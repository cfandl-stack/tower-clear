export const CELL = 2;
export const GRID = 26;
export const WALL_H = 6.2; // Raumhöhe bis zur Decke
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
  wallT: 1.5, wallSpeed: 10.5, wallJumpOut: 8.5, wallJumpUp: 11, wallClimb: 6,
  flyKickSpeed: 19, flyKickT: 0.28,
  btScale: 0.28, btMin: 25, btDrain: 17,
};

// Nahkampf-Kombo (am Boden): Taste wiederholt drücken. dur in s, hit = Trefferzeitpunkt (Anteil),
// dmg = Faktor auf Grundschaden, arc = min. Kosinus zur Schlagrichtung (kleiner = breiter), lunge = Vorstoß in m/s
export const COMBO = [
  { id: 'jab',    dur: 0.2,  hit: 0.4,  dmg: 0.55, knock: 2.5, lunge: 9,  arc: 0.45, range: 2.1, stun: 0.25 },
  { id: 'cross',  dur: 0.22, hit: 0.4,  dmg: 0.7,  knock: 3,   lunge: 9,  arc: 0.45, range: 2.1, stun: 0.3 },
  { id: 'elbow',  dur: 0.28, hit: 0.45, dmg: 0.85, knock: 4.5, lunge: 10, arc: 0.25, range: 2.2, stun: 0.35 },
  { id: 'spin',   dur: 0.42, hit: 0.55, dmg: 1.15, knock: 9,   lunge: 7,  arc: -0.3, range: 2.7, stun: 0.5 },
  { id: 'finish', dur: 0.5,  hit: 0.42, dmg: 2.0,  knock: 22,  lunge: 14, arc: 0.15, range: 3.2, stun: 1.2, fin: true },
];
export const COMBO_WINDOW = 0.4; // Zeit nach einem Schlag, um die Kombo fortzusetzen

export const CLASSES = {
  bollwerk: {
    id: 'bollwerk', name: 'Bollwerk', hp: 150, speed: 7.6, color: 0x4fc3ff, size: 1.08,
    desc: 'Breites Kreuz, bodenlanger Mantel. Hält viel aus.',
    a1: { name: 'Firewall', cd: 14, desc: 'Energiewand: blockiert Gegner und deren Kugeln. Eure Schüsse gehen durch.' },
    a2: { name: 'Kraftstoß', cd: 6, desc: 'Stößt Gegner vor dir weg und betäubt sie.' },
    reviveTime: 3, meleeMul: 1.4,
  },
  techniker: {
    id: 'techniker', name: 'Techniker', hp: 100, speed: 8.6, color: 0x8be05a, size: 1.0,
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

// Realistische Räume; light = Farbe der Deckenleuchten
export const THEMES = {
  penthouse: { name: 'Penthouse', floorType: 'wood', floor: 0x7a5537, wall: 0xd9d3c7, ceil: 0xeeebe4, base: 0x3a2a1e, light: 0xfff1da, deco: ['sofa', 'plant', 'desk'] },
  office:    { name: 'Großraumbüro', floorType: 'carpet', floor: 0x545a61, wall: 0xcdd0cd, ceil: 0xe9eae7, base: 0x2b2e31, light: 0xf4f8ff, deco: ['desk', 'desk', 'plant', 'crate'] },
  lab:       { name: 'Labor', floorType: 'tile', floor: 0xd9dddc, wall: 0xe4e8e7, ceil: 0xf1f3f2, base: 0x6d7578, light: 0xf2fbff, deco: ['tank', 'crate', 'desk'] },
  server:    { name: 'Serverfarm', floorType: 'raised', floor: 0x6a6f74, wall: 0x9aa0a5, ceil: 0xc9cdd0, base: 0x2f3337, light: 0xe8f2ff, deco: ['rack', 'rack', 'crate'] },
  lobby:     { name: 'Lobby', floorType: 'marble', floor: 0xd4cbba, wall: 0xb9ad99, ceil: 0xe6e1d8, base: 0x4a4036, light: 0xfff0d6, deco: ['plant', 'sofa'] },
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
