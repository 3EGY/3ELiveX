import * as THREE from 'three';
import { createWorld } from './physics.js';
import { buildArena, Props } from './world.js';
import { Ragdoll } from './ragdoll.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Arsenal, WEAPONS } from './weapons.js';
import { Effects } from './effects.js';
import { initAudio } from './audio.js';
import { setLang, t, getLang } from './i18n.js';

// ---------- الإعدادات ----------
const KEY = '3elivex-settings';
const settings = Object.assign(
  { lang: 'ar', blood: 'low', quality: 'high', count: 5, sens: 1 },
  JSON.parse(localStorage.getItem(KEY) || '{}'),
);
const save = () => localStorage.setItem(KEY, JSON.stringify(settings));

// ---------- الرسم ----------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1220);
scene.fog = new THREE.Fog(0x0d1220, 25, 60);

const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 200);
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xbcd2ff, 0x2a2018, 1.1));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.position.set(10, 22, 8);
sun.castShadow = true;
sun.shadow.camera.left = sun.shadow.camera.bottom = -22;
sun.shadow.camera.right = sun.shadow.camera.top = 22;
sun.shadow.camera.far = 60;
sun.shadow.bias = -0.0004;
scene.add(sun);
const fill = new THREE.PointLight(0xff7a1a, 18, 30, 1.6);
fill.position.set(0, 4.5, -14);
scene.add(fill);

function applyQuality() {
  const high = settings.quality === 'high';
  renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 2 : 1));
  sun.shadow.mapSize.setScalar(high ? 2048 : 1024);
  if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- العالم ----------
const world = createWorld();
buildArena(world, scene);
const props = new Props(world, scene);
const effects = new Effects(scene);
const input = new Input(canvas);
const player = new Player(world, camera);
let rags = [];

const hitmark = document.getElementById('hitmark');
let hitTimer = 0;
const arsenal = new Arsenal({
  world, scene, camera, effects,
  onHit(res) {
    hitmark.classList.add('show');
    hitmark.classList.toggle('kill', res.killed);
    hitTimer = 0.12;
  },
});

world.addEventListener('preStep', () => {
  for (const r of rags) r.applyBalance();
});

function spawnRagdolls() {
  for (const r of rags) r.dispose();
  rags = [];
  const n = settings.count;
  for (let i = 0; i < n; i++) {
    // نص دايرة قدام اللاعب
    const a = n === 1 ? 0 : (i / (n - 1) - 0.5) * Math.PI * 0.9;
    const rad = 6 + (i % 2) * 2;
    const x = Math.sin(a) * rad;
    const z = 4 - Math.cos(a) * rad;
    const yaw = Math.atan2(0 - x, 11 - z); // باصص ناحية اللاعب
    rags.push(new Ragdoll(world, scene, x, z, yaw, i));
  }
  document.getElementById('totalCount').textContent = n;
}

function resetArena() {
  arsenal.release(false);
  effects.clear();
  props.spawn();
  spawnRagdolls();
  player.reset();
}

// ---------- الواجهة ----------
const menu = document.getElementById('menu');
const hud = document.getElementById('hud');
const touchUI = document.getElementById('touch');
const bPlay = document.getElementById('bPlay');
let playing = false;
let started = false;

function renderWeaponBar() {
  const box = document.getElementById('weapons');
  box.innerHTML = '';
  WEAPONS.forEach((w, i) => {
    const d = document.createElement('div');
    d.innerHTML = `<i>${i + 1}</i>${t('weapons')[w.id]}`;
    if (i === arsenal.current) d.className = 'on';
    box.appendChild(d);
  });
}
arsenal.onSelect = renderWeaponBar;

function renderKeys() {
  const ul = document.getElementById('keys');
  ul.innerHTML = '';
  for (const [k, v] of t(input.touchMode ? 'keysTouch' : 'keys')) {
    const li = document.createElement('li');
    li.innerHTML = `<b></b> — <span></span>`;
    li.querySelector('b').textContent = k;
    li.querySelector('span').textContent = v;
    ul.appendChild(li);
  }
}

function refreshTexts() {
  setLang(settings.lang);
  bPlay.textContent = t(started ? 'resume' : 'play');
  document.getElementById('hint').hidden = input.touchMode;
  document.getElementById('padHint').hidden = !padName;
  document.getElementById('padMsg').hidden = !padName;
  renderWeaponBar();
  renderKeys();
}

function bindSeg(id, key, after) {
  const seg = document.getElementById(id);
  const mark = () => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === settings[key]));
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    settings[key] = b.dataset.v;
    save();
    mark();
    after?.();
  });
  mark();
}
bindSeg('sLang', 'lang', refreshTexts);
bindSeg('sBlood', 'blood', () => { effects.bloodLevel = settings.blood; });
bindSeg('sQuality', 'quality', applyQuality);

const sCount = document.getElementById('sCount');
const sSens = document.getElementById('sSens');
sCount.value = settings.count;
sSens.value = settings.sens;
document.getElementById('countVal').textContent = settings.count;
document.getElementById('sensVal').textContent = Number(settings.sens).toFixed(1);
let countChanged = false;
sCount.addEventListener('input', () => {
  settings.count = +sCount.value;
  document.getElementById('countVal').textContent = settings.count;
  countChanged = true;
  save();
});
sSens.addEventListener('input', () => {
  settings.sens = +sSens.value;
  player.sens = settings.sens;
  document.getElementById('sensVal').textContent = settings.sens.toFixed(1);
  save();
});

function openMenu() {
  playing = false;
  input.enabled = false;
  menu.hidden = false;
  hud.hidden = true;
  touchUI.hidden = true;
  if (document.pointerLockElement) document.exitPointerLock();
  refreshTexts();
}
function startPlay() {
  initAudio();
  if (countChanged || !started) { if (started) resetArena(); countChanged = false; }
  started = true;
  playing = true;
  input.enabled = true;
  menu.hidden = true;
  hud.hidden = false;
  touchUI.hidden = !input.touchMode;
  if (!input.touchMode) input.requestLock();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}
bPlay.addEventListener('click', startPlay);
document.getElementById('bReset').addEventListener('click', () => { resetArena(); startPlay(); });
input.onUnlock = () => { if (playing) openMenu(); };
input.onMenu = openMenu;
input.onPadStart = () => (playing ? openMenu() : startPlay());
input.onTouchMode = (on) => { touchUI.hidden = !(on && playing); refreshTexts(); };
let padName = '';
input.onPad = (id) => { padName = id; refreshTexts(); };
// Esc يفتح القائمة حتى لو الماوس مش مقفول
addEventListener('keydown', (e) => { if (e.code === 'Escape' && playing && !input.locked) openMenu(); });

// ---------- الحلقة ----------
let timeScale = 1;
const slowTag = document.getElementById('slowTag');
const standEl = document.getElementById('standCount');
let last = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  input.pollGamepad(dt);
  if (playing) {
    if (input.wasPressed('KeyQ')) {
      timeScale = timeScale === 1 ? 0.25 : 1;
      slowTag.hidden = timeScale === 1;
    }
    if (input.wasPressed('KeyR')) resetArena();
    player.update(dt, input);
    arsenal.update(dt, input);
    if (arsenal.recoil) { player.pitch += arsenal.recoil; arsenal.recoil = 0; }
  }

  const sdt = dt * (playing ? timeScale : 0.15);
  world.step(1 / 90, sdt, 10);
  for (const r of rags) r.update(sdt);
  props.sync();
  effects.update(sdt);
  player.syncCamera();

  if (hitTimer > 0 && (hitTimer -= dt) <= 0) hitmark.classList.remove('show');
  standEl.textContent = rags.filter((r) => r.standing).length;

  renderer.render(scene, camera);
  input.endFrame();
  requestAnimationFrame(frame);
}

// ---------- البداية ----------
effects.bloodLevel = settings.blood;
player.sens = settings.sens;
applyQuality();
resize();
resetArena();
refreshTexts();
openMenu();
requestAnimationFrame(frame);

// للتجربة من الكونسول
window.__game = { world, get rags() { return rags; }, player, arsenal, settings, getLang, input };
