import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP, ALL, MAT } from './physics.js';

const R = 0.32;
const EYE = 1.32; // فوق مركز الكورة السفلية
const WALK = 4.6;
const RUN = 7.8;
const JUMP = 5.2;

export class Player {
  constructor(world, camera) {
    this.world = world;
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0;
    this.sens = 1;
    this.body = new CANNON.Body({
      mass: 75,
      material: MAT.player,
      fixedRotation: true,
      linearDamping: 0,
      allowSleep: false,
      collisionFilterGroup: GROUP.PLAYER,
      collisionFilterMask: ALL,
    });
    // شكل كبسولة من 3 كور
    for (const y of [0, 0.55, 1.1]) this.body.addShape(new CANNON.Sphere(R), new CANNON.Vec3(0, y, 0));
    world.addBody(this.body);
    this.ray = new CANNON.RaycastResult();
    this.grounded = false;
    this.vrYaw = null;
    this.rig = null;
    this.hp = 100;
    this.dead = false;
    this.deathT = 0;
    this.shieldT = 0; // حماية بعد الرجوع
    this.downT = 0; // وقت الوقوع على الأرض
    this.down = 0; // 0 واقف، 1 على الأرض (للكاميرا)
    this.shake = 0;
    this.reset();
  }

  // ضرر على اللاعب. بيرجع false لو محمي أو ميت
  hurt(amount) {
    if (this.dead || this.shieldT > 0) return false;
    this.hp -= amount;
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      this.deathT = 0;
      this.deathPos = { x: this.body.position.x, y: this.body.position.y, z: this.body.position.z };
      this.onDeath?.();
    }
    return true;
  }

  heal(amount) {
    if (this.dead) return;
    this.hp = Math.min(100, this.hp + amount);
  }

  respawn() {
    this.reset();
    this.hp = 100;
    this.dead = false;
    this.shieldT = 3;
    this.onRespawn?.();
  }

  // ضربة من مانيكان: punch = لكمة، push = زقة توقعك على الأرض
  knock(dx, dz, type) {
    const v = this.body.velocity;
    if (type === 'push') {
      v.x += dx * 6; v.z += dz * 6; v.y += 2.5;
      this.downT = 2.2;
      this.shake = 0.5;
    } else {
      v.x += dx * 3; v.z += dz * 3;
      this.shake = 0.35;
      this.pitch += 0.12;
      this.yaw += (Math.random() - 0.5) * 0.3;
    }
  }

  reset() {
    this.downT = 0;
    this.down = 0;
    this.shake = 0;
    this.body.position.set(0, R + 0.05, 11);
    this.body.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = -0.05;
  }

  update(dt, input) {
    if (this.vrYaw !== null) {
      // في الـ VR الراس هي اللي بتحدد الاتجاه
      this.yaw = this.vrYaw;
    } else {
      const s = 0.0022 * this.sens;
      this.yaw -= input.look.x * s;
      this.pitch -= input.look.y * s;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
    }

    // الاتجاه المطلوب
    let f = 0, r = 0;
    const k = input.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) r += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1;
    f -= input.moveY;
    r += input.moveX;
    const mag = Math.hypot(f, r);
    if (mag > 1) { f /= mag; r /= mag; }
    const running = k.has('ShiftLeft') || k.has('ShiftRight') || input.run || input.vr.run || Math.hypot(input.moveX, input.moveY) > 0.92;
    const speed = running ? RUN : WALK;

    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const tx = (-sy * f + cy * r) * speed;
    const tz = (-cy * f - sy * r) * speed;

    // فحص الأرض
    const p = this.body.position;
    this.ray.reset();
    this.world.raycastClosest(
      new CANNON.Vec3(p.x, p.y, p.z),
      new CANNON.Vec3(p.x, p.y - R - 0.12, p.z),
      { collisionFilterMask: ALL & ~GROUP.PLAYER, skipBackfaces: true },
      this.ray,
    );
    this.grounded = this.ray.hasHit;

    const v = this.body.velocity;
    this.shake = Math.max(0, this.shake - dt);
    this.shieldT = Math.max(0, this.shieldT - dt);
    if (this.dead) {
      // كاميرا الموت: بتلف فوق مكانك، وبعدين ترجع
      this.deathT += dt;
      const f = Math.max(0, 1 - dt * 3);
      if (this.grounded) { v.x *= f; v.z *= f; }
      if (this.deathT > 4) this.respawn();
      return;
    }
    if (this.downT > 0) {
      // واقع على الأرض: مفيش تحكم، وبيتزحلق لحد ما يقف
      this.downT -= dt;
      this.down = Math.min(1, this.down + dt * 5);
      const f = Math.max(0, 1 - dt * 4);
      if (this.grounded) { v.x *= f; v.z *= f; }
    } else {
      this.down = Math.max(0, this.down - dt * 1.6);
      const accel = this.grounded ? 14 : 3;
      const a = Math.min(1, accel * dt) * (1 - this.down);
      v.x += (tx - v.x) * a;
      v.z += (tz - v.z) * a;
      if (this.grounded && this.down < 0.05 && input.wasPressed('Space')) v.y = JUMP;
    }

    if (p.y < -10) this.reset();
  }

  // بتتنادى بعد خطوة الفيزياء
  syncCamera() {
    const p = this.body.position;
    if (this.vrYaw !== null && this.rig) {
      // الـ VR: بنحرك الـ rig (الرجلين)، والنظارة بتحرك الكاميرا جواه
      this.rig.position.set(p.x, p.y - R, p.z);
      return;
    }
    if (this.dead && this.deathPos) {
      const a = this.yaw + this.deathT * 0.5;
      const r = 2 + this.deathT * 0.6;
      const h = 1.2 + this.deathT * 0.7;
      const c = this.deathPos;
      this.camera.position.set(c.x + Math.sin(a) * r, c.y + h, c.z + Math.cos(a) * r);
      this.camera.lookAt(c.x, c.y, c.z);
      return;
    }
    const d = this.down * this.down * (3 - 2 * this.down);
    const sh = this.shake * 0.08;
    this.camera.position.set(
      p.x + (Math.random() - 0.5) * sh,
      p.y + EYE - d * 1.05 + (Math.random() - 0.5) * sh,
      p.z + (Math.random() - 0.5) * sh,
    );
    this.camera.rotation.set(this.pitch + d * 0.5, this.yaw, d * 0.9, 'YXZ');
  }

  get eye() {
    return this.camera.position;
  }

  forward(target = new THREE.Vector3()) {
    return this.camera.getWorldDirection(target);
  }
}
