import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP, ALL } from './physics.js';
import { sfx } from './audio.js';

// bleed: نزيف بيستمر (صحة في الثانية)، cut: يقدر يقطع طرف، mag: الخزنة، reload: وقت التعمير
export const WEAPONS = [
  { id: 'hands', kind: 'melee', dmg: 7, imp: 18, rate: 0.45, range: 1.9 },
  { id: 'knife', kind: 'melee', dmg: 20, imp: 5, rate: 0.32, range: 1.7, bleed: 2.5 },
  { id: 'machete', kind: 'melee', dmg: 32, imp: 18, rate: 0.6, range: 2.1, bleed: 1.5, cut: true },
  { id: 'hammer', kind: 'melee', dmg: 45, imp: 55, rate: 0.55, range: 2.4 },
  { id: 'pistol', kind: 'gun', dmg: 34, imp: 14, rate: 0.2, auto: false, pellets: 1, spread: 0.004, range: 150, kick: 0.06, mag: 12, reload: 1.1, bleed: 0.8 },
  { id: 'rifle', kind: 'gun', dmg: 18, imp: 9, rate: 0.085, auto: true, pellets: 1, spread: 0.012, range: 150, kick: 0.03, mag: 30, reload: 1.7, bleed: 0.6 },
  { id: 'shotgun', kind: 'gun', dmg: 13, imp: 8, rate: 0.85, auto: false, pellets: 9, spread: 0.065, range: 60, kick: 0.14, mag: 6, reload: 2.2, bleed: 0.3 },
  { id: 'grenade', kind: 'throw', dmg: 120, imp: 9, rate: 0.9, radius: 6, fuse: 1.8 },
  { id: 'bandage', kind: 'tool', rate: 0.8, range: 2.4 },
];

const MASK = ALL & ~GROUP.PLAYER;
const v3 = (v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
const GRENADE = WEAPONS.find((w) => w.id === 'grenade');
const BARREL = { dmg: 110, imp: 10, radius: 5.5 };
// السلاح اللي بيخلّي الناس ترفع إيديها
export const isArmed = (w) => w.id !== 'hands' && w.id !== 'bandage';

// نموذج السلاح اللي في إيد اللاعب
function buildViewModels() {
  const metal = new THREE.MeshStandardMaterial({ color: 0x59627a, roughness: 0.45, metalness: 0.25 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x15181f, roughness: 0.8 });
  const acc = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.5 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4426, roughness: 0.7 });
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    return b;
  };
  const models = {};

  let g = new THREE.Group();
  g.add(box(0.05, 0.07, 0.24, metal, 0, 0, -0.06));
  g.add(box(0.045, 0.12, 0.06, grip, 0, -0.08, 0.03));
  g.add(box(0.052, 0.012, 0.1, acc, 0, 0.04, -0.08));
  g.userData.muzzle = new THREE.Vector3(0, 0.01, -0.19);
  models.pistol = g;

  g = new THREE.Group();
  g.add(box(0.06, 0.09, 0.5, metal, 0, 0, -0.12));
  g.add(box(0.03, 0.03, 0.22, metal, 0, 0.01, -0.46));
  g.add(box(0.05, 0.14, 0.05, grip, 0, -0.1, 0.02));
  g.add(box(0.04, 0.12, 0.06, grip, 0, -0.09, -0.18));
  g.add(box(0.055, 0.09, 0.18, grip, 0, -0.02, 0.2));
  g.add(box(0.062, 0.015, 0.2, acc, 0, 0.055, -0.1));
  g.userData.muzzle = new THREE.Vector3(0, 0.01, -0.57);
  models.rifle = g;

  g = new THREE.Group();
  g.add(box(0.07, 0.07, 0.62, metal, 0, 0.01, -0.2));
  g.add(box(0.06, 0.05, 0.3, wood, 0, -0.04, -0.25));
  g.add(box(0.06, 0.12, 0.22, wood, 0, -0.05, 0.18));
  g.add(box(0.072, 0.012, 0.1, acc, 0, 0.05, -0.45));
  g.userData.muzzle = new THREE.Vector3(0, 0.02, -0.52);
  models.shotgun = g;

  g = new THREE.Group();
  const handle = box(0.035, 0.035, 0.5, wood, 0, 0, -0.1);
  const head = box(0.16, 0.08, 0.08, metal, 0, 0, -0.36);
  const band = box(0.04, 0.085, 0.085, acc, -0.05, 0, -0.36);
  g.add(handle, head, band);
  g.userData.muzzle = new THREE.Vector3(0, 0, -0.36);
  models.hammer = g;

  g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshStandardMaterial({ color: 0x3d4a2a, roughness: 0.6 }));
  shell.scale.y = 1.2;
  g.add(shell);
  g.add(box(0.03, 0.04, 0.03, metal, 0, 0.08, 0));
  g.add(box(0.012, 0.012, 0.07, acc, 0.025, 0.08, 0.02));
  g.position.set(0, 0.04, -0.05);
  g.userData.muzzle = new THREE.Vector3(0, 0, 0);
  models.grenade = g;

  const blade = new THREE.MeshStandardMaterial({ color: 0xc9d1de, roughness: 0.25, metalness: 0.6 });
  g = new THREE.Group();
  g.add(box(0.03, 0.035, 0.12, grip, 0, 0, 0.02));
  g.add(box(0.012, 0.03, 0.16, blade, 0, 0.005, -0.12));
  g.add(box(0.05, 0.012, 0.012, acc, 0, 0, -0.04));
  g.userData.muzzle = new THREE.Vector3(0, 0, -0.2);
  models.knife = g;

  g = new THREE.Group();
  g.add(box(0.035, 0.04, 0.14, wood, 0, 0, 0.04));
  g.add(box(0.012, 0.07, 0.44, blade, 0, 0.012, -0.26));
  g.add(box(0.014, 0.02, 0.44, acc, 0, 0.05, -0.26));
  g.userData.muzzle = new THREE.Vector3(0, 0, -0.4);
  models.machete = g;

  g = new THREE.Group();
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 18), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9 }));
  roll.rotation.z = Math.PI / 2;
  g.add(roll);
  g.add(box(0.074, 0.012, 0.03, new THREE.MeshStandardMaterial({ color: 0xe0457b, roughness: 0.7 }), 0, 0.036, 0));
  g.userData.muzzle = new THREE.Vector3(0, 0, -0.05);
  models.bandage = g;

  g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xd8b49a, roughness: 0.7 });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x2a3552, roughness: 0.8 });
  g.add(box(0.08, 0.07, 0.09, skin, 0, 0, -0.1));
  g.add(box(0.07, 0.07, 0.22, sleeve, 0, -0.01, 0.05));
  g.userData.muzzle = new THREE.Vector3(0, 0, -0.14);
  models.hands = g;

  for (const m of Object.values(models)) {
    m.traverse((o) => { if (o.isMesh) { o.castShadow = false; } });
  }
  return models;
}

export class Arsenal {
  constructor({ world, scene, camera, effects, onHit }) {
    this.world = world;
    this.scene = scene;
    this.camera = camera;
    this.aim = camera; // في الـ VR بتبقى الإيد اليمين
    this.grabFrom = null;
    this.vrGrab = false;
    this.handVel = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._d = new THREE.Vector3();
    this.effects = effects;
    this.onHit = onHit;
    this.current = 0;
    this.cool = 0;
    this.timeScale = 1;
    this.anim = 0; // للارتداد والضربة
    this.ammo = {};
    for (const w of WEAPONS) if (w.mag) this.ammo[w.id] = w.mag;
    this.reloadT = 0;
    this.ray = new CANNON.RaycastResult();

    this.holder = new THREE.Group();
    this.holder.position.set(0.2, -0.21, -0.42);
    this.holder.scale.setScalar(0.78);
    camera.add(this.holder);
    this.models = buildViewModels();
    for (const m of Object.values(this.models)) { m.visible = false; this.holder.add(m); }
    this.flash = new THREE.PointLight(0xffb060, 0, 4);
    this.holder.add(this.flash);

    // المسك
    this.hand = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
    world.addBody(this.hand);
    this.joint = null;
    this.held = null;
    this.holdDist = 2;

    this.grenades = [];
    this.fuses = []; // براميل هتنفجر كمان شوية
    this.pins = []; // حاجات متثبتة في الهوا
    this.grenadeGeo = new THREE.SphereGeometry(0.075, 14, 10);
    this.grenadeMat = new THREE.MeshStandardMaterial({ color: 0x3d4a2a, roughness: 0.6, emissive: 0xff3300, emissiveIntensity: 0 });
    this.boomLight = new THREE.PointLight(0xffa040, 0, 14, 1.5);
    scene.add(this.boomLight);

    this.select(0);
  }

  get weapon() {
    return WEAPONS[this.current];
  }

  select(i) {
    this.reloadT = 0;
    this.current = (i + WEAPONS.length) % WEAPONS.length;
    for (const [id, m] of Object.entries(this.models)) m.visible = id === this.weapon.id;
    this.cool = Math.max(this.cool, 0.15);
    this.onSelect?.(this.current);
    this.onAmmo?.();
  }

  // تعمير الخزنة
  startReload() {
    const w = this.weapon;
    if (!w.mag || this.reloadT > 0 || this.ammo[w.id] >= w.mag) return;
    this.reloadT = w.reload;
    sfx.reload();
    this.onAmmo?.();
  }

  get reloading() {
    return this.reloadT > 0;
  }

  cast(from, dir, range) {
    const to = new CANNON.Vec3(from.x + dir.x * range, from.y + dir.y * range, from.z + dir.z * range);
    this.ray.reset();
    this.world.raycastClosest(new CANNON.Vec3(from.x, from.y, from.z), to, { collisionFilterMask: MASK, skipBackfaces: true }, this.ray);
    return this.ray.hasHit ? this.ray : null;
  }

  muzzleWorld() {
    const m = this.models[this.weapon.id].userData.muzzle.clone();
    return this.models[this.weapon.id].localToWorld(m);
  }

  // مكان واتجاه التصويب: الكاميرا أو الإيد (الإيد بتبص ناحية -Z)
  aimRay(obj = this.aim) {
    const eye = obj.getWorldPosition(new THREE.Vector3());
    const fwd = obj.getWorldDirection(new THREE.Vector3());
    if (!obj.isCamera) fwd.negate();
    return { eye, fwd };
  }

  fire() {
    const w = this.weapon;
    const { eye, fwd } = this.aimRay();
    if (w.mag) {
      if (this.ammo[w.id] <= 0) { sfx.empty(); this.cool = 0.25; this.startReload(); return; }
      this.ammo[w.id]--;
      this.onAmmo?.();
    }
    this.cool = w.rate;
    this.anim = 1;

    if (w.kind === 'tool') {
      if (this.remote) {
        // في اللعب الجماعي: لو فيه مانيكان قدامك الضمادة بتتبعت للمضيف، غير كده بتعالجك
        const hit = this.cast(eye, fwd, w.range);
        sfx.bandage();
        if (hit && hit.body.rag) this.remote.act({ t: 'fire', w: w.id, eye: v3(eye), fwd: v3(fwd) });
        else this.onHeal?.('self');
        return;
      }
      this.useBandage(eye, fwd);
      return;
    }

    if (w.kind === 'throw') {
      if (this.remote) { sfx.throw(); this.remote.act({ t: 'fire', w: w.id, eye: v3(eye), fwd: v3(fwd) }); return; }
      this.throwGrenade(eye, fwd);
      return;
    }

    if (w.kind === 'melee') {
      sfx.swing();
      if (this.remote) { this.remote.act({ t: 'fire', w: w.id, eye: v3(eye), fwd: v3(fwd) }); return; }
      this.onShot?.(eye);
      // الضربة بتوصل بعد لحظة بسيطة
      setTimeout(() => this.meleeAs(w, eye, this.aimRay().fwd), 90);
      return;
    }

    sfx[w.id]();
    this.flash.intensity = 6;
    const muzzle = this.muzzleWorld();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    const dirs = [];
    for (let i = 0; i < w.pellets; i++) {
      dirs.push(fwd.clone()
        .addScaledVector(right, (Math.random() - 0.5) * 2 * w.spread)
        .addScaledVector(up, (Math.random() - 0.5) * 2 * w.spread)
        .normalize());
    }
    if (this.remote) {
      // الخطوط بتترسم هنا فوراً، والإصابة نفسها بيحسبها المضيف
      for (const d of dirs) {
        const hit = this.cast(eye, d, w.range);
        this.effects.tracer(muzzle, hit ? new THREE.Vector3(hit.hitPointWorld.x, hit.hitPointWorld.y, hit.hitPointWorld.z) : eye.clone().addScaledVector(d, w.range));
      }
      this.remote.act({ t: 'fire', w: w.id, eye: v3(eye), dirs: dirs.map(v3), mz: v3(muzzle) });
    } else {
      this.onShot?.(eye);
      this.shootAs(w, eye, dirs, muzzle);
    }
    if (w.mag && this.ammo[w.id] <= 0) setTimeout(() => this.startReload(), 250);
    // ارتداد بسيط للكاميرا
    this.recoil = w.kick;
  }

  // الطلقات نفسها: من اللاعب هنا أو من لاعب تاني في اللعب الجماعي
  shootAs(w, eye, dirs, muzzle) {
    for (const d of dirs) {
      const hit = this.cast(eye, d, w.range);
      const end = hit ? new THREE.Vector3(hit.hitPointWorld.x, hit.hitPointWorld.y, hit.hitPointWorld.z) : eye.clone().addScaledVector(d, w.range);
      this.effects.tracer(muzzle, end);
      if (hit) this.applyHit(hit, d, w.dmg, w.imp, w.pellets > 1, w);
    }
  }

  throwGrenade(eye, fwd) {
    sfx.throw();
    const body = new CANNON.Body({ mass: 0.6, collisionFilterGroup: GROUP.PROP, collisionFilterMask: ALL & ~GROUP.PLAYER, linearDamping: 0.1, angularDamping: 0.3 });
    body.addShape(new CANNON.Sphere(0.075));
    body.position.set(eye.x + fwd.x * 0.6, eye.y + fwd.y * 0.6 - 0.1, eye.z + fwd.z * 0.6);
    body.velocity.set(fwd.x * 15, fwd.y * 15 + 3, fwd.z * 15);
    body.angularVelocity.set(Math.random() * 10, Math.random() * 10, 0);
    body.isGrenade = true;
    this.world.addBody(body);
    const mesh = new THREE.Mesh(this.grenadeGeo, this.grenadeMat.clone());
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.grenades.push({ body, mesh, t: GRENADE.fuse });
  }

  clearGrenades() {
    for (const g of this.grenades) { this.world.removeBody(g.body); this.scene.remove(g.mesh); }
    this.grenades.length = 0;
    this.fuses.length = 0;
    this.clearPins();
  }

  // ---------- التثبيت ----------
  // حاجة ماسكها تتثبت مكانها: الصناديق والبراميل بتتجمد، والمانيكان بيتعلّق من المكان اللي ماسكه منه
  pinFrom(body, local, world) {
    if (body.rag) {
      const anchor = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
      anchor.position.set(world.x, world.y, world.z);
      this.world.addBody(anchor);
      const c = new CANNON.PointToPointConstraint(body, local, anchor, new CANNON.Vec3(), 2000);
      this.world.addConstraint(c);
      body.pin = { anchor, c };
      this.pins.push(body);
    } else {
      body.frozen = { mass: body.mass };
      body.type = CANNON.Body.STATIC;
      body.mass = 0;
      body.updateMassProperties();
      body.velocity.set(0, 0, 0);
      body.angularVelocity.set(0, 0, 0);
      this.pins.push(body);
    }
    sfx.freeze();
  }

  unpin(body) {
    if (body.pin) {
      this.world.removeConstraint(body.pin.c);
      this.world.removeBody(body.pin.anchor);
      body.pin = null;
    }
    if (body.frozen) {
      body.type = CANNON.Body.DYNAMIC;
      body.mass = body.frozen.mass;
      body.updateMassProperties();
      body.frozen = null;
      body.wakeUp();
    }
    const i = this.pins.indexOf(body);
    if (i >= 0) this.pins.splice(i, 1);
  }

  clearPins() {
    for (const b of [...this.pins]) this.unpin(b);
  }

  unpinRag(rag) {
    for (const b of [...this.pins]) if (b.rag === rag) this.unpin(b);
  }

  // قبل المسك: لو الحاجة متثبتة بتتفك
  grabbable(body) {
    if (body.frozen || body.pin) this.unpin(body);
    return body.mass > 0;
  }

  freeze() {
    if (!this.joint) return;
    if (this.joint === 'remote') {
      this.remote.act({ t: 'frz' });
      sfx.freeze();
      this.grabFrom = null; this.vrGrab = false; this.joint = null; this.held = null;
      return;
    }
    const body = this.held;
    const local = this.joint.pivotA.clone();
    const at = this.hand.position.clone();
    this.release(false);
    this.pinFrom(body, local, at);
  }

  explode(g) {
    this.world.removeBody(g.body);
    this.scene.remove(g.mesh);
    g.mesh.material.dispose();
    this.explodeAt(g.body.position.clone(), GRENADE);
  }

  // برميل متفجر: بيتشال من الحاجات وبينفجر مكانه
  detonate(body) {
    const it = this.props?.items.find((i) => i.body === body);
    if (!it) return;
    this.props.remove(it);
    this.explodeAt(body.position.clone(), BARREL);
  }

  explodeAt(c, w = GRENADE) {
    sfx.boom();
    this.boomLight.position.set(c.x, c.y + 0.3, c.z);
    this.boomLight.intensity = 60;
    this.effects.explosion(new THREE.Vector3(c.x, c.y, c.z));
    this.onShot?.(c, 14);
    this.onBlast?.(c, w.radius);

    // دفعة على كل حاجة قريبة، والضرر مرة واحدة لكل مانيكان على حسب أقرب جزء
    const nearest = new Map();
    for (const b of this.world.bodies) {
      if (b.mass === 0 || b.isGrenade) continue;
      const d = b.position.vsub(c);
      const dist = d.length();
      if (dist > w.radius) continue;
      const f = 1 - dist / w.radius;
      // البراميل المتفجرة القريبة بتولّع ورا بعض
      if (b.explosive && !b.explosive.lit) { b.explosive.lit = true; this.fuses.push({ body: b, t: 0.12 + Math.random() * 0.25 }); }
      d.normalize();
      d.y += 0.4;
      // سرعة مش دفعة ثابتة: كل الأجزاء بتطير مع بعض ومفيش حاجة بتخترق الحيطان
      const imp = d.scale(b.mass * w.imp * (0.25 + 0.75 * f * f));
      b.wakeUp();
      b.applyImpulse(imp);
      if (b.rag) {
        const cur = nearest.get(b.rag);
        if (!cur || dist < cur.dist) nearest.set(b.rag, { dist, body: b, f });
      }
    }
    for (const [rag, { body, f }] of nearest) {
      const res = rag.hit(body, w.dmg * f / body.dmgMul, new CANNON.Vec3(), body.position, this.effects.bloodLevel);
      rag.stun = Math.max(rag.stun, 3);
      this.effects.blood(new THREE.Vector3(body.position.x, body.position.y, body.position.z), new THREE.Vector3(0, 1, 0), f * 2);
      this.onHit?.(res);
    }
  }

  meleeAs(w, eye, fwd) {
    const hit = this.cast(eye, fwd, w.range);
    if (hit) {
      this.applyHit(hit, fwd, w.dmg, w.imp, false, w);
      if (hit.body.rag) (w.bleed ? sfx.slash() : sfx.hitHard()); else sfx.hitWorld();
    }
  }

  // الضمادة: على مانيكان بتوقف نزيفه وتعالجه، وعلى مفيش حاجة بتعالجك إنت
  useBandage(eye, fwd) {
    const hit = this.cast(eye, fwd, WEAPONS.find((w) => w.id === 'bandage').range);
    if (hit && hit.body.rag) {
      if (hit.body.rag.bandage()) { sfx.bandage(); this.onHeal?.('rag', hit.body.rag); }
    } else {
      sfx.bandage();
      this.onHeal?.('self');
    }
  }

  applyHit(hit, dir, dmg, imp, quiet, w = null) {
    const body = hit.body;
    const point = hit.hitPointWorld.clone();
    const n = hit.hitNormalWorld;
    const impulse = new CANNON.Vec3(dir.x * imp, dir.y * imp, dir.z * imp);
    const pt3 = new THREE.Vector3(point.x, point.y, point.z);
    if (body.rag) {
      const res = body.rag.hit(body, dmg, impulse, point, this.effects.bloodLevel, { bleed: w?.bleed || 0, cut: !!w?.cut });
      this.effects.blood(pt3, new THREE.Vector3(n.x, n.y, n.z), quiet ? 0.4 : 1);
      if (!quiet) sfx.hitBody();
      this.onHit?.(res);
    } else {
      if (body.mass > 0) {
        body.wakeUp();
        body.applyImpulse(impulse.scale(2.2), point.vsub(body.position));
      }
      if (body.explosive && !body.explosive.lit) {
        body.explosive.hp -= dmg;
        if (body.explosive.hp <= 0) { body.explosive.lit = true; this.fuses.push({ body, t: 0.05 }); }
      }
      this.effects.sparks(pt3, new THREE.Vector3(n.x, n.y, n.z));
      if (!quiet) sfx.hitWorld();
    }
  }

  startGrab(from = this.aim, vr = false) {
    if (this.held) return;
    const { eye, fwd } = this.aimRay(from);
    const hit = this.cast(eye, fwd, vr ? 9 : 7);
    if (!hit) return;
    if (!this.remote && !this.grabbable(hit.body)) return;
    if (this.remote && hit.body.mass === 0 && !hit.body.puppet) return;
    const body = hit.body;
    if (this.remote) {
      // المسك بيحصل عند المضيف؛ هنا بنفتكر بس إننا ماسكين
      this.holdDist = vr ? hit.distance : Math.max(1.2, hit.distance);
      this.grabFrom = from;
      this.vrGrab = vr;
      this.held = body;
      this.joint = 'remote';
      this.remote.act({ t: 'grab', eye: v3(eye), fwd: v3(fwd), vr });
      sfx.grab();
      return;
    }
    const p = hit.hitPointWorld;
    const local = body.quaternion.inverse().vmult(p.vsub(body.position));
    this.hand.position.copy(p);
    this.holdDist = vr ? hit.distance : Math.max(1.2, hit.distance);
    this.grabFrom = from;
    this.vrGrab = vr;
    this.handVel.set(0, 0, 0);
    this.joint = new CANNON.PointToPointConstraint(body, local, this.hand, new CANNON.Vec3(), 1600);
    this.world.addConstraint(this.joint);
    this.held = body;
    body.wakeUp();
    if (body.rag) body.rag.grabbed = true;
    sfx.grab();
  }

  // throwIt: true = رمي ناحية النظر، 'hand' = سيبان في الـ VR بسرعة الإيد
  release(throwIt) {
    if (!this.joint) return;
    if (this.joint === 'remote') {
      const { fwd } = this.aimRay();
      if (throwIt) sfx.throw();
      this.remote.act({ t: 'rel', th: throwIt === 'hand' ? 'hand' : !!throwIt, fwd: v3(fwd) });
      this.grabFrom = null; this.vrGrab = false; this.joint = null; this.held = null;
      return;
    }
    this.world.removeConstraint(this.joint);
    const body = this.held;
    if (body.rag) body.rag.grabbed = false;
    const targets = body.rag ? body.rag.bodies : [body];
    if (throwIt === 'hand') {
      const v = this.handVel;
      if (v.length() > 1.5) {
        const k = Math.min(1.6, 22 / v.length() + 0.4);
        for (const b of targets) b.velocity.set(v.x * k, v.y * k, v.z * k);
        if (body.rag) body.rag.stun = Math.max(body.rag.stun, 2.5);
        sfx.throw();
      }
    } else if (throwIt) {
      const { fwd } = this.aimRay();
      for (const b of targets) {
        b.velocity.x += fwd.x * 14; b.velocity.y += fwd.y * 14 + 2; b.velocity.z += fwd.z * 14;
      }
      if (body.rag) body.rag.stun = Math.max(body.rag.stun, 2.5);
      sfx.throw();
    }
    this.grabFrom = null;
    this.vrGrab = false;
    this.joint = null;
    this.held = null;
  }

  update(dt, input) {
    // اختيار السلاح
    for (let i = 0; i < WEAPONS.length; i++) if (input.wasPressed('Digit' + (i + 1))) this.select(i);
    if (input.wasPressed('KeyH')) this.select(0);
    if (input.wasPressed('Swap')) this.select(this.current + 1);
    if (input.wasPressed('SwapBack')) this.select(this.current - 1);
    if (input.wheel) {
      if (this.held) this.holdDist = Math.max(1, Math.min(6, this.holdDist - input.wheel * 0.4));
      else this.select(this.current + input.wheel);
    }

    // المسك والرمي
    if (input.wasPressed('Grab') && !this.held) this.startGrab(this.aim, false);
    if (input.wasPressed('GrabUp') && this.held) this.release(false);
    if (this.held && !this.vrGrab && input.wasPressed('Fire')) {
      this.release(true);
      input.releaseGrabButton();
      this.cool = 0.3;
    }
    if (this.held && this.joint !== 'remote') {
      const { eye, fwd } = this.aimRay(this.grabFrom || this.aim);
      // في الـ VR الحاجة بتتسحب لحد إيدك
      if (this.vrGrab) this.holdDist += (0.12 - this.holdDist) * Math.min(1, dt * 6);
      const tx = eye.x + fwd.x * this.holdDist, ty = eye.y + fwd.y * this.holdDist, tz = eye.z + fwd.z * this.holdDist;
      const inv = 1 / Math.max(dt, 1 / 120);
      this.handVel.lerp(this._d.set((tx - this.hand.position.x) * inv, (ty - this.hand.position.y) * inv, (tz - this.hand.position.z) * inv), 0.5);
      this.hand.velocity.set((tx - this.hand.position.x) * inv, (ty - this.hand.position.y) * inv, (tz - this.hand.position.z) * inv);
      this.hand.position.set(tx, ty, tz);
    }

    // إطلاق النار والتعمير
    this.cool -= dt;
    const w = this.weapon;
    if (input.wasPressed('KeyR') || input.wasPressed('Reload')) this.startReload();
    if (this.held && (input.wasPressed('KeyE') || input.wasPressed('Freeze'))) { this.freeze(); input.releaseGrabButton(); }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.reloadT = 0; this.ammo[w.id] = w.mag; sfx.reloadDone(); this.onAmmo?.(); }
    }
    const trigger = w.auto ? input.firing : input.wasPressed('Fire');
    if ((!this.held || this.vrGrab) && trigger && this.cool <= 0 && this.reloadT <= 0) this.fire();

    // البراميل اللي ولّعت
    for (let i = this.fuses.length - 1; i >= 0; i--) {
      const f = this.fuses[i];
      f.t -= dt * this.timeScale;
      if (f.t <= 0) { this.fuses.splice(i, 1); this.detonate(f.body); }
    }

    // القنابل
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.t -= dt * this.timeScale;
      g.mesh.position.set(g.body.position.x, g.body.position.y, g.body.position.z);
      g.mesh.quaternion.set(g.body.quaternion.x, g.body.quaternion.y, g.body.quaternion.z, g.body.quaternion.w);
      g.mesh.material.emissiveIntensity = (Math.sin(g.t * (g.t < 0.6 ? 40 : 14)) > 0) ? 1.5 : 0;
      if (g.t <= 0 || g.body.position.y < -5) {
        this.grenades.splice(i, 1);
        this.explode(g);
      }
    }
    this.boomLight.intensity = Math.max(0, this.boomLight.intensity - dt * 200);

    // حركة السلاح
    this.anim = Math.max(0, this.anim - dt * (w.kind === 'gun' ? 9 : w.id === 'knife' ? 4 : 2.2));
    const m = this.models[w.id];
    if (w.kind === 'throw') {
      const s = Math.sin(this.anim * Math.PI);
      m.rotation.set(-s * 1.2, 0, 0);
      m.position.set(0, 0.04 + s * 0.12, -0.05 - s * 0.2);
      m.visible = this.anim < 0.5 || this.anim > 0.9;
    } else if (w.id === 'hands') {
      const s = Math.sin(this.anim * Math.PI);
      m.rotation.set(0, 0, 0);
      m.position.set(-s * 0.08, s * 0.04, -s * 0.28);
    } else if (w.kind === 'melee') {
      const s = Math.sin(this.anim * Math.PI);
      m.rotation.set(-s * 1.4, 0, s * 0.3);
      m.position.set(-s * 0.1, s * 0.05, -s * 0.15);
    } else if (w.kind === 'tool') {
      const s = Math.sin(this.anim * Math.PI);
      m.rotation.set(-s * 0.5, 0, 0);
      m.position.set(0, s * 0.03, -s * 0.25);
    } else if (this.reloadT > 0) {
      // تعمير: السلاح بينزل ويلف وبعدين يرجع
      const pr = 1 - this.reloadT / w.reload;
      const s = Math.sin(pr * Math.PI);
      m.rotation.set(-s * 0.9, s * 0.3, s * 0.5);
      m.position.set(-s * 0.04, -s * 0.12, s * 0.04);
    } else {
      m.rotation.set(this.anim * 0.25, 0, 0);
      m.position.set(0, 0, this.anim * 0.05);
    }
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 80);
  }
}
