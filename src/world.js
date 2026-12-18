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

  spawn() {
    this.clear();
    const spots = [[-3, -4], [-3.9, -4.3], [-3.4, -3.6, 1], [4, -3], [12, 0], [12, 1.1], [-12, -2], [6, 10], [-6, 10]];
    spots.forEach(([x, z, stack], i) => {
      const s = i % 3 === 0 ? 0.9 : 0.7;
      this.add(s, [x, s / 2 + (stack ? 0.9 : 0), z], i % 4 === 1 ? 1 : 0);
    });
    // برميل
    this.addCyl([7, 0.6, -2]);
    this.addCyl([-7, 0.6, 5]);
  }

  add(s, pos, matIdx) {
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
    this.items.push({ body, mesh });
  }

  addCyl(pos) {
    const body = new CANNON.Body({ mass: 25, material: MAT.def, collisionFilterGroup: GROUP.PROP, collisionFilterMask: ALL });
    body.addShape(new CANNON.Cylinder(0.4, 0.4, 1.2, 14));
    body.position.set(...pos);
    this.world.addBody(body);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 1.2, 20),
      new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.5, metalness: 0.2 }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.items.push({ body, mesh, cyl: true });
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
