// تعديل أماكن أزرار اللمس: تسحب أي زرار لمكان مريح ليك، والأماكن بتتحفظ.
const KEY = '3elivex-touch-layout';
const IDS = ['stick', 'tFire', 'tGrab', 'tJump', 'tSwap', 'tSlow', 'tSpawn', 'tKind', 'tFreeze', 'tMenu'];

export function applyLayout() {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const id of IDS) {
    const el = document.getElementById(id);
    const p = saved[id];
    if (!el || !p) continue;
    el.style.left = p.x * 100 + '%';
    el.style.top = p.y * 100 + '%';
    el.style.right = 'auto';
    el.style.bottom = 'auto';
  }
}

export function resetLayout() {
  localStorage.removeItem(KEY);
  for (const id of IDS) {
    const el = document.getElementById(id);
    if (el) el.style.left = el.style.top = el.style.right = el.style.bottom = '';
  }
}

// وضع التعديل: الأزرار بتتحرك بالسحب بدل ما تشتغل
export function editLayout(onDone) {
  const touch = document.getElementById('touch');
  const bar = document.getElementById('layoutBar');
  touch.hidden = false;
  touch.classList.add('editing');
  bar.hidden = false;
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  const handlers = [];
  // السحب بيتتبع الحركة على الشباك كله (pointer capture مش مضمون في كل الأجهزة)
  let drag = null;
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopImmediatePropagation();
    const el = drag.el;
    const x = Math.max(0, Math.min(innerWidth - el.offsetWidth, e.clientX - drag.dx));
    const y = Math.max(0, Math.min(innerHeight - el.offsetHeight, e.clientY - drag.dy));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.right = el.style.bottom = 'auto';
    saved[drag.key] = { x: x / innerWidth, y: y / innerHeight };
  };
  const up = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  addEventListener('pointermove', move, true);
  addEventListener('pointerup', up, true);
  addEventListener('pointercancel', up, true);
  for (const id of IDS) {
    const el = document.getElementById(id);
    const down = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      const r = el.getBoundingClientRect();
      drag = { el, key: id, dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId };
    };
    // capture علشان نسبق معالجات اللعب
    el.addEventListener('pointerdown', down, true);
    handlers.push([el, down]);
  }
  const finish = (save) => {
    for (const [el, d] of handlers) el.removeEventListener('pointerdown', d, true);
    removeEventListener('pointermove', move, true);
    removeEventListener('pointerup', up, true);
    removeEventListener('pointercancel', up, true);
    touch.classList.remove('editing');
    bar.hidden = true;
    if (save) localStorage.setItem(KEY, JSON.stringify(saved));
    applyLayout();
    onDone?.();
  };
  document.getElementById('lDone').onclick = () => finish(true);
  document.getElementById('lReset').onclick = () => { resetLayout(); for (const k of Object.keys(saved)) delete saved[k]; };
}
