import * as THREE from 'three';

const MAX_P = 600;
const MAX_DECALS = 160;
const MAX_TRACERS = 24;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.bloodLevel = 'low';

    // جزيئات (دم وشرار) في InstancedMesh واحد
    this.pGeo = new THREE.IcosahedronGeometry(1, 0);
    this.pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.pMesh = new THREE.InstancedMesh(this.pGeo, this.pMat, MAX_P);
    this.pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.pMesh.setColorAt(0, new THREE.Color());
    this.pMesh.frustumCulled = false;
    scene.add(this.pMesh);
    this.ps = [];
    for (let i = 0; i < MAX_P; i++) this.ps.push({ life: 0, pos: new THREE.Vector3(), vel: new THREE.Vector3(), size: 0, blood: false });
    this.pNext = 0;

    // بقع على الأرض
    this.decalGeo = new THREE.CircleGeometry(1, 14);
    this.decalMat = new THREE.MeshBasicMaterial({ color: 0x5a0a0a, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.decals = [];
    this.scorchMat = new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });

    // خطوط الطلقات
    this.tracers = [];
    const tMat = new THREE.LineBasicMaterial({ color: 0xffd28a, transparent: true });
    for (let i = 0; i < MAX_TRACERS; i++) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const l = new THREE.Line(g, tMat.clone());
      l.visible = false;
      l.frustumCulled = false;
      scene.add(l);
      this.tracers.push({ line: l, life: 0 });
    }
    this.tNext = 0;

    this.m = new THREE.Matrix4();
    this.c = new THREE.Color();
    this.q = new THREE.Quaternion();
    this.s = new THREE.Vector3();
  }

  spawn(pos, vel, size, color, life, blood) {
    const idx = this.pNext;
    const p = this.ps[idx];
    this.pNext = (idx + 1) % MAX_P;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.size = size;
    p.life = life;
    p.blood = blood;
    this.pMesh.setColorAt(idx, this.c.set(color));
  }

  blood(point, dir, amount = 1) {
    if (this.bloodLevel === 'off') return;
    const n = Math.round((this.bloodLevel === 'full' ? 18 : 7) * amount);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.copy(dir).multiplyScalar(1.5 + Math.random() * 2.5);
      v.x += (Math.random() - 0.5) * 2.4;
      v.y += Math.random() * 2.2;
      v.z += (Math.random() - 0.5) * 2.4;
      this.spawn(point, v, 0.018 + Math.random() * 0.025, Math.random() < 0.5 ? 0x8a0e0e : 0xb01818, 2, true);
    }
  }

  // نقطة دم بتنقط من جرح
  drip(x, y, z) {
    if (this.bloodLevel === 'off') return;
    this._v = this._v || new THREE.Vector3();
    this._p = this._p || new THREE.Vector3();
    this._p.set(x + (Math.random() - 0.5) * 0.1, y, z + (Math.random() - 0.5) * 0.1);
    this._v.set((Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3);
    this.spawn(this._p, this._v, 0.016 + Math.random() * 0.012, 0x8a0e0e, 2, true);
  }

  // دفقة دم من مكان قطع
  spurt(x, y, z, dx, dy, dz, k = 1) {
    if (this.bloodLevel === 'off' || k <= 0) return;
    this._v = this._v || new THREE.Vector3();
    this._p = this._p || new THREE.Vector3();
    const l = Math.hypot(dx, dy, dz) || 1;
    const n = this.bloodLevel === 'full' ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const sp = (1.2 + Math.random() * 1.8) * k;
      this._p.set(x, y, z);
      this._v.set(dx / l * sp + (Math.random() - 0.5) * 0.6, dy / l * sp + 0.6 + Math.random() * 0.6, dz / l * sp + (Math.random() - 0.5) * 0.6);
      this.spawn(this._p, this._v, 0.02 + Math.random() * 0.02, Math.random() < 0.5 ? 0x8a0e0e : 0xa51414, 1.5, true);
    }
  }

  sparks(point, normal) {
    const v = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      v.copy(normal).multiplyScalar(2 + Math.random() * 2);
      v.x += (Math.random() - 0.5) * 3;
      v.y += (Math.random() - 0.5) * 3;
      v.z += (Math.random() - 0.5) * 3;
      this.spawn(point, v, 0.015, Math.random() < 0.5 ? 0xffd28a : 0x9aa3b8, 0.35, false);
    }
  }

  explosion(point) {
    const v = new THREE.Vector3();
    for (let i = 0; i < 50; i++) {
      v.set(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).normalize().multiplyScalar(3 + Math.random() * 7);
      const c = [0xffd28a, 0xff7a1a, 0xff4a10, 0x555a66][i % 4];
      this.spawn(point, v, 0.03 + Math.random() * 0.05, c, 0.4 + Math.random() * 0.5, false);
    }
    this.decal(point.x, point.z, 0.9, this.scorchMat);
  }

  tracer(from, to) {
    const t = this.tracers[this.tNext];
    this.tNext = (this.tNext + 1) % MAX_TRACERS;
    const a = t.line.geometry.attributes.position;
    a.setXYZ(0, from.x, from.y, from.z);
    a.setXYZ(1, to.x, to.y, to.z);
    a.needsUpdate = true;
    t.life = 0.06;
    t.line.visible = true;
    t.line.material.opacity = 1;
  }

  decal(x, z, r, mat = null) {
    if (!mat && this.bloodLevel === 'off') return;
    let d;
    if (this.decals.length < MAX_DECALS) {
      d = new THREE.Mesh(this.decalGeo, mat || this.decalMat);
      d.rotation.x = -Math.PI / 2;
      this.scene.add(d);
      this.decals.push(d);
    } else {
      d = this.decals.shift();
      d.material = mat || this.decalMat;
      this.decals.push(d);
    }
    d.position.set(x, 0.006, z);
    d.scale.setScalar(r);
  }

  clear() {
    for (const d of this.decals) this.scene.remove(d);
    this.decals.length = 0;
    for (const p of this.ps) p.life = 0;
  }

  update(dt) {
    for (let i = 0; i < MAX_P; i++) {
      const p = this.ps[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vel.y -= 9.8 * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.01) {
          if (p.blood && Math.random() < (this.bloodLevel === 'full' ? 0.5 : 0.25)) this.decal(p.pos.x, p.pos.z, 0.04 + Math.random() * 0.09);
          p.life = 0;
        }
      }
      const s = p.life > 0 ? p.size : 0;
      this.m.compose(p.pos, this.q, this.s.set(s, s, s));
      this.pMesh.setMatrixAt(i, this.m);
    }
    this.pMesh.instanceMatrix.needsUpdate = true;
    if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;

    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        t.line.material.opacity = Math.max(0, t.life / 0.06);
        if (t.life <= 0) t.line.visible = false;
      }
    }
  }
}
