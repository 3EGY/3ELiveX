import * as THREE from 'three';

// وضع الواقع الافتراضي (WebXR) لنظارات Meta Quest وغيرها.
// اليمين: الزناد ضرب، A تغيير السلاح، B بطيء. الشمال: العصا حركة، X مانيكان جديد، Y إعادة.
// القبضة (Grip) في أي إيد: مسك وسحب، وتسيبها وإيدك بتتحرك = رمي. العصا اليمين: لف.
const SNAP = Math.PI / 6;

export class VR {
  constructor({ renderer, rig, camera, input, arsenal, onEnd, onStart }) {
    this.renderer = renderer;
    this.rig = rig;
    this.camera = camera;
    this.input = input;
    this.arsenal = arsenal;
    this.onEnd = onEnd;
    this.onStart = onStart;
    this.active = false;
    this.session = null;
    this.supported = false;
    this.turnArmed = true;
    this.prev = { left: [], right: [] };
    this.hands = { left: null, right: null };

    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFoveation?.(1);

    const rayGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    for (let i = 0; i < 2; i++) {
      const c = renderer.xr.getController(i);
      const ray = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0x20c7b5, transparent: true, opacity: 0.5 }));
      ray.scale.z = 2.5;
      ray.name = 'ray';
      c.add(ray);
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 10), new THREE.MeshStandardMaterial({ color: 0xd8d2c8, roughness: 0.6 }));
      palm.name = 'palm';
      c.add(palm);
      c.addEventListener('connected', (e) => {
        c.userData.hand = e.data.handedness;
        this.hands[e.data.handedness] = c;
        this.layoutHands();
      });
      c.addEventListener('disconnected', () => {
        if (this.hands[c.userData.hand] === c) this.hands[c.userData.hand] = null;
      });
      rig.add(c);
    }

    // لوحة صغيرة على الإيد الشمال: السلاح وعدد الواقفين
    this.panelCanvas = document.createElement('canvas');
    this.panelCanvas.width = 512;
    this.panelCanvas.height = 160;
    this.panelTex = new THREE.CanvasTexture(this.panelCanvas);
    this.panelTex.colorSpace = THREE.SRGBColorSpace;
    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.05),
      new THREE.MeshBasicMaterial({ map: this.panelTex, transparent: true, depthTest: false }),
    );
    this.panel.position.set(0, 0.06, 0.05);
    this.panel.rotation.x = -0.9;
    this.panel.renderOrder = 10;
    this.panelText = '';

    if (navigator.xr?.isSessionSupported) {
      navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
        this.supported = ok;
        this.onSupport?.(ok);
      }).catch(() => {});
    }
  }

  // السلاح في الإيد اليمين، واللوحة على الشمال
  layoutHands() {
    const r = this.hands.right, l = this.hands.left;
    if (!this.active) return;
    if (r) {
      r.add(this.arsenal.holder);
      this.arsenal.holder.position.set(0, -0.03, 0.06);
      this.arsenal.holder.scale.setScalar(1);
      r.getObjectByName('palm').visible = false;
      this.arsenal.aim = r;
    }
    if (l) l.add(this.panel);
  }

  async enter() {
    if (!navigator.xr) throw new Error('WebXR not available');
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor'] });
    this.session = session;
    await this.renderer.xr.setSession(session);
    this.active = true;
    this.rig.rotation.y = 0;
    this.layoutHands();
    session.addEventListener('end', () => this.exit());
    this.onStart?.();
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this.session = null;
    const a = this.arsenal;
    this.camera.add(a.holder);
    a.holder.position.set(0.2, -0.21, -0.42);
    a.holder.scale.setScalar(0.78);
    a.aim = this.camera;
    a.release(false);
    this.panel.removeFromParent();
    for (const h of Object.values(this.hands)) if (h) h.getObjectByName('palm').visible = true;
    this.rig.position.set(0, 0, 0);
    this.rig.rotation.set(0, 0, 0);
    this.input.vr.x = this.input.vr.y = 0;
    this.input.vr.fire = false;
    this.onEnd?.();
  }

  // اتجاه الراس في العالم (للحركة)
  headYaw() {
    const d = this.camera.getWorldDirection(new THREE.Vector3());
    return Math.atan2(-d.x, -d.z);
  }

  update() {
    if (!this.active || !this.session) return;
    const input = this.input;
    input.vr.x = input.vr.y = 0;
    input.vr.fire = false;
    input.vr.run = false;
    for (const src of this.session.inputSources) {
      const gp = src.gamepad;
      const hand = src.handedness;
      if (!gp || (hand !== 'left' && hand !== 'right')) continue;
      const b = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
      const prev = this.prev[hand];
      const edge = (i) => b(i) && !prev[i];
      const ax = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0;
      const ay = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
      const ctrl = this.hands[hand];

      if (hand === 'left') {
        input.vr.x = Math.abs(ax) > 0.15 ? ax : 0;
        input.vr.y = Math.abs(ay) > 0.15 ? ay : 0;
        if (edge(3)) input.pressed.add('XRay');
        if (edge(4)) input.pressed.add('Spawn');
        if (edge(5)) input.pressed.add('KeyR');
      } else {
        if (b(0)) input.vr.fire = true;
        if (edge(0)) input.pressed.add('Fire');
        if (edge(4)) input.pressed.add('Swap');
        if (edge(3)) input.pressed.add('Freeze');
        if (edge(5)) input.pressed.add('KeyQ');
        // لف بخطوات
        if (Math.abs(ax) > 0.7 && this.turnArmed) {
          this.turnArmed = false;
          this.rig.rotation.y -= Math.sign(ax) * SNAP;
        } else if (Math.abs(ax) < 0.3) this.turnArmed = true;
      }
      // المسك: القبضة في أي إيد (أو زناد الإيد الشمال)
      const grabNow = b(1) || (hand === 'left' && b(0));
      const grabPrev = prev[1] || (hand === 'left' && prev[0]);
      if (ctrl && grabNow && !grabPrev) this.arsenal.startGrab(ctrl, true);
      if (ctrl && !grabNow && grabPrev && this.arsenal.grabFrom === ctrl) this.arsenal.release('hand');
      this.prev[hand] = gp.buttons.map((x) => x.pressed || x.value > 0.5);
    }
  }

  // تحديث لوحة الإيد
  setPanel(text) {
    if (text === this.panelText) return;
    this.panelText = text;
    const g = this.panelCanvas.getContext('2d');
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = 'rgba(13,18,32,0.85)';
    g.beginPath();
    g.roundRect(0, 0, 512, 160, 28);
    g.fill();
    g.fillStyle = '#ff7a1a';
    g.fillRect(0, 0, 14, 160);
    g.fillStyle = '#eef2fb';
    g.font = 'bold 54px "Segoe UI", Tahoma, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.direction = 'rtl';
    g.fillText(text, 262, 82);
    this.panelTex.needsUpdate = true;
  }
}
