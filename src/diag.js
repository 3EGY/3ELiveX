// شاشة تشخيص: بتعرض الأخطاء وحالة المدخلات علشان نعرف المشكلة من جهاز اللاعب.
// F2 تظهرها وتخفيها.
const box = document.createElement('pre');
box.id = 'diag';
box.dir = 'ltr';
box.style.cssText = 'position:fixed;left:8px;top:84px;z-index:50;margin:0;max-width:min(560px,94vw);max-height:60vh;overflow:auto;' +
  'background:#000c;color:#9fe;font:12px/1.45 Consolas,monospace;padding:8px 10px;border-radius:8px;border:1px solid #2a3552;pointer-events:none;white-space:pre-wrap';
document.body.appendChild(box);

const errors = [];
let lastKey = '-', lastMouse = '-', lastPointer = '-', frames = 0, fps = 0, frameCount = 0;
// مخفية في العادي؛ بتظهر لوحدها لو حصل خطأ، أو بـ F2
let visible = localStorage.getItem('3elivex-diag') === 'on';

export function report(err, where = '') {
  const msg = (err && (err.stack || err.message)) || String(err);
  const line = `${where ? '[' + where + '] ' : ''}${msg}`.split('\n').slice(0, 3).join('\n');
  if (errors[errors.length - 1] !== line) errors.push(line);
  if (errors.length > 6) errors.shift();
  visible = true;
}

addEventListener('error', (e) => report(e.error || e.message, 'error'));
addEventListener('unhandledrejection', (e) => report(e.reason, 'promise'));
// بنسمع في مرحلة الـ capture علشان نشوف الزراير حتى لو حاجة تانية وقفتها
document.addEventListener('keydown', (e) => {
  lastKey = `${e.code || '?'} (${e.key})`;
  if (e.code === 'F2') {
    visible = !visible;
    localStorage.setItem('3elivex-diag', visible ? 'on' : 'off');
    e.preventDefault();
  }
}, true);
document.addEventListener('mousedown', (e) => { lastMouse = `down b${e.button} on <${e.target.tagName.toLowerCase()}${e.target.id ? '#' + e.target.id : ''}>`; }, true);
document.addEventListener('mousemove', (e) => { lastPointer = `move ${e.movementX},${e.movementY}`; }, true);
document.addEventListener('pointerlockchange', () => { lastMouse = 'pointerlock ' + (document.pointerLockElement ? 'ON' : 'off'); }, true);
document.addEventListener('pointerlockerror', () => { lastMouse = 'pointerlock ERROR'; }, true);

setInterval(() => { fps = frames * 2; frames = 0; }, 500);

export function tick(state) {
  frames++;
  frameCount++;
  if (!visible) { box.hidden = true; return; }
  if (frameCount % 10) return;
  box.hidden = false;
  const i = state.input;
  const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter(Boolean);
  const padLines = pads.map((pad, n) => `gamepad#${n} ${pad.id.slice(0, 44)} map=${pad.mapping || 'none'} conn=${pad.connected}\n   axes ${[...pad.axes].map((a) => a.toFixed(2)).join(',')}  pressed [${pad.buttons.map((x, k) => (x.pressed || x.value > 0.4 ? k : '')).filter((x) => x !== '').join(',')}]`);
  const lines = [
    `3ELiveX diag (F2)  fps ${fps}  frames ${frameCount}`,
    `playing ${state.playing}  enabled ${i.enabled}  DEVICE ${i.device}  hasMouse ${i.hasMouse}  hasTouch ${i.hasTouch}`,
    `lookMode ${i.lookMode}  canLock ${i.canLock}  pointerLock ${i.locked}  lockError ${i.lockError || '-'}  focus ${document.hasFocus()}  top ${window.top === window}`,
    `keys held [${[...i.keys].join(' ')}]  last key ${lastKey}`,
    `mouse ${lastMouse}  ${lastPointer}  fire ${i.firing} grab ${i.grabbing}`,
    `move ${i.moveX.toFixed(2)},${i.moveY.toFixed(2)}`,
    ...(padLines.length ? padLines : ['gamepad none']),
    `player ${state.player.body.position.x.toFixed(2)},${state.player.body.position.z.toFixed(2)} yaw ${state.player.yaw.toFixed(2)}`,
    `ua ${navigator.userAgent.replace(/Mozilla\/5.0 /, '').slice(0, 90)}`,
  ];
  if (errors.length) lines.push('ERRORS:', ...errors);
  box.textContent = lines.join('\n');
  box.style.color = errors.length ? '#ffb4a8' : '#9fe';
}
