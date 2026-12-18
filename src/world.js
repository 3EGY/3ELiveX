import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { GROUP, ALL, MAT, syncMesh } from './physics.js';

const ARENA = 18; // نص عرض الساحة

function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3a4152';
  g.fillRect(0, 0, 256, 256);
  // نقط خفيفة تدي إحساس خرسانة
  for (let i = 0; i < 1400; i++) {
    const v = 50 + Math.random() * 22;
    g.fillStyle = `rgba(${v},${v + 4},${v + 14},0.35)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  g.strokeStyle = '#2a3040';
  g.lineWidth = 4;
  g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = '#ff7a1a33';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(128, 0); g.lineTo(128, 256);
  g.moveTo(0, 128); g.lineTo(256, 128);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(ARENA, ARENA);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function staticBox(world, scene, size, pos, color, rotY = 0, rotX = 0) {
  const half = new CANNON.Vec3(size[0] / 2, size[1] / 2, size[2] / 2);
  const body = new CANNON.Body({ mass: 0, material: MAT.def, collisionFilterGroup: GROUP.WORLD, collisionFilterMask: ALL });
  body.addShape(new CANNON.Box(half));
  body.position.set(...pos);
  body.quaternion.setFromEuler(rotX, rotY, 0);
  world.addBody(body);
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85 }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  syncMesh(mesh, body);
  scene.add(mesh);
  return body;
}

export function buildArena(world, scene) {
  // الأرضية
  const floor = new CANNON.Body({ mass: 0, material: MAT.def, collisionFilterGroup: GROUP.WORLD, collisionFilterMask: ALL });
  floor.addShape(new CANNON.Plane());
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floor);
  const fm = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA * 2, ARENA * 2),
    new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.95 }),
  );
  fm.rotation.x = -Math.PI / 2;
  fm.receiveShadow = true;
  scene.add(fm);

  // الحيطان
  const wallC = 0x262e44, h = 5, t = 1;
  staticBox(world, scene, [ARENA * 2 + t * 2, h, t], [0, h / 2, -ARENA - t / 2], wallC);
  staticBox(world, scene, [ARENA * 2 + t * 2, h, t], [0, h / 2, ARENA + t / 2], wallC);
  staticBox(world, scene, [t, h, ARENA * 2], [-ARENA - t / 2, h / 2, 0], wallC);
  staticBox(world, scene, [t, h, ARENA * 2], [ARENA + t / 2, h / 2, 0], wallC);
  // شريط برتقالي على الحيطان
  const stripe = new THREE.MeshBasicMaterial({ color: 0xff7a1a });
  for (const [w, d, x, z] of [[ARENA * 2, 0.02, 0, -ARENA + 0.01], [ARENA * 2, 0.02, 0, ARENA - 0.01], [0.02, ARENA * 2, -ARENA + 0.01, 0], [0.02, ARENA * 2, ARENA - 0.01, 0]]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), stripe);
    s.position.set(x, 1.2, z);
    scene.add(s);
  }

  // عوائق ثابتة: أعمدة ومنصة ومنحدر
  const block = 0x4a5470;
  staticBox(world, scene, [1.2, 3.2, 1.2], [-9, 1.6, -6], block);
  staticBox(world, scene, [1.2, 3.2, 1.2], [9, 1.6, -6], block);
  staticBox(world, scene, [1.2, 3.2, 1.2], [-9, 1.6, 7], block);
  staticBox(world, scene, [1.2, 3.2, 1.2], [9, 1.6, 7], block);
  staticBox(world, scene, [6, 1.4, 4], [0, 0.7, -13], 0x39425c);
  staticBox(world, scene, [3, 0.3, 5.2], [0, 0.6, -8.6], 0x39425c, 0, 0.27);
  staticBox(world, scene, [4, 1, 0.5], [-5, 0.5, 2], block);
  staticBox(world, scene, [4, 1, 0.5], [5, 0.5, 2], block);

  return { size: ARENA };
}

// ---------- خريطة الحي ----------
const CITY = 30; // نص عرض الحي

function windowsTexture(w, h, seed) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const base = ['#3b4256', '#4a3f3a', '#33424a', '#45404f'][seed % 4];
  g.fillStyle = base;
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const lit = Math.random() < 0.35;
      g.fillStyle = lit ? (Math.random() < 0.5 ? '#ffd88a' : '#fff2c4') : '#1a2030';
      g.fillRect(x * 32 + 8, y * 32 + 8, 16, 18);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 3)));
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function asphaltTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#2a2d33';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    const v = 30 + Math.random() * 25;
    g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(CITY / 2, CITY / 2);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildCity(world, scene) {
  const floor = new CANNON.Body({ mass: 0, material: MAT.def, collisionFilterGroup: GROUP.WORLD, collisionFilterMask: ALL });
  floor.addShape(new CANNON.Plane());
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floor);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(CITY * 2 + 40, CITY * 2 + 40), new THREE.MeshStandardMaterial({ map: asphaltTexture(), roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // خطوط الشارع: شارعين بيتقاطعوا في النص
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe8e2c8 });
  for (let i = -CITY + 2; i < CITY - 2; i += 4) {
    if (Math.abs(i) < 6) continue;
    for (const [x, z, w, d] of [[i, 0, 2, 0.15], [0, i, 0.15, 2]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.01, z);
      scene.add(m);
    }
  }
  // خطوط المشاة عند التقاطع
  for (let k = -4; k <= 4; k += 1) {
    for (const [x, z, w, d] of [[k, 6.5, 0.5, 2], [k, -6.5, 0.5, 2], [6.5, k, 2, 0.5], [-6.5, k, 2, 0.5]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.011, z);
      scene.add(m);
    }
  }

  // الأرصفة والعمارات في الأربع مربعات
  const curb = 0x5a5f6b;
  let seed = 0;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cx = sx * (CITY / 2 + 3), cz = sz * (CITY / 2 + 3);
      const size = CITY - 12;
      staticBox(world, scene, [size, 0.15, size], [cx, 0.075, cz], curb);
      // عمارات على الحواف البعيدة، وفاضي ناحية الشارع
      const blocks = [
        [size * 0.45, 6 + Math.random() * 8, size * 0.35, cx + sx * size * 0.25, cz + sz * size * 0.3],
        [size * 0.35, 5 + Math.random() * 10, size * 0.4, cx - sx * size * 0.2, cz + sz * size * 0.28],
        [size * 0.3, 4 + Math.random() * 6, size * 0.3, cx + sx * size * 0.3, cz - sz * size * 0.05],
      ];
      for (const [w, h, d, x, z] of blocks) {
        const body = new CANNON.Body({ mass: 0, material: MAT.def, collisionFilterGroup: GROUP.WORLD, collisionFilterMask: ALL });
        body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
        body.position.set(x, h / 2 + 0.15, z);
        world.addBody(body);
        const tex = windowsTexture(w, h, seed++);
        const side = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 });
        const roof = new THREE.MeshStandardMaterial({ color: 0x2a2f3d, roughness: 0.9 });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, roof, roof, side, side]);
        mesh.position.set(x, h / 2 + 0.15, z);
        mesh.castShadow = mesh.receiveShadow = true;
        scene.add(mesh);
      }
    }
  }

  // أعمدة نور
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x30343e, roughness: 0.6, metalness: 0.4 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe6a8 });
  for (const [x, z] of [[-6, -12], [6, -12], [-6, 12], [6, 12], [-12, -6], [12, -6], [-12, 6], [12, 6], [-6, -24], [6, 24], [-24, 6], [24, -6]]) {
    const body = new CANNON.Body({ mass: 0, material: MAT.def, collisionFilterGroup: GROUP.WORLD, collisionFilterMask: ALL });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.1, 2.5, 0.1)));
    body.position.set(x, 2.5, z);
    world.addBody(body);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 10), poleMat);
    pole.position.set(x, 2.5, z);
    pole.castShadow = true;
    scene.add(pole);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), lampMat);
    lamp.position.set(x, 5.05, z);
    scene.add(lamp);
  }

  // حيطان مش ظاهرة على الحدود
  for (const [w, d, x, z] of [[CITY * 2, 1, 0, -CITY - 0.5], [CITY * 2, 1, 0, CITY + 0.5], [1, CITY * 2, -CITY - 0.5, 0], [1, CITY * 2, CITY + 0.5, 0]]) {
    const body = new CANNON.Body({ mass: 0, material: MAT.def, collisionFilterGroup: GROUP.WORLD, collisionFilterMask: ALL });
    body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, 5, d / 2)));
    body.position.set(x, 5, z);
    world.addBody(body);
  }
  return { size: CITY - 1, city: true };
}

// صناديق متحركة تتزق وتترمي
export class Props {
  constructor(world, scene) {
    this.world = world;
    this.scene = scene;
    this.items = [];
    this.geo = new THREE.BoxGeometry(1, 1, 1);
    this.mat = [
      new THREE.MeshStandardMaterial({ color: 0xc08a4a, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x20c7b5, roughness: 0.6 }),
    ];
  }

  spawn(city = false) {
    this.clear();
    this.version = (this.version || 0) + 1;
    // برميلين متفجرين في كل خريطة
    if (city) { this.addCyl([-4, 0.75, -20], true); this.addCyl([21, 0.75, 4], true); }
    else { this.addCyl([9, 0.6, 6], true); this.addCyl([-10, 0.6, -6], true); }
    this.puppets = false;
    if (city) { this.spawnCity(); return; }
    const spots = [[-3, -4], [-3.9, -4.3], [-3.4, -3.6, 1], [4, -3], [12, 0], [12, 1.1], [-12, -2], [6, 10], [-6, 10]];
    spots.forEach(([x, z, stack], i) => {
      const s = i % 3 === 0 ? 0.9 : 0.7;
      this.add(s, [x, s / 2 + (stack ? 0.9 : 0), z], i % 4 === 1 ? 1 : 0);
    });
    // برميل
    this.addCyl([7, 0.6, -2]);
    this.addCyl([-7, 0.6, 5]);
  }

  // عربيات وصناديق زبالة في الحي
  // نسخ الضيف: بتتحرك على حسب المضيف
  puppetize() {
    for (const it of this.items) {
      const b = it.body;
      b.type = CANNON.Body.KINEMATIC;
      b.mass = 0;
      b.updateMassProperties();
      b.velocity.set(0, 0, 0);
      b.angularVelocity.set(0, 0, 0);
      b.puppet = true;
    }
    this.puppets = true;
  }

  applyNet(dt, buf, off) {
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 18);
    this.fresh = false;
    const q = this._q || (this._q = new CANNON.Quaternion());
    for (const it of this.items) {
      const b = it.body;
      b.position.x += (buf[off] - b.position.x) * k;
      b.position.y += (buf[off + 1] - b.position.y) * k;
      b.position.z += (buf[off + 2] - b.position.z) * k;
      q.set(buf[off + 3], buf[off + 4], buf[off + 5], buf[off + 6]);
      b.quaternion.slerp(q, k, b.quaternion);
      off += 7;
    }
  }

  spawnCity() {
    const cars = [[-2.5, -16, 0], [2.6, 15, Math.PI], [-16, 2.5, Math.PI / 2], [17, -2.6, -Math.PI / 2], [2.5, -26, 0]];
    const colors = [0xc0392b, 0x2e86c1, 0xf1c40f, 0x7f8c8d, 0x27ae60];
    cars.forEach(([x, z, yaw], i) => this.addCar([x, 0.75, z], yaw, colors[i % colors.length]));
    for (const [x, z] of [[-8, -9], [8.5, 9], [-9, 8], [9, -8.5], [-7.5, 20], [20, 7.5]]) this.addCyl([x, 0.6, z]);
    for (const [x, z, st] of [[-9, -10.5], [9.5, 10], [10, 10.8, 1], [-20, -8]]) this.add(0.8, [x, 0.4 + (st ? 0.8 : 0), z], st ? 1 : 0);
  }

  addCar(pos, yaw, color) {
    const body = new CANNON.Body({ mass: 900, material: MAT.def, collisionFilterGroup: GROUP.PROP, collisionFilterMask: ALL, linearDamping: 0.3, angularDamping: 0.5 });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.9, 0.4, 2)), new CANNON.Vec3(0, 0, 0));
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.8, 0.32, 1.05)), new CANNON.Vec3(0, 0.7, -0.2));
    // الكاوتش
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.85, 0.18, 1.6)), new CANNON.Vec3(0, -0.56, 0));
    body.position.set(...pos);
    body.quaternion.setFromEuler(0, yaw, 0);
    this.world.addBody(body);
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x1b2433, roughness: 0.1, metalness: 0.6 });
    const tire = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const low = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 4), paint);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.64, 2.1), glass);
    cab.position.set(0, 0.7, -0.2);
    g.add(low, cab);
    for (const [x, z] of [[-0.9, 1.3], [0.9, 1.3], [-0.9, -1.3], [0.9, -1.3]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 16), tire);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, -0.38, z);
      g.add(w);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    this.scene.add(g);
    this.items.push({ body, mesh: g, desc: ['car', color] });
    this.version = (this.version || 0) + 1;
  }

  add(s, pos, matIdx, spawned = false) {
    const body = new CANNON.Body({ mass: s * s * s * 30, material: MAT.def, collisionFilterGroup: GROUP.PROP, collisionFilterMask: ALL });
    body.addShape(new CANNON.Box(new CANNON.Vec3(s / 2, s / 2, s / 2)));
    body.position.set(...pos);
    body.quaternion.setFromEuler(0, Math.random() * 0.6, 0);
    body.sleepSpeedLimit = 0.15;
    this.world.addBody(body);
    const mesh = new THREE.Mesh(this.geo, this.mat[matIdx]);
    mesh.scale.setScalar(s);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.items.push({ body, mesh, desc: ['box', s, matIdx], spawned });
    this.version = (this.version || 0) + 1;
  }

  // برميل عادي، أو برميل متفجر (أحمر بشريط أصفر) بيولّع لو اتضرب كفاية
  addCyl(pos, explosive = false, spawned = false) {
    const body = new CANNON.Body({ mass: 25, material: MAT.def, collisionFilterGroup: GROUP.PROP, collisionFilterMask: ALL });
    body.addShape(new CANNON.Cylinder(0.4, 0.4, 1.2, 14));
    body.position.set(...pos);
    if (explosive) body.explosive = { hp: 25 };
    this.world.addBody(body);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 1.2, 20),
      new THREE.MeshStandardMaterial({ color: explosive ? 0xc4221b : 0xff7a1a, roughness: 0.5, metalness: 0.2 }),
    );
    if (explosive) {
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.405, 0.405, 0.16, 20), new THREE.MeshStandardMaterial({ color: 0xffd21f, roughness: 0.5 }));
      band.position.y = 0.25;
      const band2 = band.clone();
      band2.position.y = -0.25;
      mesh.add(band, band2);
    }
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.items.push({ body, mesh, cyl: true, desc: ['cyl', explosive ? 1 : 0], spawned });
    this.version = (this.version || 0) + 1;
  }

  // مسدس واقع على الأرض: أي لاعب يعدي عليه ياخده
  addGun(pos) {
    const body = new CANNON.Body({ mass: 1.2, material: MAT.def, collisionFilterGroup: GROUP.PROP, collisionFilterMask: ALL & ~GROUP.PLAYER, angularDamping: 0.4 });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.03, 0.06, 0.13)));
    body.position.set(...pos);
    body.angularVelocity.set(Math.random() * 6, Math.random() * 6, 0);
    this.world.addBody(body);
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a4052, roughness: 0.45, metalness: 0.3, emissive: 0xff7a1a, emissiveIntensity: 0.25 });
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.065, 0.24), metal);
    b1.position.z = -0.03;
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.11, 0.055), metal);
    b2.position.set(0, -0.06, 0.07);
    g.add(b1, b2);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(g);
    const it = { body, mesh: g, desc: ['gun'], spawned: true, gun: true, born: performance.now() };
    this.items.push(it);
    this.version = (this.version || 0) + 1;
    return it;
  }

  remove(it) {
    const i = this.items.indexOf(it);
    if (i < 0) return;
    this.items.splice(i, 1);
    this.world.removeBody(it.body);
    this.scene.remove(it.mesh);
    this.version = (this.version || 0) + 1;
  }

  // حاجة جديدة من قائمة الإضافة (لو كترت أوي بيشيل أقدم واحدة)
  spawnKind(kind, x, y, z) {
    const spawned = this.items.filter((i) => i.spawned);
    if (spawned.length >= 40) this.remove(spawned[0]);
    if (kind === 'crate') this.add(0.8, [x, y + 0.45, z], Math.random() < 0.3 ? 1 : 0, true);
    else if (kind === 'barrel') this.addCyl([x, y + 0.65, z], false, true);
    else if (kind === 'xbarrel') this.addCyl([x, y + 0.65, z], true, true);
    else if (kind === 'gun') this.addGun([x, y + 0.3, z]);
  }

  // عند الضيف: نفس الحاجات اللي عند المضيف بالظبط
  fromDesc(list) {
    this.clear();
    for (const d of list) {
      if (d[0] === 'box') this.add(d[1], [0, -50, 0], d[2]);
      else if (d[0] === 'cyl') this.addCyl([0, -50, 0], !!d[1]);
      else if (d[0] === 'car') this.addCar([0, -50, 0], 0, d[1]);
      else if (d[0] === 'gun') this.addGun([0, -50, 0]);
    }
    this.puppetize();
    this.fresh = true;
  }


  clear() {
    for (const it of this.items) {
      this.world.removeBody(it.body);
      this.scene.remove(it.mesh);
    }
    this.items.length = 0;
  }

  sync() {
    for (const it of this.items) syncMesh(it.mesh, it.body);
  }
}
