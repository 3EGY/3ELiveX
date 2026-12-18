import { report, tick } from './diag.js';
import * as THREE from 'three';
import { createWorld } from './physics.js';
import { buildArena, buildCity, Props } from './world.js';
import { Ragdoll } from './ragdoll.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Arsenal, WEAPONS, isArmed } from './weapons.js';
import { Effects } from './effects.js';
import { initAudio, sfx } from './audio.js';
import { setLang, t, getLang } from './i18n.js';
import { VR } from './vr.js';
import { applyLayout, editLayout } from './touchlayout.js';

// ---------- الإعدادات ----------
const KEY = '3elivex-settings';
const settings = Object.assign(
  { lang: 'ar', blood: 'low', quality: 'high', count: 5, sens: 1, look: 'auto', map: 'arena' },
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
// الـ rig: في الـ VR بيمثل مكان رجلين اللاعب، والنظارة بتحرك الكاميرا جواه
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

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
  if (renderer.xr.isPresenting) return;
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---------- العالم ----------
const world = createWorld();
const arena = settings.map === 'city' ? buildCity(world, scene) : buildArena(world, scene);
if (arena.city) { scene.fog.near = 35; scene.fog.far = 90; scene.background.set(0x141a2c); }
const props = new Props(world, scene);
const effects = new Effects(scene);
const input = new Input(canvas);
const player = new Player(world, camera);
player.rig = rig;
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

// صوت الضرب بيخوّف المانيكانات القريبة
arsenal.onShot = (from, radius = 12) => {
  for (const r of rags) {
    const p = r.parts.pelvis.body.position;
    if (Math.hypot(p.x - from.x, p.z - from.z) < radius) r.scare(from);
  }
};

const MAX_RAGS = 13;
function freeIndex() {
  for (let i = 0; i < MAX_RAGS; i++) if (!rags.some((r) => r.index === i)) return i;
  return -1;
}
function updateCount() {
  document.getElementById('totalCount').textContent = rags.length;
}
// F: مانيكان جديد مكان ما بتبص (لو العدد كامل بيشيل أقدم واحد)
function spawnAtAim() {
  const { eye, fwd } = arsenal.aimRay();
  const hit = arsenal.cast(eye, fwd, 25);
  let x, z;
  if (hit && hit.hitNormalWorld.y > 0.7) { x = hit.hitPointWorld.x; z = hit.hitPointWorld.z; }
  else { x = eye.x + fwd.x * 4; z = eye.z + fwd.z * 4; }
  const lim = arena.size - 1;
  x = Math.max(-lim, Math.min(lim, x));
  z = Math.max(-lim, Math.min(lim, z));
  let idx = freeIndex();
  if (idx < 0) { const old = rags.shift(); old.dispose(); idx = old.index; }
  const nr = new Ragdoll(world, scene, x, z, Math.atan2(eye.x - x, eye.z - z), idx);
  if (xrayOn) nr.setXray(true);
  rags.push(nr);
  updateCount();
}

// ---------- السلوك: مين متوجه عليه السلاح، والهجوم، والنداء ----------
const hurtEl = document.getElementById('hurt');
const aimTmp = new THREE.Vector3();
function updateAim(armed) {
  const { eye, fwd } = arsenal.aimRay();
  for (const r of rags) {
    r.aimed = false;
    if (!armed || !r.alive) continue;
    const c = r.parts.chest.body.position;
    aimTmp.set(c.x - eye.x, c.y - eye.y, c.z - eye.z);
    const d = aimTmp.length();
    if (d > 30 || d < 0.3) continue;
    // زاوية صغيرة حوالين الجسم (أوسع شوية لما يكون قريب)
    const tol = Math.atan(0.6 / d) + 0.05;
    if (aimTmp.dot(fwd) / d < Math.cos(tol)) continue;
    // ومفيش حيطة أو حاجة في النص
    const hit = arsenal.cast(eye, aimTmp.normalize(), d + 0.5);
    if (hit && hit.body.rag === r) r.aimed = true;
  }
}
const behaviorCtx = {
  player: { x: 0, z: 0, head: camera.position },
  armed: false,
  effects,
  onAttack(rag, type, dx, dz) {
    if (!playing) return;
    if (!player.hurt(type === 'push' ? 18 : 10)) { sfx.shield(); return; }
    player.knock(dx, dz, type);
    sfx.punch();
    if (type === 'push') setTimeout(() => sfx.fall(), 250);
    hurtEl.classList.remove('on');
    void hurtEl.offsetWidth;
    hurtEl.classList.add('on');
  },
  onCall(rag) {
    sfx.shout();
    const p = rag.parts.pelvis.body.position;
    for (const o of rags) {
      if (o === rag) continue;
      const q = o.parts.pelvis.body.position;
      if (Math.hypot(q.x - p.x, q.z - p.z) < 18) o.hearCall(rag, behaviorCtx);
    }
  },
};

// رؤية الأشعة: العضم بيبان من ورا الحيطان، ولونه على حسب الصحة
let xrayOn = false;
function setXray(on) {
  xrayOn = on;
  for (const r of rags) r.setXray(on);
  document.getElementById('xrayTag').hidden = !on;
}

// الصحة والذخيرة على الشاشة
const hpFill = document.getElementById('hpFill');
const hpText = document.getElementById('hpText');
const ammoEl = document.getElementById('ammo');
const deadEl = document.getElementById('deadMsg');
const shieldEl = document.getElementById('shield');
function updateVitals() {
  hpFill.style.width = player.hp + '%';
  hpFill.style.background = player.hp > 50 ? '#20c7b5' : player.hp > 25 ? '#ffc93c' : '#ff3b3b';
  hpText.textContent = Math.ceil(player.hp);
  deadEl.hidden = !player.dead;
  shieldEl.hidden = !(player.shieldT > 0);
}
function updateAmmo() {
  const w = arsenal.weapon;
  if (!w.mag) { ammoEl.hidden = true; return; }
  ammoEl.hidden = false;
  ammoEl.textContent = arsenal.reloading ? t('reloading') : `${arsenal.ammo[w.id]} / ${w.mag}`;
  ammoEl.classList.toggle('low', arsenal.ammo[w.id] <= Math.ceil(w.mag / 4));
}
arsenal.onAmmo = updateAmmo;
arsenal.onHeal = (who) => { if (who === 'self') player.heal(30); };
arsenal.onBlast = (c, radius) => {
  const p = player.body.position;
  const d = Math.hypot(p.x - c.x, p.y + 0.8 - c.y, p.z - c.z);
  if (d < radius) {
    const f = 1 - d / radius;
    if (player.hurt(80 * f * f)) {
      const l = Math.hypot(p.x - c.x, p.z - c.z) || 1;
      player.knock((p.x - c.x) / l, (p.z - c.z) / l, f > 0.4 ? 'push' : 'punch');
      hurtEl.classList.remove('on'); void hurtEl.offsetWidth; hurtEl.classList.add('on');
    }
  }
};
player.onDeath = () => { arsenal.release(false); arsenal.holder.visible = false; sfx.voice('groan', 0.8); };
player.onRespawn = () => { arsenal.holder.visible = true; arsenal.select(0); };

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
  updateCount();
}

function resetArena() {
  arsenal.release(false);
  arsenal.clearGrenades();
  effects.clear();
  props.spawn(!!arena.city);
  spawnRagdolls();
  player.reset();
  player.hp = 100;
  player.dead = false;
  arsenal.select(0);
  for (const w of WEAPONS) if (w.mag) arsenal.ammo[w.id] = w.mag;
  if (xrayOn) for (const r of rags) r.setXray(true);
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
  const set = input.device === 'xr' || input.isHeadset ? 'keysVR'
    : input.device === 'gamepad' ? 'keysPad'
    : input.touchMode ? 'keysTouch' : 'keys';
  for (const [k, v] of t(set)) {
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
  applyDeviceUI();
  document.getElementById('padMsg').hidden = !padName;
  showLockNote();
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
applyLayout();
document.getElementById('bLayout').addEventListener('click', () => {
  menu.hidden = true;
  editLayout(() => { menu.hidden = false; touchUI.hidden = true; });
});
// تغيير الخريطة بيعيد تحميل الصفحة (أبسط وأضمن من هدم العالم وبناؤه)
bindSeg('sMap', 'map', () => location.reload());
bindSeg('sLook', 'look', () => { input.setLookMode(settings.look); showLockNote(); });
input.setLookMode(settings.look);

// الواجهة بتتغير حسب الجهاز اللي بتلعب بيه دلوقتي
function applyDeviceUI() {
  const d = input.device;
  touchUI.hidden = !(playing && input.touchMode);
  document.getElementById('hint').hidden = !(d === 'mouse' || (d === null && input.hasMouse));
  document.getElementById('padHint').hidden = d !== 'gamepad';
  const tag = document.getElementById('devTag');
  tag.textContent = d ? t('dev_' + d) : '';
  tag.hidden = !d;
}

// رسالة لو المتصفح رفض قفل الماوس
const lockNote = document.getElementById('lockNote');
function showLockNote() {
  const err = input.lockError;
  const show = !!err && settings.look === 'auto';
  lockNote.hidden = !show;
  if (show) lockNote.textContent = t('lockDenied').replace('{err}', err);
  // ونفس الرسالة جوه اللعب لمدة 8 ثواني
  const toast = document.getElementById('lockToast');
  clearTimeout(showLockNote.timer);
  toast.hidden = !(show && playing);
  if (show && playing) {
    toast.textContent = lockNote.textContent;
    showLockNote.timer = setTimeout(() => { toast.hidden = true; }, 8000);
  }
}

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
// fromPad: بدأ من الدراع، والمتصفح مش بيسمح بقفل الماوس من غير ضغطة ماوس
function startPlay(fromPad = false) {
  initAudio();
  if (countChanged || !started) { if (started) resetArena(); countChanged = false; }
  started = true;
  playing = true;
  input.enabled = true;
  menu.hidden = true;
  hud.hidden = false;
  applyDeviceUI();
  if (input.pureTouch) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (fromPad !== true) input.requestLock();
}
bPlay.addEventListener('click', () => startPlay(false));

// ---------- VR ----------
const vr = new VR({
  renderer, rig, camera, input, arsenal,
  onStart() {
    input.setDevice('xr');
    initAudio();
    if (!started) started = true;
    playing = true;
    input.enabled = true;
    menu.hidden = true;
    hud.hidden = true;
    touchUI.hidden = true;
    player.vrYaw = 0;
    player.pitch = 0;
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
  },
  onEnd() {
    player.vrYaw = null;
    resize();
    openMenu();
  },
});
const bVR = document.getElementById('bVR');
const vrNote = document.getElementById('vrNote');
vr.onSupport = (ok) => { bVR.hidden = !ok; };
if (input.isHeadset && !window.isSecureContext) {
  vrNote.hidden = false;
  vrNote.textContent = t('vrNeedsHttps').replace('{url}', 'https://' + location.host + location.pathname);
}
bVR.addEventListener('click', () => {
  vr.enter().catch((e) => { report(e, 'vr'); vrNote.hidden = false; vrNote.textContent = t('vrFailed') + ' ' + (e.message || e); });
});
document.getElementById('bReset').addEventListener('click', () => { resetArena(); startPlay(); });
input.onUnlock = () => { if (playing) openMenu(); };
input.onMenu = openMenu;
input.onPadStart = () => (playing ? openMenu() : startPlay(true));
input.onDevice = () => { applyDeviceUI(); renderKeys(); };
input.onLockError = () => showLockNote();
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
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  try {
    step(dt);
  } catch (e) {
    report(e, 'frame');
  }
  try {
    renderer.render(scene, camera);
  } catch (e) {
    report(e, 'render');
  }
  input.endFrame();
  tick({ input, player, playing });
}

function step(dt) {

  try { input.pollGamepad(dt); } catch (e) { report(e, 'gamepad'); }
  if (vr.active) {
    vr.update();
    player.vrYaw = vr.headYaw();
    const w = t('weapons')[arsenal.weapon.id];
    vr.setPanel(`${w}  ·  ${rags.filter((r) => r.standing).length}/${rags.length}${timeScale < 1 ? '  ⏱' : ''}`);
  }
  if (playing) {
    if (input.wasPressed('KeyQ')) {
      timeScale = timeScale === 1 ? 0.25 : 1;
      slowTag.hidden = timeScale === 1;
    }
    if (input.wasPressed('KeyT')) resetArena();
    if (input.wasPressed('KeyX') || input.wasPressed('XRay')) setXray(!xrayOn);
    if (input.wasPressed('KeyF') || input.wasPressed('Spawn')) spawnAtAim();
    arsenal.timeScale = timeScale;
    player.update(dt, input);
    if (!player.dead) arsenal.update(dt, input);
    updateVitals();
    if (arsenal.recoil) { player.pitch += arsenal.recoil; arsenal.recoil = 0; }
  }

  const armed = !player.dead && (playing && !vr.active ? isArmed(arsenal.weapon) && !arsenal.held : vr.active && isArmed(arsenal.weapon));
  updateAim(armed);
  behaviorCtx.armed = armed;
  behaviorCtx.player.x = player.body.position.x;
  behaviorCtx.player.z = player.body.position.z;
  behaviorCtx.player.head = camera.getWorldPosition(aimTmp.clone());

  const sdt = dt * (playing ? timeScale : 0.15);
  world.step(1 / 90, sdt, vr.active ? 4 : 10);
  for (const r of rags) r.update(sdt, arena.size, behaviorCtx);
  props.sync();
  effects.update(sdt);
  player.syncCamera();

  if (hitTimer > 0 && (hitTimer -= dt) <= 0) hitmark.classList.remove('show');
  standEl.textContent = rags.filter((r) => r.standing).length;
}

// ---------- البداية ----------
effects.bloodLevel = settings.blood;
player.sens = settings.sens;
applyQuality();
resize();
resetArena();
refreshTexts();
openMenu();
// setAnimationLoop ضروري للـ VR؛ ولو حصل خطأ في فريم الحلقة بتكمّل
renderer.setAnimationLoop(frame);

// للتجربة من الكونسول
window.__game = { world, get rags() { return rags; }, player, arsenal, settings, getLang, input, vr };
