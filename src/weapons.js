import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP, ALL } from './physics.js';
import { sfx } from './audio.js';

export const WEAPONS = [
  { id: 'pistol', kind: 'gun', dmg: 34, imp: 14, rate: 0.2, auto: false, pellets: 1, spread: 0.004, range: 150, kick: 0.06 },
  { id: 'rifle', kind: 'gun', dmg: 18, imp: 9, rate: 0.085, auto: true, pellets: 1, spread: 0.012, range: 150, kick: 0.03 },
  { id: 'shotgun', kind: 'gun', dmg: 13, imp: 8, rate: 0.85, auto: false, pellets: 9, spread: 0.065, range: 60, kick: 0.14 },
  { id: 'hammer', kind: 'melee', dmg: 45, imp: 55, rate: 0.55, auto: false, range: 2.4, kick: 0 },
];

const MASK = ALL & ~GROUP.PLAYER;

// نموذج السلاح اللي في إيد اللاعب
function buildViewModels() {
  const metal = new THREE.MeshStandardMaterial({ color: 0x2b3142, roughness: 0.4, metalness: 0.7 });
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
    this.effects = effects;
    this.onHit = onHit;
    this.current = 0;
    this.cool = 0;
    this.anim = 0; // للارتداد والضربة
    this.ray = new CANNON.RaycastResult();

    this.holder = new THREE.Group();
    this.holder.position.set(0.22, -0.2, -0.38);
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

    this.select(0);
  }

  get weapon() {
    return WEAPONS[this.current];
  }

  select(i) {
    this.current = (i + WEAPONS.length) % WEAPONS.length;
    for (const [id, m] of Object.entries(this.models)) m.visible = id === this.weapon.id;
    this.cool = Math.max(this.cool, 0.15);
    this.onSelect?.(this.current);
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

  fire() {
    const w = this.weapon;
    const eye = this.camera.position;
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    this.cool = w.rate;
    this.anim = 1;

    if (w.kind === 'melee') {
      sfx.swing();
      // الضربة بتوصل بعد لحظة بسيطة
      setTimeout(() => this.meleeHit(), 90);
      return;
    }

    sfx[w.id]();
    this.flash.intensity = 6;
    const muzzle = this.muzzleWorld();
    const right = new THREE.Vector3().crossVectors(fwd, this.camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
    for (let i = 0; i < w.pellets; i++) {
      const d = fwd.clone()
        .addScaledVector(right, (Math.random() - 0.5) * 2 * w.spread)
        .addScaledVector(up, (Math.random() - 0.5) * 2 * w.spread)
        .normalize();
      const hit = this.cast(eye, d, w.range);
      const end = hit ? new THREE.Vector3(hit.hitPointWorld.x, hit.hitPointWorld.y, hit.hitPointWorld.z) : eye.clone().addScaledVector(d, w.range);
      this.effects.tracer(muzzle, end);
      if (hit) this.applyHit(hit, d, w.dmg, w.imp, w.pellets > 1);
    }
    // ارتداد بسيط للكاميرا
    this.recoil = w.kick;
  }

  meleeHit() {
    const w = WEAPONS[3];
    const eye = this.camera.position;
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    const hit = this.cast(eye, fwd, w.range);
    if (hit) {
      this.applyHit(hit, fwd, w.dmg, w.imp, false);
      if (hit.body.rag) sfx.hitHard(); else sfx.hitWorld();
    }
  }

  applyHit(hit, dir, dmg, imp, quiet) {
    const body = hit.body;
    const point = hit.hitPointWorld.clone();
    const n = hit.hitNormalWorld;
    const impulse = new CANNON.Vec3(dir.x * imp, dir.y * imp, dir.z * imp);
    const pt3 = new THREE.Vector3(point.x, point.y, point.z);
    if (body.rag) {
      const res = body.rag.hit(body, dmg, impulse, point, this.effects.bloodLevel);
      this.effects.blood(pt3, new THREE.Vector3(n.x, n.y, n.z), quiet ? 0.4 : 1);
      if (!quiet) sfx.hitBody();
      this.onHit?.(res);
    } else {
      if (body.mass > 0) {
        body.wakeUp();
        body.applyImpulse(impulse.scale(2.2), point.vsub(body.position));
      }
      this.effects.sparks(pt3, new THREE.Vector3(n.x, n.y, n.z));
      if (!quiet) sfx.hitWorld();
    }
  }

  startGrab() {
    const eye = this.camera.position;
    const fwd = this.camera.getWorldDirection(new THREE.Vector3());
    const hit = this.cast(eye, fwd, 7);
    if (!hit || hit.body.mass === 0) return;
    const body = hit.body;
    const p = hit.hitPointWorld;
    const local = body.quaternion.inverse().vmult(p.vsub(body.position));
    this.hand.position.copy(p);
    this.holdDist = Math.max(1.2, hit.distance);
    this.joint = new CANNON.PointToPointConstraint(body, local, this.hand, new CANNON.Vec3(), 1600);
    this.world.addConstraint(this.joint);
    this.held = body;
    body.wakeUp();
    if (body.rag) body.rag.grabbed = true;
    sfx.grab();
  }

  release(throwIt) {
    if (!this.joint) return;
    this.world.removeConstraint(this.joint);
    const body = this.held;
    if (body.rag) body.rag.grabbed = false;
    if (throwIt) {
      const fwd = this.camera.getWorldDirection(new THREE.Vector3());
      const targets = body.rag ? body.rag.bodies : [body];
      for (const b of targets) {
        b.velocity.x += fwd.x * 14; b.velocity.y += fwd.y * 14 + 2; b.velocity.z += fwd.z * 14;
      }
      if (body.rag) body.rag.stun = Math.max(body.rag.stun, 2.5);
      sfx.throw();
    }
    this.joint = null;
    this.held = null;
  }

  update(dt, input) {
    // اختيار السلاح
    for (let i = 0; i < WEAPONS.length; i++) if (input.wasPressed('Digit' + (i + 1))) this.select(i);
    if (input.wasPressed('Swap')) this.select(this.current + 1);
    if (input.wasPressed('SwapBack')) this.select(this.current - 1);
    if (input.wheel) {
      if (this.held) this.holdDist = Math.max(1, Math.min(6, this.holdDist - input.wheel * 0.4));
      else this.select(this.current + input.wheel);
    }

    // المسك والرمي
    if (input.wasPressed('Grab') && !this.held) this.startGrab();
    if (input.wasPressed('GrabUp') && this.held) this.release(false);
    if (this.held && input.wasPressed('Fire')) {
      this.release(true);
      input.releaseGrabButton();
      this.cool = 0.3;
    }
    if (this.held) {
      const eye = this.camera.position;
      const fwd = this.camera.getWorldDirection(new THREE.Vector3());
      const tx = eye.x + fwd.x * this.holdDist, ty = eye.y + fwd.y * this.holdDist, tz = eye.z + fwd.z * this.holdDist;
      const inv = 1 / Math.max(dt, 1 / 120);
      this.hand.velocity.set((tx - this.hand.position.x) * inv, (ty - this.hand.position.y) * inv, (tz - this.hand.position.z) * inv);
      this.hand.position.set(tx, ty, tz);
    }

    // إطلاق النار
    this.cool -= dt;
    const w = this.weapon;
    const trigger = w.auto ? input.firing : input.wasPressed('Fire');
    if (!this.held && trigger && this.cool <= 0) this.fire();

    // حركة السلاح
    this.anim = Math.max(0, this.anim - dt * (w.kind === 'melee' ? 2.2 : 9));
    const m = this.models[w.id];
    if (w.kind === 'melee') {
      const s = Math.sin(this.anim * Math.PI);
      m.rotation.set(-s * 1.4, 0, s * 0.3);
      m.position.set(-s * 0.1, s * 0.05, -s * 0.15);
    } else {
      m.rotation.set(this.anim * 0.25, 0, 0);
      m.position.set(0, 0, this.anim * 0.05);
    }
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 80);
  }
}
