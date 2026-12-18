import * as CANNON from 'cannon-es';

// مجموعات التصادم: كل مانيكان ليه بِت خاص بيه علشان أجزاؤه متخبطش في بعضها
export const GROUP = {
  WORLD: 1,
  PLAYER: 2,
  PROP: 4,
  RAG_FIRST_BIT: 3, // البِتات من 3 لحد 15 للمانيكانات
};
export const ALL = 0xffff;
export const RAG_ALL = ALL & ~(GROUP.WORLD | GROUP.PLAYER | GROUP.PROP);

export const MAT = {
  def: new CANNON.Material('def'),
  player: new CANNON.Material('player'),
};

export function createWorld() {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  world.solver.iterations = 14;
  world.defaultContactMaterial.friction = 0.45;
  world.defaultContactMaterial.restitution = 0.05;
  // اللاعب ميلزقش في الحيطان
  world.addContactMaterial(new CANNON.ContactMaterial(MAT.player, MAT.def, { friction: 0, restitution: 0 }));
  return world;
}

export function syncMesh(mesh, body) {
  mesh.position.set(body.position.x, body.position.y, body.position.z);
  mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
}
