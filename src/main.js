import * as THREE from 'three';
import { Input } from './input.js';
import { Net } from './net.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { CLASSES, WORLD } from './config.js';
import { sfx, unlockAudio } from './audio.js';
import { makeCity, makeTower } from './city.js';
import { makePlayerModel, animateHumanoid, setGun } from './models.js';
import { GameRenderer, setupScene } from './render.js';

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
const view = new GameRenderer(renderer);

const input = new Input(canvas);
const hud = new Hud();

let game = null, net = null, mode = null; // mode: 'solo' | 'host' | 'client'
let myClass = 'bollwerk', partnerClass = null, paused = false;

// ---------- Menü-Hintergrund ----------
const menuScene = new THREE.Scene();
setupScene(menuScene, view.envMap);
const mcity = makeCity(); mcity.position.y = -60; menuScene.add(mcity);
const mtower = makeTower(); mtower.scale.y = 60; mtower.position.y = -30; menuScene.add(mtower);
const heroes = [makePlayerModel('bollwerk'), makePlayerModel('techniker')];
heroes[0].root.position.set(WORLD / 2 - 0.9, 0, WORLD / 2);
heroes[1].root.position.set(WORLD / 2 + 0.9, 0, WORLD / 2);
setGun(heroes[0], 'rifle'); setGun(heroes[1], 'pistol');
for (const h of heroes) menuScene.add(h.root);
const menuCam = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 900);
let menuT = 0;
function updateMenuScene(dt) {
  menuT += dt;
  const a = Math.sin(menuT * 0.15) * 0.6;
  menuCam.position.set(WORLD / 2 + Math.sin(a) * 6.5, 1.6, WORLD / 2 + Math.cos(a) * 6.5);
  menuCam.lookAt(WORLD / 2, 1.5, WORLD / 2);
  heroes.forEach((h, i) => {
    h.root.rotation.y = a + (i ? -0.35 : 0.35);
    animateHumanoid(h, dt, { moving: false, armed: true });
  });
}

// ---------- Bildschirme ----------
function showScreen(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  const first = navigables()[0];
  if (first && name !== 'join') first.focus();
  if (name === 'join') setTimeout(() => $('join-code').focus(), 30);
}
function hideScreens() { document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active')); }
function activeScreen() { return document.querySelector('.screen.active'); }
function navigables() {
  const s = activeScreen();
  if (!s) return [];
  return [...s.querySelectorAll('.nav, input')].filter((el) => !el.disabled && el.offsetParent !== null);
}

let gtoastT = 0;
function globalToast(msg, dur = 2.5) {
  const el = $('global-toast');
  el.textContent = msg; el.classList.add('show'); gtoastT = dur;
}

function menuNav() {
  const s = activeScreen();
  if (!s) return;
  const list = navigables();
  if (!list.length) return;
  let i = list.indexOf(document.activeElement);
  const inInput = document.activeElement && document.activeElement.tagName === 'INPUT';
  const move = (d) => { i = i < 0 ? 0 : (i + d + list.length) % list.length; list[i].focus(); sfx.menu(); };
  if (input.pressed('down') || (input.pressed('right') && !inInput)) move(1);
  if (input.pressed('up') || (input.pressed('left') && !inInput)) move(-1);
  if (input.usingGamepad && input.pressed('confirm') && i >= 0 && !inInput) list[i].click();
  if (input.usingGamepad && input.pressed('back')) { const b = s.querySelector('[data-back]'); if (b) b.click(); }
}

// ---------- Hauptmenü ----------
$('btn-solo').onclick = () => { unlockAudio(); mode = 'solo'; openLobby(); };
$('btn-host').onclick = () => { unlockAudio(); mode = 'host'; openLobby(); startHosting(); };
$('btn-join').onclick = () => { unlockAudio(); mode = 'client'; $('join-status').textContent = ''; showScreen('join'); };
$('btn-controls').onclick = () => showScreen('controls');
$('btn-controls-back').onclick = () => showScreen('main');

// ---------- Beitreten ----------
$('join-code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join-go').click(); });
$('btn-join-go').onclick = () => {
  const code = $('join-code').value.trim();
  if (code.length !== 5) { $('join-status').textContent = 'Der Code hat 5 Zeichen.'; return; }
  connectTo(code);
};
$('btn-join-back').onclick = () => { resetNet(); showScreen('main'); };

function connectTo(code) {
  resetNet();
  $('join-status').textContent = 'Verbinde...';
  net = new Net();
  wireNet();
  net.join(code);
}

function startHosting() {
  resetNet();
  net = new Net();
  wireNet();
  $('lobby-status').textContent = 'Erstelle Spiel...';
  net.on('ready', (code) => {
    $('code').textContent = code;
    $('lobby-code').classList.remove('hidden');
    $('lobby-status').textContent = 'Schick deinem Freund den Code oder Link. Warte auf Mitspieler...';
  });
  net.host();
}

function wireNet() {
  net.on('connected', () => {
    sfx.pickup();
    if (mode === 'client') { openLobby(); $('lobby-status').textContent = 'Verbunden! Wähle deine Klasse. Der Host startet das Spiel.'; }
    else $('lobby-status').textContent = 'Mitspieler verbunden! Wählt eure Klassen.';
    net.send('lobby', { cls: myClass });
    refreshLobby();
  });
  net.on('msg', (m) => {
    if (game) { game.onMsg(m); return; }
    if (m.t === 'lobby') { partnerClass = m.d.cls; refreshLobby(); }
    else if (m.t === 'start' && mode === 'client') startGame([m.d.hostCls, m.d.clientCls]);
  });
  net.on('disconnected', () => {
    partnerClass = null;
    if (game) { globalToast('Verbindung zum Mitspieler verloren!', 4); quitToMain(); }
    else if (mode === 'host') { $('lobby-status').textContent = 'Mitspieler hat die Verbindung getrennt. Warte...'; refreshLobby(); }
    else if (mode === 'client') { showScreen('main'); globalToast('Verbindung getrennt', 3); }
  });
  net.on('error', (e) => {
    console.warn('Net error', e);
    const msg = e.type === 'peer-unavailable' ? 'Spiel nicht gefunden. Code prüfen!'
      : e.type === 'full' ? 'Das Spiel ist schon voll.'
      : e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' ? 'Keine Verbindung zum Vermittlungs-Server (Internet?).'
      : 'Verbindungsfehler: ' + (e.type || e.message || e);
    if (mode === 'client' && !game) { $('join-status').textContent = msg; if (activeScreen()?.id !== 'screen-join') showScreen('join'); }
    else if (!game) $('lobby-status').textContent = msg;
  });
}

function resetNet() {
  if (net) net.destroy();
  net = null; partnerClass = null;
}

// ---------- Lobby ----------
function buildCards() {
  const wrap = $('cards');
  wrap.innerHTML = '';
  for (const c of Object.values(CLASSES)) {
    const b = document.createElement('button');
    b.className = 'card nav';
    b.dataset.cls = c.id;
    b.innerHTML = `<h3 style="color:#${c.color.toString(16).padStart(6, '0')}">${c.name}</h3>
      <div class="stats">❤ ${c.hp} Leben · ${c.speed >= 8 ? 'sehr schnell' : 'schnell'} · Wiederbeleben ${c.reviveTime}s</div>
      <div>${c.desc}</div>
      <div class="ab"><span class="tag">RB</span><b>${c.a1.name}</b> – ${c.a1.desc}</div>
      <div class="ab"><span class="tag">LB</span><b>${c.a2.name}</b> – ${c.a2.desc}</div>`;
    b.onclick = () => { myClass = c.id; sfx.menu(); if (net) net.send('lobby', { cls: myClass }); refreshLobby(); };
    wrap.appendChild(b);
  }
}
buildCards();

function openLobby() {
  $('lobby-code').classList.toggle('hidden', mode !== 'host' || !net || !net.code || !net.peer?.open);
  if (mode === 'solo') $('lobby-status').textContent = 'Solo-Modus: Wähle deine Klasse.';
  if (mode === 'host' && net && net.connected) $('lobby-status').textContent = 'Mitspieler verbunden! Wählt eure Klassen.';
  $('lobby-title').textContent = mode === 'solo' ? 'Solo – Klasse wählen' : mode === 'host' ? 'Online-Spiel (Host)' : 'Online-Spiel (Gast)';
  showScreen('lobby');
  refreshLobby();
}

function refreshLobby() {
  document.querySelectorAll('.card').forEach((c) => c.classList.toggle('selected', c.dataset.cls === myClass));
  const startBtn = $('btn-start');
  if (mode === 'solo') { startBtn.disabled = false; startBtn.textContent = "Los geht's!"; $('lobby-partner').textContent = ''; }
  else if (mode === 'host') {
    const ok = net && net.connected;
    startBtn.disabled = !ok;
    startBtn.textContent = ok ? "Los geht's!" : 'Warte auf Mitspieler...';
    $('lobby-partner').textContent = ok ? `Mitspieler: ${partnerClass ? CLASSES[partnerClass].name : 'wählt noch...'}` : '';
  } else {
    startBtn.disabled = true;
    startBtn.textContent = 'Host startet...';
    $('lobby-partner').textContent = partnerClass ? `Host spielt: ${CLASSES[partnerClass].name}` : '';
  }
}

$('btn-start').onclick = () => {
  if (mode === 'solo') startGame([myClass]);
  else if (mode === 'host' && net && net.connected) {
    const classes = [myClass, partnerClass || 'techniker'];
    net.send('start', { hostCls: classes[0], clientCls: classes[1] });
    startGame(classes);
  }
};
$('btn-lobby-back').onclick = () => { resetNet(); showScreen('main'); };
$('btn-copy').onclick = async () => {
  const link = `${location.origin}${location.pathname}?join=${net?.code || ''}`;
  try { await navigator.clipboard.writeText(link); globalToast('Link kopiert!', 2); } catch (e) { globalToast(link, 6); }
};

// ---------- Spiel ----------
function lockPointer() {
  try { const p = canvas.requestPointerLock?.(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignorieren */ }
}
window.__tc = { get game() { return game; }, view, renderer };
function startGame(classes) {
  hideScreens();
  hud.show(true);
  paused = false;
  game = new Game({
    net: mode === 'solo' ? null : net, isHost: mode !== 'client', classes, hud, input, env: view.envMap,
    onEnd: (stats) => showEnd(stats),
  });
  input.lockEnabled = true;
  lockPointer();
}

function stopGame() {
  if (game) { game.dispose(); game = null; }
  hud.show(false);
  paused = false;
  input.lockEnabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
}

function quitToMain() {
  stopGame();
  resetNet();
  showScreen('main');
}

function showEnd(stats) {
  input.lockEnabled = false;
  if (document.pointerLockElement) document.exitPointerLock();
  const m = Math.floor(stats.time / 60), s = stats.time % 60;
  $('end-title').textContent = 'RAUS AUS DEM TOWER';
  $('end-stats').innerHTML = `<div><span>Zeit</span><b>${m}:${String(s).padStart(2, '0')} min</b></div>` +
    stats.kills.map((k) => `<div><span>P${k.id + 1} ${k.cls}</span><b>${k.kills} besiegt</b></div>`).join('');
  $('btn-end-lobby').classList.toggle('hidden', mode === 'client');
  showScreen('end');
}
$('btn-end-lobby').onclick = () => { stopGame(); openLobby(); };
$('btn-end-main').onclick = () => quitToMain();

let pauseChangedAt = 0;
function setPaused(v) {
  if (!game || game.ended) return;
  pauseChangedAt = performance.now();
  paused = v;
  game.paused = v;
  if (v) {
    $('pause-note').textContent = mode === 'solo' ? '' : 'Online läuft das Spiel weiter!';
    showScreen('pause');
    input.lockEnabled = false;
    if (document.pointerLockElement) document.exitPointerLock();
  } else {
    hideScreens();
    input.lockEnabled = true;
    lockPointer();
  }
}
$('btn-resume').onclick = () => setPaused(false);
$('btn-quit').onclick = () => quitToMain();
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && game && !paused && !game.ended && !input.usingGamepad) setPaused(true);
});

// ---------- Loop ----------
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  view.setSize();
  menuCam.aspect = innerWidth / innerHeight; menuCam.updateProjectionMatrix();
  if (game) game.resize(innerWidth, innerHeight);
});
addEventListener('gamepadconnected', () => { globalToast('🎮 Controller verbunden!', 2); unlockAudio(); });
addEventListener('pointerdown', unlockAudio, { once: true });

// Automatische Auflösung: hält die Bildrate flüssig, auch auf schwächeren Grafikchips
const MAX_PR = Math.min(devicePixelRatio, 1.5);
let pixelRatio = MAX_PR, fpsT = 0, fpsN = 0;
function setPixelRatio(pr) {
  pixelRatio = pr;
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  view.setSize();
}
function adaptResolution(realDt) {
  if (window.__tcFixPR) return;
  fpsT += realDt; fpsN++;
  if (fpsT < 1.5) return;
  const fps = fpsN / fpsT;
  fpsT = 0; fpsN = 0;
  if (fps < 15 || document.hidden) return; // Fenster im Hintergrund gedrosselt: nichts ändern
  if (fps < 50 && pixelRatio > 0.55) setPixelRatio(Math.max(0.55, pixelRatio * 0.82));
  else if (fps > 58 && pixelRatio < MAX_PR) setPixelRatio(Math.min(MAX_PR, pixelRatio * 1.07));
}

let last = performance.now();
function frame(now) {
  const realDt = (now - last) / 1000;
  const dt = Math.min(0.05, realDt);
  last = now;
  if (realDt < 0.5) adaptResolution(realDt);
  input.poll(dt);
  if (gtoastT > 0) { gtoastT -= dt; if (gtoastT <= 0) $('global-toast').classList.remove('show'); }
  if (game) {
    if (input.pressed('pause') && !game.ended && now - pauseChangedAt > 300) setPaused(!paused);
    if (paused || game.ended) menuNav();
    if (!(paused && mode === 'solo')) game.update(dt);
    view.bt = game.btAmount;
    view.hurt = game.fx.hurt;
    view.render(game.scene, game.camera, dt);
  } else {
    menuNav();
    updateMenuScene(dt);
    view.bt = 0; view.hurt = 0;
    view.render(menuScene, menuCam, dt);
  }
  requestAnimationFrame(frame);
}

// Einladungslink ?join=CODE
const params = new URLSearchParams(location.search);
const joinCode = params.get('join');
document.fonts?.load('600 40px "Barlow Condensed"').finally(() => {
  if (joinCode) { mode = 'client'; showScreen('join'); $('join-code').value = joinCode.toUpperCase(); connectTo(joinCode); }
  else showScreen('main');
});
requestAnimationFrame(frame);
