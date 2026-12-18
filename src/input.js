// نظام المدخلات: فصل كامل بين الأجهزة الأربعة.
//   mouse   = ماوس وكيبورد      (بيتعرف من pointerType = 'mouse' أو أي زرار كيبورد)
//   touch   = لمس أو قلم          (pointerType = 'touch' أو 'pen')
//   gamepad = دراع تحكم           (حركة عصا أو ضغطة زرار)
//   xr      = نظارة VR            (vr.js بيحطها لما الجلسة تبدأ)
// مفيش تخمين من نوع الجهاز: الجهاز النشط هو آخر جهاز استخدمته فعلاً، والواجهة بتتغير معاه.
// كل جهاز ليه قنواته الخاصة، وفي الآخر بتتجمع في نفس القيم اللي باقي اللعبة بتقراها.

const DEAD = 0.18;
const dz = (v) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

// طرق النظر بالماوس: auto = قفل الماوس (ولو اترفض يتحول لـ free)، free = بيتحرك من غير قفل، drag = بالضغط والسحب
export const LOOK_MODES = ['auto', 'drag'];

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.enabled = false;
    this.device = null; // الجهاز النشط
    this.isHeadset = /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent);
    this.hasMouse = matchMedia('(any-pointer: fine)').matches;
    this.hasTouch = (navigator.maxTouchPoints || 0) > 0;

    // القيم المشتركة اللي اللعبة بتقراها
    this.keys = new Set();
    this.pressed = new Set(); // أحداث الفريم ده بس
    this.look = { x: 0, y: 0 };
    this.wheel = 0;
    this.run = false;

    // قنوات كل جهاز
    this.mouse = { fire: false, grab: false };
    this.touch = { fire: false, grab: false, move: { x: 0, y: 0 } };
    this.pad = { prev: [], fire: false, grab: false, stick: { x: 0, y: 0 }, count: 0 };
    this.vr = { x: 0, y: 0, fire: false, run: false }; // بيملاها vr.js

    // الماوس
    this.lookMode = 'auto';
    this.locked = false;
    this.lockError = ''; // سبب رفض المتصفح لقفل الماوس
    this.edge = { over: false, x: 0.5, y: 0.5 };
    this.lockFailedAt = -1e9;

    this.setupKeyboard();
    this.setupPointer();
    this.setupTouchButtons();
    addEventListener('gamepadconnected', (e) => this.onPad?.(e.gamepad.id));
  }

  // ---------- الجهاز النشط ----------
  setDevice(d) {
    if (d === 'mouse') this.hasMouse = true;
    if (this.device === d) return;
    this.device = d;
    // تنضيف قنوات الأجهزة التانية علشان ميفضلش زرار "متعلّق"
    if (d !== 'touch') { this.touch.fire = false; this.touch.move.x = this.touch.move.y = 0; }
    if (d !== 'mouse') { this.mouse.fire = false; }
    this.onDevice?.(d);
  }

  // للتوافق مع باقي الكود: أزرار اللمس بتظهر بس في وضع اللمس
  get touchMode() {
    return this.device === 'touch' || (this.device === null && !this.hasMouse && this.hasTouch);
  }

  // لمس بس: لو آخر حاجة اتلمست كانت صباع (مش على حسب سؤال المتصفح عن الماوس)
  get pureTouch() {
    return this.device === 'touch' || (this.device === null && !this.hasMouse && this.hasTouch);
  }

  // ---------- الكيبورد ----------
  setupKeyboard() {
    addEventListener('keydown', (e) => {
      if (e.repeat && this.keys.has(e.code)) return;
      if (!this.enabled) return;
      this.setDevice('mouse');
      this.pressed.add(e.code);
      this.keys.add(e.code);
      if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.fire = false; this.touch.fire = false; });
  }

  // ---------- الماوس واللمس (Pointer Events) ----------
  get canLock() {
    // مش بنسأل المتصفح "فيه ماوس؟": أجهزة كتير بترد غلط (شاشة لمس، قلم، شاشة افتراضية).
    // الضغطة نفسها هي اللي بتقول إن ده ماوس
    return !this.isHeadset && typeof this.canvas.requestPointerLock === 'function';
  }

  get wantsLock() {
    return this.lookMode === 'auto' && this.canLock;
  }

  // بتتنادى من ضغطة ماوس حقيقية بس (المتصفح بيرفض من غيرها)
  requestLock() {
    if (!this.wantsLock || this.locked) return;
    this.lockError = '';
    const fail = (err) => {
      this.lockFailedAt = performance.now();
      this.lockError = (err && (err.name || err.message)) || 'pointerlockerror';
      this.onLockError?.(this.lockError);
    };
    try {
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(fail);
    } catch (err) {
      fail(err);
    }
    // بعض المتصفحات والنوافذ المدمجة مبتردش خالص: لو مفيش قفل بعد ثانية نعتبره مرفوض
    clearTimeout(this.lockTimer);
    this.lockTimer = setTimeout(() => {
      if (!this.locked && !this.lockError) fail({ name: 'timeout' });
    }, 4000);
  }

  setupPointer() {
    const c = this.canvas;
    // أي ضغطة أو حركة في الصفحة كلها (حتى أزرار القائمة) بتحدد الجهاز قبل أي حاجة تانية
    addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') this.setDevice('mouse');
      else if (e.pointerType === 'touch' || e.pointerType === 'pen') this.setDevice('touch');
    }, true);
    addEventListener('mousemove', (e) => {
      if ((e.movementX || e.movementY) && !e.sourceCapabilities?.firesTouchEvents) this.setDevice('mouse');
    }, true);
    c.style.touchAction = 'none';
    let touchLook = null, tlx = 0, tly = 0;

    c.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') {
        this.setDevice('mouse');
        if (!this.enabled) return;
        // أول ضغطة بتقفل الماوس ومبتضربش. لو القفل اترفض قريب، الضغطة بتضرب عادي
        // لو اترفض قبل كده مش بنحاول تاني مع كل ضغطة (وإلا مش هتعرف تضرب)، بنحاول تاني لما تدوس "ابدأ" بس
        if (this.wantsLock && !this.locked && !this.lockError) {
          this.requestLock();
          return;
        }
        // القفل اترفض قبل كده: بنجرب تاني مع كل ضغطة (من غير ما نمنع الضرب)
        if (this.wantsLock && !this.locked && this.lockError && performance.now() - this.lockFailedAt > 1100) {
          this.requestLock();
        }
        if (e.button === 0) { this.mouse.fire = true; this.pressed.add('Fire'); }
        if (e.button === 2) { this.mouse.grab = true; this.pressed.add('Grab'); }
      } else {
        // لمس أو قلم
        this.setDevice('touch');
        if (!this.enabled) return;
        if (touchLook === null) {
          touchLook = e.pointerId;
          tlx = e.clientX; tly = e.clientY;
          c.setPointerCapture?.(e.pointerId);
        }
      }
    });

    addEventListener('pointermove', (e) => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') {
        if (e.movementX || e.movementY) this.setDevice('mouse');
        const overCanvas = e.target === c;
        // مكان الماوس، علشان اللف من عند حافة الشاشة
        this.edge.over = overCanvas || !!(e.target.closest && e.target.closest('#hud') && !e.target.closest('button'));
        this.edge.x = e.clientX / innerWidth;
        this.edge.y = e.clientY / innerHeight;
        const look =
          this.locked ||
          (this.lookMode === 'drag' && e.buttons) ||
          // free، أو auto والقفل مرفوض: الكاميرا بتلف بحركة الماوس على اللعبة من غير ضغط
          (!this.locked && overCanvas && (this.lookMode === 'free' || (this.lookMode === 'auto' && (this.lockError || !this.canLock))));
        if (look) {
          this.look.x += e.movementX;
          this.look.y += e.movementY;
        }
      } else if (e.pointerId === touchLook) {
        this.look.x += (e.clientX - tlx) * 1.6;
        this.look.y += (e.clientY - tly) * 1.6;
        tlx = e.clientX; tly = e.clientY;
      }
    });

    const up = (e) => {
      if (e.pointerType === 'mouse') {
        if (e.button === 0) this.mouse.fire = false;
        if (e.button === 2 && this.mouse.grab) { this.mouse.grab = false; this.pressed.add('GrabUp'); }
      } else if (e.pointerId === touchLook) {
        touchLook = null;
      }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);

    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') this.edge.over = false; });
    addEventListener('blur', () => { this.edge.over = false; });
    addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      this.setDevice('mouse');
      this.wheel += Math.sign(e.deltaY);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === c;
      c.style.cursor = this.locked || this.lookMode === 'free' ? 'none' : '';
      if (this.locked) { this.lockError = ''; this.onLockError?.(''); }
      if (was && !this.locked) {
        this.mouse.fire = false;
        this.keys.clear();
        this.onUnlock?.();
      }
    });
    document.addEventListener('pointerlockerror', () => {
      this.lockFailedAt = performance.now();
      this.lockError = this.lockError || 'pointerlockerror';
      this.onLockError?.(this.lockError);
    });
  }

  // النظر الحر محدود بحافة الشاشة: لما الماوس يقرب من الحافة الكاميرا بتكمّل لف لوحدها
  get freeLook() {
    return !this.locked && this.device === 'mouse' &&
      (this.lookMode === 'free' || (this.lookMode === 'auto' && (this.lockError || !this.canLock)));
  }

  // الأسهم يمين وشمال بتلف الكاميرا (شغالة دايماً، حتى لو الماوس مش مقفول)
  keyTurn(dt) {
    if (!this.enabled) return;
    const k = this.keys;
    const d = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
    if (d) this.look.x += d * 800 * dt;
  }

  edgeTurn(dt) {
    const E = this.edge;
    if (!this.enabled || !E.over || !this.freeLook) return 0;
    const Z = 0.14; // عرض منطقة الحافة (من عرض الشاشة)
    let k = 0;
    if (E.x < Z) k = -(Z - E.x) / Z;
    else if (E.x > 1 - Z) k = (E.x - (1 - Z)) / Z;
    let kv = 0;
    const ZV = 0.1;
    if (E.y < ZV) kv = -(ZV - E.y) / ZV;
    else if (E.y > 1 - ZV) kv = (E.y - (1 - ZV)) / ZV;
    this.look.x += Math.sign(k) * Math.pow(Math.abs(k), 1.4) * 1100 * dt;
    this.look.y += Math.sign(kv) * Math.pow(Math.abs(kv), 1.4) * 500 * dt;
    return k;
  }

  setLookMode(m) {
    this.lookMode = LOOK_MODES.includes(m) ? m : 'auto';
    if (this.lookMode !== 'auto' && this.locked) document.exitPointerLock?.();
    this.canvas.style.cursor = this.lookMode === 'free' ? 'none' : '';
  }

  // ---------- أزرار الشاشة (لمس) ----------
  setupTouchButtons() {
    const stick = document.getElementById('stick');
    const knob = document.getElementById('knob');
    const R = 60;
    let stickPtr = null;
    const T = this.touch;
    const stickMove = (e) => {
      const r = stick.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      T.move.x = dx / R;
      T.move.y = dy / R;
    };
    const stickEnd = () => { stickPtr = null; T.move.x = T.move.y = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setDevice('touch');
      stickPtr = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      stickMove(e);
    });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickPtr) stickMove(e); });
    stick.addEventListener('pointerup', stickEnd);
    stick.addEventListener('pointercancel', stickEnd);

    const btn = (id, down, upFn) => {
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.setDevice('touch');
        down(el);
      });
      if (upFn) {
        el.addEventListener('pointerup', (e) => { e.preventDefault(); upFn(el); });
        el.addEventListener('pointerleave', () => upFn(el));
      }
    };
    btn('tFire', () => { T.fire = true; this.pressed.add('Fire'); }, () => { T.fire = false; });
    btn('tGrab', (el) => {
      // زر المسك على الشاشة on/off
      if (T.grab) { T.grab = false; this.pressed.add('GrabUp'); el.classList.remove('on'); }
      else { T.grab = true; this.pressed.add('Grab'); el.classList.add('on'); }
    });
    btn('tJump', () => this.pressed.add('Space'));
    btn('tSwap', () => this.pressed.add('Swap'));
    btn('tSlow', () => this.pressed.add('KeyQ'));
    btn('tSpawn', () => this.pressed.add('Spawn'));
    btn('tKind', () => this.pressed.add('KindNext'));
    btn('tFreeze', () => this.pressed.add('Freeze'));
    btn('tMenu', () => this.onMenu?.());
  }

  // ---------- الدراع ----------
  // بتتنادى كل فريم. كل الأدرع المتوصلة بتتجمع، فالدراع الوهمي ميغطيش على الحقيقي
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
    const lx = dz(axes[0]), ly = dz(axes[1]), rx = dz(axes[2]), ry = dz(axes[3]);
    if (lx || ly || rx || ry || btn.some(Boolean)) this.setDevice('gamepad');

    P.stick.x = lx;
    P.stick.y = ly;
    this.look.x += rx * Math.abs(rx) * 1300 * dt;
    this.look.y += ry * Math.abs(ry) * 900 * dt;

    if (this.enabled) {
      // RT ضرب، LT مسك، A قفز، B بطيء، X إعادة، Y/RB سلاح، LB السلاح اللي قبله، ↑ مانيكان، L3 جري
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
      if (edge(13)) this.pressed.add('Freeze');
      if (edge(14)) this.pressed.add('KindPrev');
      if (edge(15)) this.pressed.add('KindNext');
      this.run = b(10);
    } else if (edge(0)) {
      this.onPadStart?.(); // A في القائمة = ابدأ
    }
    if (edge(8) && this.enabled) this.pressed.add('XRay');
    if (edge(9)) this.onPadStart?.();
    P.prev = btn;
  }

  // ---------- القيم المجمعة ----------
  get moveX() { return Math.max(-1, Math.min(1, this.touch.move.x + this.pad.stick.x + this.vr.x)); }
  get moveY() { return Math.max(-1, Math.min(1, this.touch.move.y + this.pad.stick.y + this.vr.y)); }
  get firing() { return this.mouse.fire || this.touch.fire || this.pad.fire || this.vr.fire; }
  get grabbing() { return this.mouse.grab || this.touch.grab || this.pad.grab; }
  // للتشخيص
  get noLock() { return !!this.lockError; }

  releaseGrabButton() {
    this.mouse.grab = false;
    this.touch.grab = false;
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
