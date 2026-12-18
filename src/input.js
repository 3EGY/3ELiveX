// تجميع المدخلات من الكيبورد والماوس واللمس في مكان واحد
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // أزرار اتضغطت في الفريم ده بس
    this.look = { x: 0, y: 0 };
    this.move = { x: 0, y: 0 }; // من عصا اللمس
    this.fire = false;
    this.grab = false;
    this.wheel = 0;
    this.locked = false;
    this.touchMode = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.enabled = false;

    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fire = false; this.grab = false; });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touchMode) return;
      if (!this.locked) { canvas.requestPointerLock(); return; }
      if (e.button === 0) { this.fire = true; this.pressed.add('Fire'); }
      if (e.button === 2) { this.grab = true; this.pressed.add('Grab'); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2) { this.grab = false; this.pressed.add('GrabUp'); }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.look.x += e.movementX;
      this.look.y += e.movementY;
    });
    addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) { this.fire = false; this.grab = false; this.keys.clear(); this.onUnlock?.(); }
    });

    this.setupTouch();
  }

  setupTouch() {
    const stick = document.getElementById('stick');
    const knob = document.getElementById('knob');
    let stickId = null, lookId = null, lx = 0, ly = 0;
    const R = 60;

    const stickMove = (t) => {
      const r = stick.getBoundingClientRect();
      let dx = t.clientX - (r.left + r.width / 2);
      let dy = t.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      this.move.x = dx / R;
      this.move.y = dy / R;
    };
    stick.addEventListener('touchstart', (e) => { e.preventDefault(); stickId = e.changedTouches[0].identifier; stickMove(e.changedTouches[0]); }, { passive: false });

    this.canvas.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: true });

    addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) stickMove(t);
        else if (t.identifier === lookId) {
          this.look.x += (t.clientX - lx) * 1.6;
          this.look.y += (t.clientY - ly) * 1.6;
          lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });

    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === stickId) { stickId = null; this.move.x = this.move.y = 0; knob.style.transform = ''; }
        if (t.identifier === lookId) lookId = null;
      }
    };
    addEventListener('touchend', end);
    addEventListener('touchcancel', end);

    const hold = (id, on, off) => {
      const el = document.getElementById(id);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); on(el); }, { passive: false });
      el.addEventListener('touchend', (e) => { e.preventDefault(); off?.(el); }, { passive: false });
    };
    hold('tFire', () => { this.fire = true; this.pressed.add('Fire'); }, () => { this.fire = false; });
    hold('tGrab', (el) => {
      // زر المسك على الموبايل بيشتغل on/off
      if (this.grab) { this.grab = false; this.pressed.add('GrabUp'); el.classList.remove('on'); }
      else { this.grab = true; this.pressed.add('Grab'); el.classList.add('on'); }
    });
    hold('tJump', () => this.pressed.add('Space'));
    hold('tSwap', () => this.pressed.add('Swap'));
    hold('tSlow', () => this.pressed.add('KeyQ'));
    hold('tMenu', () => this.onMenu?.());
  }

  releaseGrabButton() {
    document.getElementById('tGrab').classList.remove('on');
  }

  wasPressed(code) {
    return this.pressed.has(code);
  }

  endFrame() {
    this.pressed.clear();
    this.look.x = this.look.y = 0;
    this.wheel = 0;
  }
}
