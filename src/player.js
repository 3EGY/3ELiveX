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
    this.reset();
  }

  reset() {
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

    const accel = this.grounded ? 14 : 3;
    const v = this.body.velocity;
    const a = Math.min(1, accel * dt);
    v.x += (tx - v.x) * a;
    v.z += (tz - v.z) * a;
    if (this.grounded && input.wasPressed('Space')) v.y = JUMP;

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
    this.camera.position.set(p.x, p.y + EYE, p.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  get eye() {
    return this.camera.position;
  }

  forward(target = new THREE.Vector3()) {
    return this.camera.getWorldDirection(target);
  }
}
