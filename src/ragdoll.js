import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GROUP, ALL, MAT, syncMesh } from './physics.js';
import { sfx } from './audio.js';

// الأجزاء اللي ممكن تتقطع، والضرر اللازم
const CUTTABLE = { uArmL: 40, lArmL: 32, uArmR: 40, lArmR: 32, uLegL: 55, lLegL: 45, uLegR: 55, lLegR: 45, head: 85 };
const BONE_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 });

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
  ['chest', 'uArmL', [-0.25, 1.48, 0], Math.PI * 0.92, Math.PI / 4],
  ['uArmL', 'lArmL', [-0.25, 1.18, 0], Math.PI / 3, 0.1],
  ['chest', 'uArmR', [0.25, 1.48, 0], Math.PI * 0.92, Math.PI / 4],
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
const FWD = new CANNON.Vec3(0, 0, 1);
const RIGHT = new CANNON.Vec3(1, 0, 0);
const DOWN = new CANNON.Vec3(0, -1, 0);

// الشخصيات: بتحدد هيعمل إيه لما تنزّل السلاح من عليه
//   coward  = يهرب
//   fighter = ييجي يضربك أو يزقك
//   caller  = ينادي على الباقيين يساعدوه
export const PERSONAS = ['coward', 'fighter', 'caller'];
const tmpV3 = new CANNON.Vec3();
const tmpV4 = new CANNON.Vec3();

const SKIN = 0xd8d2c8;
// شكل مختلف لكل مانيكان (ثابت حسب رقمه علشان يطلع نفس الشكل عند كل اللاعبين)
const SKINS = [0xd8d2c8, 0xc9a27e, 0x8d6748, 0x5e4636, 0xb9bec8, 0xe6c3a5];
const PANTS = [0x2d3445, 0x4a3b2c, 0x2f4a3a, 0x1e2230, 0x5b5f6b, 0x6b2f2f];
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
    // المخ
    this.goal = new CANNON.Vec3(0, 0, 1);
    this.target = new CANNON.Vec3();
    this.threat = new CANNON.Vec3();
    this.speed = 0;
    this.phase = Math.random() * 6;
    this.fear = 0;
    this.think = 1 + Math.random() * 3;
    // السلوك
    this.persona = PERSONAS[index % PERSONAS.length];
    this.gun = null; // مسدس في إيده اليمين
    this.aimAt = null;
    this.shots = 0;
    this.mode = 'calm'; // calm | surrender | flee | attack | call
    this.modeT = 0;
    this.aimed = false; // اللاعب موجّه السلاح عليه دلوقتي (main.js بيحددها كل فريم)
    this.unaimedT = 0;
    this.pose = 'none'; // none | hands | wave | reach
    this.face = new CANNON.Vec3();
    this.facing = false;
    this.lookAt = null;
    this.attackCd = 0;
    this.attacks = 0;
    this.called = false;
    this.jointOf = {};
    this.bleed = 0; // نزيف: صحة في الثانية
    this.stumps = []; // أماكن القطع اللي بتنزف
    this.crippled = false;
    this.voicePitch = 0.85 + Math.random() * 0.35;
    this.lastVoice = -10;
    this.clock = 0;
    this.dripT = 0;
    this.xray = false;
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
    const skin = SKINS[(index * 5 + 2) % SKINS.length];
    const pants = PANTS[(index * 7 + 3) % PANTS.length];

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

      const color = name === 'chest' ? accent : name === 'pelvis' || name.includes('Leg') ? pants : skin;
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

      // عضم بيظهر في رؤية الأشعة
      const bone = new THREE.Mesh(mesh.geometry, BONE_MAT.clone());
      bone.scale.setScalar(name === 'head' ? 0.7 : 0.45);
      bone.renderOrder = 20;
      bone.visible = false;
      mesh.add(bone);

      this.parts[name] = { body, mesh, mat, bone, dmg: 0, cutDmg: 0, severed: false };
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
      this.jointOf[b] = { c, parent: a, pivot: c.pivotA.clone() };
    }
  }

  // ---------- المسدس ----------
  giveGun() {
    if (this.gun) return;
    this.persona = 'fighter';
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a4052, roughness: 0.45, metalness: 0.3 });
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.2, 0.065), metal);
    barrel.position.set(0, -0.21, 0.01);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.1), metal);
    grip.position.set(0, -0.15, -0.05);
    g.add(barrel, grip);
    this.parts.lArmR.mesh.add(g);
    // نص المسلحين مبيستسلموش وهما بيهجموا
    this.gun = { mesh: g, cd: 1, brave: Math.random() < 0.5 };
  }

  removeGun() {
    if (!this.gun) return;
    this.parts.lArmR.mesh.remove(this.gun.mesh);
    this.gun = null;
  }

  muzzle() {
    const b = this.parts.lArmR.body;
    return b.position.vadd(b.quaternion.vmult(new CANNON.Vec3(0, -0.32, 0.01)));
  }

  get standing() {
    if (this.puppet) return this.netStanding;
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
      // الحركة الأفقية: بيقرّب سرعته من السرعة اللي المخ عايزها (صفر = واقف مكانه)
      const walk = this.balance > 0.85 && !this.grabbed ? 1 : 0;
      const vx = this.goal.x * this.speed * walk, vz = this.goal.z * this.speed * walk;
      p.force.x += (vx - p.velocity.x) * 140 * k;
      p.force.z += (vz - p.velocity.z) * 140 * k;
    }
    if (this.balance > 0.6 && !this.grabbed) {
      if (this.speed > 0.05) this.gait(1 / 90);
      else if (this.facing) this.turnTo(this.face.x, this.face.z, ['pelvis', 'chest']);
      if (this.lookAt) {
        const h = this.parts.head.body.position;
        this.turnTo(this.lookAt.x - h.x, this.lookAt.z - h.z, ['head'], 0.6);
      }
      this.applyPose();
    }
  }

  // لف الجسم (أو الراس) ناحية اتجاه أفقي
  turnTo(dx, dz, names, gain = 1) {
    if (!dx && !dz) return;
    const want = Math.atan2(dx, dz);
    for (const n of names) {
      const b = this.parts[n].body;
      const f = b.quaternion.vmult(FWD, tmpV);
      const err = want - Math.atan2(f.x, f.z);
      const e = Math.atan2(Math.sin(err), Math.cos(err));
      b.torque.y += (e * 40 - b.angularVelocity.y * 6) * b.mass * 0.05 * gain;
    }
  }

  // يوجّه محور الجزء المحلي +Y (من الإيد للكتف) ناحية target.
  // الإخماد على الحركة العمودية على المحور بس؛ اللف حوالين المحور نفسه (قصوره الذاتي صغير جداً) بيفجّر الفيزياء
  align(name, target, gain = 1) {
    const b = this.parts[name].body;
    const a = b.quaternion.vmult(UP, tmpV);
    const axis = a.cross(target, tmpV2);
    const I = Math.max(b.inertia.x, b.inertia.z);
    const kp = 320 * I * gain, kd = Math.min(26 * gain, 70) * I;
    const w = b.angularVelocity;
    const along = w.x * a.x + w.y * a.y + w.z * a.z;
    const px = w.x - a.x * along, py = w.y - a.y * along, pz = w.z - a.z * along;
    b.torque.x += axis.x * kp - px * kd;
    b.torque.y += axis.y * kp - py * kd;
    b.torque.z += axis.z * kp - pz * kd;
  }

  applyPose() {
    if (this.pose === 'none') return;
    const chest = this.parts.chest.body;
    const right = chest.quaternion.vmult(RIGHT, tmpV3);
    const fwd = chest.quaternion.vmult(FWD, tmpV4);
    const t = new CANNON.Vec3();
    const set = (x, y, z) => { t.set(x, y, z); t.normalize(); return t; };
    if (this.pose === 'hands') {
      // الإيدين لفوق (بتطلع من على الجنب علشان الحركة تبقى طبيعية)
      this.align('uArmL', set(DOWN.x - right.x * 0.3, DOWN.y, DOWN.z - right.z * 0.3), 9);
      this.align('lArmL', set(-right.x * 0.15, -1, -right.z * 0.15), 5);
      this.align('uArmR', set(DOWN.x + right.x * 0.3, DOWN.y, DOWN.z + right.z * 0.3), 9);
      this.align('lArmR', set(right.x * 0.15, -1, right.z * 0.15), 5);
    } else if (this.pose === 'wave') {
      // إيد يمين بتشاور فوق راسه
      const w = 0.5 + 0.45 * Math.sin(this.modeT * 9);
      this.align('uArmR', set(right.x * (0.4 + w * 0.6), -1, right.z * (0.4 + w * 0.6)), 9);
      this.align('lArmR', set(right.x * w, -1, right.z * w), 5);
    } else if (this.pose === 'aim' && this.aimAt) {
      // الإيد اليمين ممدودة ناحية الهدف
      const s = this.parts.uArmR.body.position;
      const d = set(s.x - this.aimAt.x, s.y - this.aimAt.y, s.z - this.aimAt.z);
      this.align('uArmR', d, 9);
      this.align('lArmR', d, 6);
    } else if (this.pose === 'reach') {
      // الإيدين لقدام (هجوم)
      this.align('uArmL', set(-fwd.x, 0.15, -fwd.z), 5);
      this.align('lArmL', set(-fwd.x, 0.1, -fwd.z), 3);
      this.align('uArmR', set(-fwd.x, 0.15, -fwd.z), 5);
      this.align('lArmR', set(-fwd.x, 0.1, -fwd.z), 3);
    }
  }

  // مشية: يلف ناحية اتجاهه ويحرك رجليه وإيديه
  gait(dt) {
    const g = this.goal;
    const s = this.speed;
    this.phase += dt * (3 + s * 2.6);
    const sw = Math.sin(this.phase);
    // اللف ناحية الاتجاه (الوش ناحية +z المحلي)
    for (const n of ['pelvis', 'chest']) {
      const b = this.parts[n].body;
      const f = b.quaternion.vmult(FWD, tmpV);
      const err = Math.atan2(g.x, g.z) - Math.atan2(f.x, f.z);
      const e = Math.atan2(Math.sin(err), Math.cos(err));
      b.torque.y += (e * 40 - b.angularVelocity.y * 6) * b.mass * 0.05;
    }
    // الرجلين والإيدين بيتمرجحوا حوالين محور الجنب
    const side = this.parts.pelvis.body.quaternion.vmult(RIGHT, tmpV2);
    const amp = Math.min(1, 0.45 + s * 0.25);
    const swing = (n, dir, gain) => {
      const b = this.parts[n].body;
      const tq = dir * sw * amp * gain;
      b.torque.x += side.x * tq; b.torque.y += side.y * tq; b.torque.z += side.z * tq;
    };
    swing('uLegL', 1, 22); swing('uLegR', -1, 22);
    swing('lLegL', -0.5, 6); swing('lLegR', 0.5, 6);
    swing('uArmL', -1, 3 + s); swing('uArmR', 1, 3 + s);
  }

  setMode(m) {
    if (this.mode === m) return;
    if (m === 'surrender') this.say('gasp');
    else if (m === 'flee' && Math.random() < 0.6) this.say('scream');
    this.mode = m;
    this.modeT = 0;
    this.unaimedT = 0;
    this.attacks = 0;
    this.called = false;
    this.think = 0;
  }

  // صوت ضرب نار أو خطر قريب
  scare(from, amount = 5) {
    if (!this.alive || this.mode === 'attack') return;
    if (this.mode === 'surrender' && this.aimed) return; // رافع إيده ومتثبت
    this.threat.set(from.x, 0, from.z);
    if (this.persona === 'fighter' && Math.random() < 0.4) { this.setMode('attack'); return; }
    this.fear = Math.max(this.fear, amount);
    this.setMode('flee');
  }

  // ردة الفعل لما اللاعب ينزّل السلاح أو يبص بعيد
  react(ctx) {
    this.threat.set(ctx.player.x, 0, ctx.player.z);
    if (this.persona === 'fighter') this.setMode('attack');
    else if (this.persona === 'caller') this.setMode('call');
    else { this.fear = 6; this.setMode('flee'); }
  }

  // نداء من حد تاني بيطلب مساعدة
  hearCall(from, ctx) {
    if (!this.alive || this.mode === 'surrender' || this.mode === 'attack') return;
    if (this.persona === 'fighter' || (this.persona === 'caller' && Math.random() < 0.5)) this.setMode('attack');
    else { this.threat.set(ctx.player.x, 0, ctx.player.z); this.fear = 6; this.setMode('flee'); }
  }

  // المخ: بيقرر يعمل إيه كل فريم
  brain(dt, arena, ctx) {
    this.pose = 'none';
    this.facing = false;
    this.lookAt = null;
    if (!this.alive) { this.speed = 0; return; }
    const p = this.parts.pelvis.body.position;
    this.modeT += dt;
    this.attackCd -= dt;
    this.fear = Math.max(0, this.fear - dt);
    this.think -= dt;
    const pl = ctx ? ctx.player : null;
    const dx = pl ? pl.x - p.x : 0, dz = pl ? pl.z - p.z : 0;
    const dist = Math.hypot(dx, dz);
    const lookPlayer = () => { if (pl) this.lookAt = pl.head; };
    const facePlayer = () => { if (pl) { this.face.set(dx, 0, dz); this.facing = true; } };

    // السلاح متوجه عليه: يرفع إيده (إلا لو بيهجم وقرب منك خلاص)
    if (ctx && ctx.armed && this.aimed && dist < 25 && this.balance > 0.6 &&
        this.mode !== 'surrender' && !(this.mode === 'attack' && dist < 2.2) &&
        !(this.gun && this.gun.brave && this.mode === 'attack')) {
      this.setMode('surrender');
    }

    switch (this.mode) {
      case 'surrender': {
        this.speed = 0;
        this.pose = 'hands';
        facePlayer();
        lookPlayer();
        const covered = ctx && ctx.armed && this.aimed;
        this.unaimedT = covered ? 0 : this.unaimedT + dt;
        if (this.unaimedT > 0.9 && ctx) this.react(ctx);
        return;
      }
      case 'attack': {
        if (!pl) { this.setMode('calm'); return; }
        if (this.gun) {
          // بالمسدس: بيقف على مسافة ويصوّب ويضرب
          const want = dist > 11 ? 1 : dist < 4 ? -1 : 0;
          this.goal.set(want * dx / (dist || 1), 0, want * dz / (dist || 1));
          this.speed = want > 0 ? 3.2 : want < 0 ? 2 : 0;
          facePlayer();
          lookPlayer();
          this.pose = 'aim';
          this.aimAt = pl.head;
          this.gun.cd -= dt;
          if (this.gun.cd <= 0 && this.balance > 0.8 && this.modeT > 0.7 && dist < 26) {
            // بيضرب بس لو إيده متوجهة فعلاً
            const a = this.parts.lArmR.body.quaternion.vmult(DOWN);
            const m = this.muzzle();
            const tx = pl.head.x - m.x, ty = pl.head.y - 0.35 - m.y, tz = pl.head.z - m.z;
            const tl = Math.hypot(tx, ty, tz) || 1;
            if ((a.x * tx + a.y * ty + a.z * tz) / tl > 0.75) {
              ctx.onShoot?.(this, m);
              this.gun.cd = 0.7 + Math.random() * 0.7;
              this.shots++;
            }
          }
          if (this.modeT > 22) this.setMode('calm');
          return;
        }
        this.goal.set(dx / (dist || 1), 0, dz / (dist || 1));
        this.speed = dist > 1.3 ? 3.6 : 0;
        facePlayer();
        lookPlayer();
        if (dist < 3) this.pose = 'reach';
        if (dist < 1.35 && this.attackCd <= 0 && this.balance > 0.8) {
          const type = Math.random() < 0.45 ? 'push' : 'punch';
          ctx.onAttack?.(this, type, dx / (dist || 1), dz / (dist || 1));
          this.attackCd = 1.3;
          this.attacks++;
        }
        if (this.attacks >= 3 || this.modeT > 14) {
          if (Math.random() < 0.5) { this.fear = 5; this.threat.set(pl.x, 0, pl.z); this.setMode('flee'); } else this.setMode('calm');
        }
        return;
      }
      case 'call': {
        this.speed = 0;
        this.pose = 'wave';
        lookPlayer();
        if (!this.called && this.modeT > 0.25 && ctx) {
          this.called = true;
          ctx.onCall?.(this);
        }
        if (this.modeT > 2.6) { this.fear = 6; this.setMode('flee'); }
        return;
      }
      case 'flee': {
        if (this.fear <= 0) { this.setMode('calm'); break; }
        let fx = p.x - this.threat.x, fz = p.z - this.threat.z;
        const lim = arena - 2;
        if (Math.abs(p.x) > lim) fx = -Math.sign(p.x) * 2 + fz * 0.3;
        if (Math.abs(p.z) > lim) fz = -Math.sign(p.z) * 2 + fx * 0.3;
        const l = Math.hypot(fx, fz) || 1;
        this.goal.set(fx / l, 0, fz / l);
        this.speed = 3.2;
        return;
      }
    }

    // calm: يتمشى أو يقف، واللي قريب بيبص على اللاعب
    if (this.think <= 0) {
      if (Math.random() < 0.45) {
        this.speed = 0;
        this.think = 2 + Math.random() * 4;
      } else {
        this.target.set((Math.random() * 2 - 1) * (arena - 3), 0, (Math.random() * 2 - 1) * (arena - 3));
        this.speed = 0.9 + Math.random() * 0.6;
        this.think = 4 + Math.random() * 5;
      }
    }
    if (pl && dist < 9) {
      lookPlayer();
      if (this.speed === 0 && dist < 6) facePlayer();
    }
    if (this.speed > 0) {
      const tx = this.target.x - p.x, tz = this.target.z - p.z;
      const l = Math.hypot(tx, tz);
      if (l < 0.6) { this.speed = 0; this.think = 1.5 + Math.random() * 3; return; }
      this.goal.set(tx / l, 0, tz / l);
    }
  }

  // ضربة: الجزء اللي اتضرب، الضرر، الدفعة (Vec3)، نقطة الإصابة
  hit(body, damage, impulse, point, bloodLevel, opts = {}) {
    const part = this.parts[body.part];
    const real = damage * body.dmgMul;
    const wasAlive = this.alive;
    this.health -= real;
    if (opts.bleed && bloodLevel !== 'off') { this.bleed = Math.min(14, this.bleed + opts.bleed); part.wound = true; }
    if (opts.cut && bloodLevel !== 'off' && CUTTABLE[body.part] && !part.severed) {
      part.cutDmg += real;
      if (part.cutDmg >= CUTTABLE[body.part] && (body.part !== 'head' || bloodLevel === 'full')) this.sever(body.part);
    }
    part.dmg = Math.min(1, part.dmg + real / 70);
    if (bloodLevel !== 'off') part.mat.color.copy(part.mesh.userData.base).lerp(BRUISE, part.dmg * (bloodLevel === 'full' ? 0.85 : 0.45));
    body.applyImpulse(impulse, point.vsub(body.position));
    const push = impulse.length();
    this.stun = Math.max(this.stun, Math.min(4, 0.5 + push * 0.12 + real * 0.02));
    if (this.health <= 0 && this.alive) this.die();
    if (wasAlive) this.say(!this.alive ? 'groan' : real > 22 ? 'scream' : 'hurt');
    if (!this.alive) { /* مات */ } else if (this.mode !== 'attack') {
      // المقاتل ساعات بيرد الضربة، والباقيين بيهربوا
      if (this.persona === 'fighter' && Math.random() < 0.5) this.setMode('attack');
      else { this.fear = Math.max(this.fear, 6); this.setMode('flee'); }
    }
    return { killed: wasAlive && !this.alive, damage: real };
  }

  // صوت بالمسافة اللي بين المرات
  say(kind) {
    if (this.clock - this.lastVoice < 0.45) return;
    this.lastVoice = this.clock;
    sfx.voice(kind, this.voicePitch);
  }

  // قطع جزء: بيتفك من الجسم، ومكان القطع بينزف
  sever(name) {
    const j = this.jointOf[name];
    const part = this.parts[name];
    if (!j || part.severed) return;
    this.world.removeConstraint(j.c);
    part.severed = true;
    this.stumps.push({ body: this.parts[j.parent].body, pivot: j.pivot, t: 5 });
    this.bleed = Math.min(14, this.bleed + 5);
    if (name === 'head') { this.health = 0; this.die(); return; }
    if (name.includes('Leg')) { this.crippled = true; this.health -= 25; }
    else this.health -= 12;
    if (this.health <= 0) this.die();
  }

  // ضمادة: توقف النزيف وترجّع شوية صحة
  bandage() {
    if (!this.alive) return false;
    this.bleed = 0;
    for (const s of this.stumps) s.t = 0;
    this.health = Math.min(100, this.health + 30);
    for (const n in this.parts) this.parts[n].wound = false;
    return true;
  }

  colorBones() {
    if (!this.xray) return;
    const k = Math.max(0, Math.min(1, this.health / 100));
    for (const n in this.parts) {
      const p = this.parts[n];
      p.bone.material.color.setRGB(1 - k * 0.6, 0.35 + k * 0.6, 0.4 + k * 0.4);
      if (p.wound || p.severed) p.bone.material.color.setRGB(1, 0.2 + 0.2 * Math.sin(this.clock * 10), 0.2);
    }
  }

  // ---------- اللعب الجماعي ----------
  // نسخة عند الضيف: من غير فيزيا ولا مخ، بتتحرك على حسب اللي المضيف بيبعته
  puppetize() {
    this.puppet = true;
    for (const c of this.constraints) this.world.removeConstraint(c);
    for (const b of this.bodies) {
      b.type = CANNON.Body.KINEMATIC;
      b.mass = 0;
      b.updateMassProperties();
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
      b.puppet = true;
    }
  }

  // flags: 1 عايش، 2 واقف، والباقي جرح/قطع لكل جزء
  netFlags() {
    let f = (this.alive ? 1 : 0) | (this.standing ? 2 : 0);
    let i = 0;
    for (const n in this.parts) { if (this.parts[n].wound || this.parts[n].severed) f |= 4 << i; i++; }
    if (this.gun) f |= 1 << 14;
    return f;
  }

  applyNet(health, flags) {
    this.health = health;
    this.alive = !!(flags & 1);
    this.netStanding = !!(flags & 2);
    let i = 0;
    for (const n in this.parts) { this.parts[n].wound = !!(flags & (4 << i)); i++; }
    if (flags & (1 << 14)) this.giveGun(); else this.removeGun();
  }

  puppetUpdate(dt, buf, off) {
    this.clock += dt;
    const k = buf ? 1 - Math.exp(-dt * 18) : 0;
    const q = this._q || (this._q = new CANNON.Quaternion());
    for (const n in this.parts) {
      const b = this.parts[n].body;
      if (buf) {
        if (this.fresh) { b.position.set(buf[off], buf[off + 1], buf[off + 2]); b.quaternion.set(buf[off + 3], buf[off + 4], buf[off + 5], buf[off + 6]); }
        else {
          b.position.x += (buf[off] - b.position.x) * k;
          b.position.y += (buf[off + 1] - b.position.y) * k;
          b.position.z += (buf[off + 2] - b.position.z) * k;
          q.set(buf[off + 3], buf[off + 4], buf[off + 5], buf[off + 6]);
          b.quaternion.slerp(q, k, b.quaternion);
        }
        off += 7;
      }
      syncMesh(this.parts[n].mesh, b);
    }
    this.fresh = false;
    this.colorBones();
  }

  setXray(on) {
    this.xray = on;
    for (const n in this.parts) {
      const p = this.parts[n];
      p.mat.transparent = on;
      p.mat.opacity = on ? 0.16 : 1;
      p.mat.depthWrite = !on;
      p.mat.needsUpdate = true;
      p.bone.visible = on;
    }
  }

  die() {
    this.alive = false;
    this.balance = 0;
    this.speed = 0;
    for (const b of this.bodies) b.allowSleep = true;
  }

  update(dt, arena = 18, ctx = null) {
    this.clock += dt;
    if (this.crippled && this.alive) { this.stun = Math.max(this.stun, 0.5); }
    this.brain(dt, arena, ctx);
    // بيوقّع المسدس لو استسلم أو مات أو اتشال أو إيده اتقطعت
    if (this.gun && ctx && (!this.alive || this.mode === 'surrender' || this.grabbed || this.parts.lArmR.severed || this.parts.uArmR.severed)) {
      const m = this.muzzle();
      this.removeGun();
      ctx.onDrop?.(this, m);
    }
    // النزيف
    if (this.bleed > 0 && this.alive) {
      this.health -= this.bleed * dt;
      this.bleed = Math.max(0, this.bleed - dt * 0.15);
      if (this.health <= 0) { this.die(); this.say('groan'); }
    }
    const fx = ctx && ctx.effects;
    if (fx && fx.bloodLevel !== 'off') {
      this.dripT -= dt;
      if (this.bleed > 0.2 && this.dripT <= 0) {
        this.dripT = Math.max(0.05, 0.5 / this.bleed);
        const wounded = Object.values(this.parts).filter((p) => p.wound);
        const p = (wounded.length ? wounded[Math.floor(Math.random() * wounded.length)] : this.parts.chest).body.position;
        fx.drip(p.x, p.y, p.z);
      }
      for (const s of this.stumps) {
        if (s.t <= 0) continue;
        s.t -= dt;
        if (Math.random() < 0.6) {
          const w = s.body.position.vadd(s.body.quaternion.vmult(s.pivot));
          const d = s.body.quaternion.vmult(s.pivot);
          fx.spurt(w.x, w.y, w.z, d.x, d.y, d.z, Math.min(1, s.t / 3) * (this.alive ? 1 : 0.4));
        }
      }
    }
    this.colorBones();
    if (this.alive) {
      if (this.grabbed) this.stun = Math.max(this.stun, 0.8);
      if (this.stun > 0) {
        this.stun -= dt;
        this.balance = Math.max(0, this.balance - dt * 10);
      } else {
        // بيقوم تاني بالراحة (إلا لو رجله اتقطعت)
        if (!this.crippled) this.balance = Math.min(1, this.balance + dt * 0.7);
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
