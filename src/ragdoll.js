import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GROUP, ALL, MAT, syncMesh } from './physics.js';

// أجزاء الجسم: الاسم، الشكل، النص-مقاس، المركز وهو واقف (الرجلين على y=0)، الكتلة، معامل الضرر
const PARTS = [
  ['pelvis', 'box', [0.16, 0.1, 0.1], [0, 1.0, 0], 10, 1],
  ['chest', 'box', [0.18, 0.2, 0.11], [0, 1.3, 0], 15, 1.1],
  ['head', 'sphere', [0.12], [0, 1.63, 0], 5, 3],
  ['uArmL', 'box', [0.05, 0.15, 0.05], [-0.25, 1.33, 0], 2.5, 0.6],
  ['lArmL', 'box', [0.045, 0.14, 0.045], [-0.25, 1.04, 0], 2, 0.5],
  ['uArmR', 'box', [0.05, 0.15, 0.05], [0.25, 1.33, 0], 2.5, 0.6],
  ['lArmR', 'box', [0.045, 0.14, 0.045], [0.25, 1.04, 0], 2, 0.5],
  ['uLegL', 'box', [0.07, 0.21, 0.07], [-0.09, 0.69, 0], 7, 0.7],
  ['lLegL', 'box', [0.06, 0.22, 0.06], [-0.09, 0.25, 0], 5, 0.6],
  ['uLegR', 'box', [0.07, 0.21, 0.07], [0.09, 0.69, 0], 7, 0.7],
  ['lLegR', 'box', [0.06, 0.22, 0.06], [0.09, 0.25, 0], 5, 0.6],
];

// المفاصل: جزء أ، جزء ب، نقطة المفصل وهو واقف، زاوية الميل، زاوية اللف
const JOINTS = [
  ['pelvis', 'chest', [0, 1.1, 0], Math.PI / 6, Math.PI / 8],
  ['chest', 'head', [0, 1.5, 0], Math.PI / 5, Math.PI / 4],
  ['chest', 'uArmL', [-0.25, 1.48, 0], Math.PI / 2, Math.PI / 4],
  ['uArmL', 'lArmL', [-0.25, 1.18, 0], Math.PI / 3, 0.1],
  ['chest', 'uArmR', [0.25, 1.48, 0], Math.PI / 2, Math.PI / 4],
  ['uArmR', 'lArmR', [0.25, 1.18, 0], Math.PI / 3, 0.1],
  ['pelvis', 'uLegL', [-0.09, 0.9, 0], Math.PI / 4, 0.3],
  ['uLegL', 'lLegL', [-0.09, 0.47, 0], Math.PI / 4, 0.05],
  ['pelvis', 'uLegR', [0.09, 0.9, 0], Math.PI / 4, 0.3],
  ['uLegR', 'lLegR', [0.09, 0.47, 0], Math.PI / 4, 0.05],
];

// الأجزاء اللي نظام التوازن بيحاول يخليها واقفة (الإيدين سايبة)
const UPRIGHT = ['pelvis', 'chest', 'head', 'uLegL', 'lLegL', 'uLegR', 'lLegR'];
const STAND_H = 1.0;
const TOTAL_MASS = PARTS.reduce((s, p) => s + p[4], 0);
const UP = new CANNON.Vec3(0, 1, 0);

const SKIN = 0xd8d2c8;
const ACCENTS = [0xff7a1a, 0x20c7b5, 0x6c8cff, 0xffc93c, 0xe0457b, 0x7bd66c, 0xb07cff, 0x48b9ff, 0xff9d7a, 0xa0a8c0];
const BRUISE = new THREE.Color(0x7a1010);

const geoCache = new Map();
function geometryFor(type, size) {
  const key = type + size.join(',');
  if (!geoCache.has(key)) {
    geoCache.set(key, type === 'sphere'
      ? new THREE.SphereGeometry(size[0], 20, 14)
      : new RoundedBoxGeometry(size[0] * 2, size[1] * 2, size[2] * 2, 3, Math.min(...size) * 0.6));
  }
  return geoCache.get(key);
}

const tmpV = new CANNON.Vec3();
const tmpV2 = new CANNON.Vec3();

export class Ragdoll {
  constructor(world, scene, x, z, yaw, index) {
    this.world = world;
    this.scene = scene;
    this.index = index;
    this.bit = 1 << (GROUP.RAG_FIRST_BIT + index);
    this.health = 100;
    this.alive = true;
    this.stun = 0;
    this.balance = 1;
    this.grabbed = false;
    this.parts = {};
    this.bodies = [];
    this.constraints = [];
    this.meshes = [];

    const q = new CANNON.Quaternion();
    q.setFromEuler(0, yaw, 0);
    const qInv = q.inverse();
    const origin = new CANNON.Vec3(x, 0, z);
    const toWorld = (p) => origin.vadd(q.vmult(new CANNON.Vec3(...p)));
    const accent = ACCENTS[index % ACCENTS.length];

    for (const [name, type, size, center, mass, dmgMul] of PARTS) {
      const shape = type === 'sphere'
        ? new CANNON.Sphere(size[0])
        : new CANNON.Box(new CANNON.Vec3(...size));
      const body = new CANNON.Body({
        mass,
        material: MAT.def,
        collisionFilterGroup: this.bit,
        collisionFilterMask: ALL & ~this.bit,
        linearDamping: 0.05,
        angularDamping: 0.3,
        allowSleep: false,
      });
      body.addShape(shape);
      body.position.copy(toWorld(center));
      body.quaternion.copy(q);
      body.rag = this;
      body.part = name;
      body.dmgMul = dmgMul;
      world.addBody(body);

      const color = name === 'chest' ? accent : SKIN;
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55 });
      const mesh = new THREE.Mesh(geometryFor(type, size), mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.base = new THREE.Color(color);
      scene.add(mesh);

      // ملامح بسيطة للوش علشان تعرف هو باصص فين
      if (name === 'head') {
        const visor = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 0.045, 0.04),
          new THREE.MeshStandardMaterial({ color: 0x141824, roughness: 0.2, metalness: 0.5 }),
        );
        visor.position.set(0, 0.02, 0.105);
        mesh.add(visor);
      }

      this.parts[name] = { body, mesh, mat, dmg: 0 };
      this.bodies.push(body);
      this.meshes.push(mesh);
    }

    for (const [a, b, pivot, angle, twist] of JOINTS) {
      const A = this.parts[a].body;
      const B = this.parts[b].body;
      const pw = toWorld(pivot);
      const c = new CANNON.ConeTwistConstraint(A, B, {
        pivotA: qInv.vmult(pw.vsub(A.position)),
        pivotB: qInv.vmult(pw.vsub(B.position)),
        axisA: new CANNON.Vec3(0, 1, 0),
        axisB: new CANNON.Vec3(0, 1, 0),
        angle,
        twistAngle: twist,
        collideConnected: false,
      });
      world.addConstraint(c);
      this.constraints.push(c);
    }
  }

  get standing() {
    return this.alive && this.balance > 0.6;
  }

  // بتتنادى قبل كل خطوة فيزياء: قوى التوازن اللي بتخليه واقف
  applyBalance() {
    const k = this.balance;
    if (k < 0.01) return;
    for (const name of UPRIGHT) {
      const b = this.parts[name].body;
      const up = b.quaternion.vmult(UP, tmpV);
      const axis = up.cross(UP, tmpV2); // اتجاه اللف المطلوب
      const I = (b.inertia.x + b.inertia.y + b.inertia.z) / 3;
      const kp = 260 * I * k;
      const kd = 30 * I * k;
      b.torque.x += axis.x * kp - b.angularVelocity.x * kd;
      b.torque.y += axis.y * kp - b.angularVelocity.y * kd;
      b.torque.z += axis.z * kp - b.angularVelocity.z * kd;
    }
    const p = this.parts.pelvis.body;
    if (p.position.y < STAND_H + 0.35) {
      const lift = TOTAL_MASS * 9.82 * 0.92 + (STAND_H - p.position.y) * 900 - p.velocity.y * 120;
      p.force.y += Math.max(0, lift) * k;
      // يقاوم الانزلاق وهو واقف
      p.force.x -= p.velocity.x * 140 * k;
      p.force.z -= p.velocity.z * 140 * k;
    }
  }

  // ضربة: الجزء اللي اتضرب، الضرر، الدفعة (Vec3)، نقطة الإصابة
  hit(body, damage, impulse, point, bloodLevel) {
    const part = this.parts[body.part];
    const real = damage * body.dmgMul;
    const wasAlive = this.alive;
    this.health -= real;
    part.dmg = Math.min(1, part.dmg + real / 70);
    if (bloodLevel !== 'off') part.mat.color.copy(part.mesh.userData.base).lerp(BRUISE, part.dmg * (bloodLevel === 'full' ? 0.85 : 0.45));
    body.applyImpulse(impulse, point.vsub(body.position));
    const push = impulse.length();
    this.stun = Math.max(this.stun, Math.min(4, 0.5 + push * 0.12 + real * 0.02));
    if (this.health <= 0 && this.alive) this.die();
    return { killed: wasAlive && !this.alive, damage: real };
  }

  die() {
    this.alive = false;
    this.balance = 0;
    for (const b of this.bodies) b.allowSleep = true;
  }

  update(dt) {
    if (this.alive) {
      if (this.grabbed) this.stun = Math.max(this.stun, 0.8);
      if (this.stun > 0) {
        this.stun -= dt;
        this.balance = Math.max(0, this.balance - dt * 10);
      } else {
        // بيقوم تاني بالراحة
        this.balance = Math.min(1, this.balance + dt * 0.7);
      }
      // لو وقع من بره الساحة
      if (this.parts.pelvis.body.position.y < -5) this.die();
    }
    for (const name in this.parts) syncMesh(this.parts[name].mesh, this.parts[name].body);
  }

  dispose() {
    for (const c of this.constraints) this.world.removeConstraint(c);
    for (const b of this.bodies) this.world.removeBody(b);
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.material.dispose();
    }
  }
}
