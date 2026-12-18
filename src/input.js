// تجميع المدخلات من الكيبورد والماوس واللمس ودراع التحكم في مكان واحد.
// كل الطرق شغالة مع بعض طول الوقت؛ أزرار اللمس بتظهر أول ما الشاشة تتلمس فعلاً.
const DEAD = 0.18;
const dz = (v) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // أزرار اتضغطت في الفريم ده بس
    this.look = { x: 0, y: 0 };
    this.move = { x: 0, y: 0 }; // من عصا الشاشة أو الدراع
    this.fire = false;
    this.grab = false;
    this.run = false;
    this.wheel = 0;
    this.locked = false;
    this.lockFailedAt = -1e9; // آخر مرة المتصفح رفض قفل الماوس
    this.noLock = false; // للتشخيص بس
    this.enabled = false;
    // جهاز لمس بس (موبايل/تابلت) من غير ماوس
    // pureTouch: جهاز من غير ماوس خالص. touchMode بيتحكم في ظهور أزرار الشاشة بس
    this.pureTouch = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    this.touchMode = this.pureTouch;
    this.lastTouch = 0;
    this.pad = { prev: [], fire: false, grab: false, stick: { x: 0, y: 0 } };
    this.vr = { x: 0, y: 0, fire: false, run: false }; // بيملاها vr.js
    // متصفح نظارة Quest من غير VR: مفيش كيبورد ولا ماوس، فنعرض أزرار الشاشة
    this.isHeadset = /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent);
    if (this.isHeadset) this.touchMode = true;

    this.setupKeyboard();
    this.setupMouse();
    this.setupTouch();
    addEventListener('gamepadconnected', (e) => this.onPad?.(e.gamepad.id));
  }

  setupKeyboard() {
    addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fire = false; });
  }

  get canLock() {
    return !this.pureTouch && !this.isHeadset && !!this.canvas.requestPointerLock;
  }

  // بنطلب قفل الماوس؛ لو المتصفح رفض بنكمّل بالسحب ونحاول تاني مع الضغطة الجاية
  requestLock() {
    if (!this.canLock || this.locked) return;
    const fail = () => { this.lockFailedAt = performance.now(); this.noLock = true; };
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(fail);
    } catch {
      fail();
    }
  }

  setupMouse() {
    const c = this.canvas;
    c.addEventListener('mousedown', (e) => {
      if (!this.enabled || performance.now() - this.lastTouch < 800) return;
      // أول ضغطة بتقفل الماوس جوه اللعبة (ومش بتضرب)
      if (!this.locked && this.canLock && performance.now() - this.lockFailedAt > 1500) { this.requestLock(); return; }
      if (e.button === 0) { this.fire = true; this.pressed.add('Fire'); }
      if (e.button === 2) { this.grab = true; this.pressed.add('Grab'); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.fire = false;
      if (e.button === 2 && this.grab) { this.grab = false; this.pressed.add('GrabUp'); }
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.enabled || performance.now() - this.lastTouch < 800) return;
      // مقفول: حركة الماوس = نظر. مش مقفول (المتصفح رفض): النظر بالسحب
      if (this.locked || e.buttons) {
        this.look.x += e.movementX;
        this.look.y += e.movementY;
      }
    });
    addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === c;
      if (this.locked) this.noLock = false;
      if (was && !this.locked) { this.fire = false; this.grab = false; this.keys.clear(); this.onUnlock?.(); }
    });
    document.addEventListener('pointerlockerror', () => { this.lockFailedAt = performance.now(); this.noLock = true; });
  }

  setTouchMode(on) {
    if (this.touchMode === on) return;
    this.touchMode = on;
    this.onTouchMode?.(on);
  }

  setupTouch() {
    // عصا الحركة: pointer events علشان تشتغل باللمس وبالماوس
    const stick = document.getElementById('stick');
    const knob = document.getElementById('knob');
    const R = 60;
    let stickPtr = null;
    const stickMove = (e) => {
      const r = stick.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      this.move.x = dx / R;
      this.move.y = dy / R;
    };
    const stickEnd = () => { stickPtr = null; this.move.x = this.move.y = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      stickPtr = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      stickMove(e);
    });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickPtr) stickMove(e); });
    stick.addEventListener('pointerup', stickEnd);
    stick.addEventListener('pointercancel', stickEnd);

    // النظر بسحب الصباع على الشاشة
    let lookId = null, lx = 0, ly = 0;
    addEventListener('touchstart', (e) => {
      this.lastTouch = performance.now();
      this.setTouchMode(true);
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (t.target === this.canvas && lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
    }, { passive: true });
    addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === lookId) {
          this.look.x += (t.clientX - lx) * 1.6;
          this.look.y += (t.clientY - ly) * 1.6;
          lx = t.clientX; ly = t.clientY;
        }
      }
    }, { passive: true });
    const end = (e) => { for (const t of e.changedTouches) if (t.identifier === lookId) lookId = null; };
    addEventListener('touchend', end);
    addEventListener('touchcancel', end);

    const btn = (id, down, up) => {
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); down(el); });
      if (up) {
        el.addEventListener('pointerup', (e) => { e.preventDefault(); up(el); });
        el.addEventListener('pointerleave', () => up(el));
      }
    };
    btn('tFire', () => { this.fire = true; this.pressed.add('Fire'); }, () => { this.fire = false; });
    btn('tGrab', (el) => {
      // زر المسك على الشاشة بيشتغل on/off
      if (this.grab) { this.grab = false; this.pressed.add('GrabUp'); el.classList.remove('on'); }
      else { this.grab = true; this.pressed.add('Grab'); el.classList.add('on'); }
    });
    btn('tJump', () => this.pressed.add('Space'));
    btn('tSwap', () => this.pressed.add('Swap'));
    btn('tSlow', () => this.pressed.add('KeyQ'));
    btn('tSpawn', () => this.pressed.add('Spawn'));
    btn('tMenu', () => this.onMenu?.());
  }

  // دراع التحكم: بتتنادى كل فريم. بنجمع كل الأدرع المتوصلة مع بعض،
  // علشان لو فيه دراع وهمي (زي برامج النظارات) ميغطيش على الحقيقي
  pollGamepad(dt) {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : [];
    const P = this.pad;
    P.count = pads.length;
    if (!pads.length) {
      P.stick.x = P.stick.y = 0;
      P.fire = P.grab = false;
      return;
    }
    const btn = [];
    const axes = [0, 0, 0, 0];
    for (const gp of pads) {
      gp.buttons.forEach((x, i) => { if (x && (x.pressed || x.value > 0.4)) btn[i] = true; });
      for (let i = 0; i < 4; i++) {
        const v = gp.axes[i] || 0;
        if (Math.abs(v) > Math.abs(axes[i])) axes[i] = v;
      }
    }
    const b = (i) => !!btn[i];
    const edge = (i) => b(i) && !P.prev[i];

    // اليسار حركة، اليمين نظر
    P.stick.x = dz(axes[0]);
    P.stick.y = dz(axes[1]);
    const rx = dz(axes[2]), ry = dz(axes[3]);
    this.look.x += rx * Math.abs(rx) * 1300 * dt;
    this.look.y += ry * Math.abs(ry) * 900 * dt;

    if (this.enabled) {
      // RT ضرب، LT مسك، A قفز، B بطيء، X إعادة، Y أو RB/LB تغيير السلاح، Start قائمة، L3 جري، ↑ مانيكان
      const fire = b(7);
      if (fire && !P.fire) this.pressed.add('Fire');
      P.fire = fire;
      const grab = b(6);
      if (grab && !P.grab) this.pressed.add('Grab');
      if (!grab && P.grab) this.pressed.add('GrabUp');
      P.grab = grab;
      if (edge(0)) this.pressed.add('Space');
      if (edge(1)) this.pressed.add('KeyQ');
      if (edge(2)) this.pressed.add('KeyR');
      if (edge(3) || edge(5)) this.pressed.add('Swap');
      if (edge(4)) this.pressed.add('SwapBack');
      if (edge(12)) this.pressed.add('Spawn');
      this.run = b(10);
    } else if (edge(0)) {
      // A في القائمة = ابدأ
      this.onPadStart?.();
    }
    if (edge(9) || edge(8)) this.onPadStart?.();
    P.prev = btn;
  }

  // القيم المجمعة اللي باقي اللعبة بتقراها
  get moveX() { return Math.max(-1, Math.min(1, this.move.x + this.pad.stick.x + this.vr.x)); }
  get moveY() { return Math.max(-1, Math.min(1, this.move.y + this.pad.stick.y + this.vr.y)); }
  get firing() { return this.fire || this.pad.fire || this.vr.fire; }
  get grabbing() { return this.grab || this.pad.grab; }

  releaseGrabButton() {
    this.grab = false;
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
