// اللعب الجماعي: اتصال مباشر بين الأجهزة (WebRTC عن طريق PeerJS)، من غير سيرفر خاص بينا.
// المضيف هو اللي بيشغّل الفيزيا والمانيكانات، والضيوف بيبعتوا حركتهم وضربهم وبيستقبلوا صورة العالم.
import Peer from 'peerjs';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { sfx } from './audio.js';
import { WEAPONS, isArmed } from './weapons.js';

const PREFIX = '3elivex-r-';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const COLORS = [0xff7a1a, 0x20c7b5, 0x6c8cff, 0xffc93c, 0xe056fd, 0x7bed9f, 0xff6b81, 0xeeeeee];
const SNAP_HZ = 20;
const MAX_GUESTS = 7;
// أصوات الضيف بيشغّلها عنده فوراً، فمش محتاج يسمعها تاني من المضيف
const LOCAL_SFX = new Set(['pistol', 'rifle', 'shotgun', 'swing', 'throw', 'bandage', 'empty', 'reload', 'reloadDone', 'grab']);
const PART_FLOATS = 77; // 11 جزء × (مكان 3 + دوران 4)

const r2 = (n) => Math.round(n * 100) / 100;
const arr = (v) => [r2(v.x), r2(v.y), r2(v.z)];
const vec = (a, o = 0) => new THREE.Vector3(a[o], a[o + 1], a[o + 2]);
const toF32 = (b) => (b instanceof ArrayBuffer ? new Float32Array(b) : new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
const tmpV = new THREE.Vector3();
// النصوص العربي بتتشوّه في التغليف الثنائي، فبنبعتها مشفرة ASCII
const enc = (s) => encodeURIComponent(s || '');
const dec = (s) => { try { return typeof s === 'string' ? decodeURIComponent(s) : ''; } catch (e) { return ''; } };

// اسم اللاعب فوق راسه
function nameSprite(text, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const w = Math.min(250, g.measureText(text).width + 28);
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.beginPath();
  g.roundRect((256 - w) / 2, 8, w, 48, 14);
  g.fill();
  g.fillStyle = '#' + new THREE.Color(color).getHexString();
  g.fillText(text, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.1, 0.275, 1);
  s.position.y = 0.42;
  s.renderOrder = 30;
  return s;
}

function makeAvatar(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1f2a, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.85, 6, 12), mat);
  body.position.y = -0.9;
  const headG = new THREE.Group();
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), mat);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.06), dark);
  visor.position.set(0, 0.02, -0.15);
  headG.add(head, visor);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.42), dark);
  gun.position.set(0.24, -0.38, -0.32);
  // إيدين ممدودين لقدام
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.42, 4, 8);
  const armR = new THREE.Mesh(armGeo, mat);
  armR.rotation.x = Math.PI / 2.4;
  armR.position.set(0.26, -0.5, -0.2);
  const armL = armR.clone();
  armL.position.x = -0.26;
  g.add(body, headG, gun, armR, armL);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.userData = { headG, gun, color, tgt: new THREE.Vector3(), yaw: 0, pitch: 0, dead: false, fall: 0, name: '', label: null };
  return g;
}

export class Net {
  // game: كل اللي الشبكة محتاجاه من اللعبة (شوف main.js)
  constructor(game) {
    this.g = game;
    this.role = 'off'; // off | host | client
    this.peer = null;
    this.code = '';
    this.myId = 'host';
    this.remotes = new Map(); // عند المضيف: الضيوف
    this.avatars = new Map(); // اللاعبين التانيين اللي بتشوفهم
    this.events = [];
    this.src = null;
    this.seq = 0;
    this.ragSeq = 0;
    this.sendT = 0;
    // عند الضيف
    this.conn = null;
    this.ragMap = new Map();
    this.pv = -1;
    this.propBuf = null;
    this.grenadeMeshes = [];
    this.hook();
  }

  get active() { return this.role !== 'off'; }
  get guests() { return this.remotes.size; }

  // كل صوت أو تأثير بيحصل عند المضيف بيتسجل ويتبعت للضيوف
  hook() {
    for (const k of Object.keys(sfx)) {
      const orig = sfx[k];
      sfx[k] = (...a) => {
        orig(...a);
        if (this.role === 'host' && this.remotes.size) this.events.push(['s', k, a, this.src]);
      };
    }
    const fx = this.g.effects;
    const wrap = (name, ser) => {
      const o = fx[name].bind(fx);
      fx[name] = (...a) => {
        o(...a);
        if (this.role === 'host' && this.remotes.size) this.events.push(['f', name, ser(...a), this.src]);
      };
      fx[name].orig = o;
    };
    wrap('blood', (p, d, a = 1) => [...arr(p), ...arr(d), r2(a)]);
    wrap('sparks', (p, n) => [...arr(p), ...arr(n)]);
    wrap('explosion', (p) => arr(p));
    wrap('tracer', (a, b) => [...arr(a), ...arr(b)]);
    wrap('drip', (x, y, z) => [r2(x), r2(y), r2(z)]);
    wrap('spurt', (...a) => a.map(r2));
  }

  replayFx(name, a) {
    const fx = this.g.effects;
    if (name === 'blood') fx.blood(vec(a), vec(a, 3), a[6]);
    else if (name === 'sparks') fx.sparks(vec(a), vec(a, 3));
    else if (name === 'explosion') fx.explosion(vec(a));
    else if (name === 'tracer') fx.tracer(vec(a), vec(a, 3));
    else if (name === 'drip') fx.drip(a[0], a[1], a[2]);
    else if (name === 'spurt') fx.spurt(...a);
  }

  status(key, vars) { this.g.onStatus?.(key, vars); }

  openPeer(id) {
    return new Promise((res, rej) => {
      const p = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
      this.peer = p;
      const t = setTimeout(() => { p.destroy(); rej(Object.assign(new Error('timeout'), { type: 'timeout' })); }, 15000);
      p.on('open', () => { clearTimeout(t); res(p); });
      p.on('error', (e) => {
        clearTimeout(t);
        if (this.role === 'off') { p.destroy(); rej(e); } else this.status('mpErr', { err: e.type || e.message });
      });
    });
  }

  // ---------- المضيف ----------
  async host() {
    this.leave();
    for (let tries = 0; ; tries++) {
      const code = Array.from({ length: 4 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
      try {
        await this.openPeer(PREFIX + code);
        this.code = code;
        break;
      } catch (e) {
        if (e.type !== 'unavailable-id' || tries >= 3) throw e;
      }
    }
    this.role = 'host';
    this.myId = 'host';
    this.peer.on('connection', (c) => this.accept(c));
    this.peer.on('disconnected', () => { if (this.role === 'host') this.peer.reconnect(); });
    this.status('mpHosting', { code: this.code });
    return this.code;
  }

  accept(c) {
    if (this.remotes.size >= MAX_GUESTS) {
      c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 500); });
      return;
    }
    const id = 'p' + (++this.seq);
    const rp = {
      id, conn: c, color: COLORS[this.seq % COLORS.length],
      eye: new THREE.Vector3(0, 1.6, 11), fwd: new THREE.Vector3(0, 0, -1),
      yaw: 0, pitch: 0, w: 0, hp: 100, dead: false, armed: false,
      ge: null, gf: null, grab: null,
      ctx: { x: 0, z: 11, head: new THREE.Vector3(0, 1.6, 11) },
    };
    c.on('open', () => {
      this.remotes.set(id, rp);
      c.send({ t: 'wel', id, map: this.g.settings.map, color: rp.color });
      this.status('mpHosting', { code: this.code });
    });
    c.on('data', (m) => { try { this.hostMsg(rp, m); } catch (e) { console.error(e); } });
    c.on('close', () => this.drop(rp));
    c.on('error', () => this.drop(rp));
  }

  drop(rp) {
    if (!this.remotes.has(rp.id)) return;
    this.releaseRemote(rp, false);
    this.remotes.delete(rp.id);
    this.removeAvatar(rp.id);
    this.status('mpHosting', { code: this.code });
  }

  send(rp, m) {
    try { if (rp.conn.open) rp.conn.send(m); } catch (e) { /* اتقفل */ }
  }

  broadcast(m) {
    for (const rp of this.remotes.values()) this.send(rp, m);
  }

  hostMsg(rp, m) {
    switch (m.t) {
      case 'st':
        rp.eye.set(m.e[0], m.e[1], m.e[2]);
        rp.fwd.set(m.f[0], m.f[1], m.f[2]);
        rp.yaw = m.y; rp.pitch = m.p; rp.w = m.w; rp.hp = m.hp; rp.dead = m.d; rp.armed = m.a;
        if (typeof m.n === 'string') { rp.name = dec(m.n).slice(0, 16); this.setAvatarName(rp.id, rp.name); }
        rp.ge = m.ge ? vec(m.ge) : null;
        rp.gf = m.gf ? vec(m.gf) : null;
        if (rp.grab && m.hd) rp.grab.dist = m.hd;
        rp.ctx.x = rp.eye.x; rp.ctx.z = rp.eye.z; rp.ctx.head.copy(rp.eye);
        break;
      case 'fire': this.remoteFire(rp, m); break;
      case 'grab': this.remoteGrab(rp, m); break;
      case 'rel': this.releaseRemote(rp, m.th, m.fwd); break;
      case 'spawn': this.g.spawnAt(vec(m.eye), vec(m.fwd), m.k); break;
      case 'frz': {
        const g = rp.grab;
        if (!g) break;
        const body = g.body, local = g.joint.pivotA.clone(), at = g.hand.position.clone();
        this.releaseRemote(rp, false);
        this.as(rp, () => this.g.arsenal.pinFrom(body, local, at));
        break;
      }
      case 'reset': this.g.resetArena(); break;
    }
  }

  // أي حاجة بتحصل نيابة عن ضيف: الأصوات بتتعلّم باسمه، والإصابة بتروحله هو
  as(rp, fn) {
    const a = this.g.arsenal;
    const prev = a.onHit;
    this.src = rp.id;
    a.onHit = (res) => this.send(rp, { t: 'hit', k: !!res.killed });
    try { fn(); } finally { this.src = null; a.onHit = prev; }
  }

  remoteFire(rp, m) {
    const a = this.g.arsenal;
    const w = WEAPONS.find((x) => x.id === m.w);
    if (!w || rp.dead) return;
    const eye = vec(m.eye);
    if (w.kind === 'gun') {
      this.as(rp, () => { sfx[w.id](); a.onShot?.(eye); a.shootAs(w, eye, m.dirs.map((d) => vec(d)), vec(m.mz)); });
    } else if (w.kind === 'melee') {
      this.as(rp, () => { sfx.swing(); a.onShot?.(eye); });
      setTimeout(() => this.as(rp, () => a.meleeAs(w, eye, vec(m.fwd))), 90);
    } else if (w.kind === 'throw') {
      this.as(rp, () => a.throwGrenade(eye, vec(m.fwd)));
    } else if (w.kind === 'tool') {
      this.as(rp, () => {
        const hit = a.cast(eye, vec(m.fwd), w.range);
        if (hit && hit.body.rag && hit.body.rag.bandage()) sfx.bandage();
      });
    }
  }

  remoteGrab(rp, m) {
    if (rp.grab || rp.dead) return;
    const a = this.g.arsenal;
    const hit = a.cast(vec(m.eye), vec(m.fwd), m.vr ? 9 : 7);
    if (!hit || !a.grabbable(hit.body)) return;
    const body = hit.body;
    const p = hit.hitPointWorld;
    const local = body.quaternion.inverse().vmult(p.vsub(body.position));
    const hand = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, collisionFilterGroup: 0, collisionFilterMask: 0 });
    hand.position.copy(p);
    this.g.world.addBody(hand);
    const joint = new CANNON.PointToPointConstraint(body, local, hand, new CANNON.Vec3(), 1600);
    this.g.world.addConstraint(joint);
    body.wakeUp();
    if (body.rag) body.rag.grabbed = true;
    rp.grab = { body, hand, joint, vr: !!m.vr, dist: m.vr ? hit.distance : Math.max(1.2, hit.distance), vel: new THREE.Vector3(), tgt: new THREE.Vector3(p.x, p.y, p.z) };
    this.as(rp, () => sfx.grab());
  }

  releaseRemote(rp, th, fwd) {
    const g = rp.grab;
    if (!g) return;
    this.g.world.removeConstraint(g.joint);
    this.g.world.removeBody(g.hand);
    const body = g.body;
    if (body.rag) body.rag.grabbed = false;
    const targets = body.rag ? body.rag.bodies : [body];
    if (th === 'hand') {
      const v = g.vel;
      if (v.length() > 1.5) {
        const k = Math.min(1.6, 22 / v.length() + 0.4);
        for (const b of targets) b.velocity.set(v.x * k, v.y * k, v.z * k);
        if (body.rag) body.rag.stun = Math.max(body.rag.stun, 2.5);
        this.as(rp, () => sfx.throw());
      }
    } else if (th) {
      const f = fwd ? vec(fwd) : rp.fwd;
      for (const b of targets) { b.velocity.x += f.x * 14; b.velocity.y += f.y * 14 + 2; b.velocity.z += f.z * 14; }
      if (body.rag) body.rag.stun = Math.max(body.rag.stun, 2.5);
      this.as(rp, () => sfx.throw());
    }
    rp.grab = null;
  }

  // اللاعبين اللي المانيكانات ممكن تتعامل معاهم (غير اللاعب اللي هنا)
  targets() {
    const out = [];
    for (const rp of this.remotes.values()) {
      if (rp.dead) continue;
      out.push({ ctx: rp.ctx, armed: rp.armed, eye: rp.eye, fwd: rp.fwd, remote: rp });
    }
    return out;
  }

  knock(rp, type, dx, dz) { this.send(rp, { t: 'kn', ty: type, dx, dz }); }

  blast(c, radius) { this.broadcast({ t: 'bl', c: arr(c), r: radius }); }

  hostUpdate(dt) {
    for (const rp of this.remotes.values()) {
      const g = rp.grab;
      if (g) {
        const e = rp.ge || rp.eye, f = rp.gf || rp.fwd;
        if (g.vr) g.dist += (0.12 - g.dist) * Math.min(1, dt * 6);
        // الهدف بيتنعّم علشان الحالة بتيجي 20 مرة في الثانية بس
        tmpV.set(e.x + f.x * g.dist, e.y + f.y * g.dist, e.z + f.z * g.dist);
        g.tgt.lerp(tmpV, 1 - Math.exp(-dt * 20));
        const inv = 1 / Math.max(dt, 1 / 120);
        const h = g.hand.position;
        tmpV.set((g.tgt.x - h.x) * inv, (g.tgt.y - h.y) * inv, (g.tgt.z - h.z) * inv);
        g.vel.lerp(tmpV, 0.5);
        g.hand.velocity.set(tmpV.x, tmpV.y, tmpV.z);
        h.set(g.tgt.x, g.tgt.y, g.tgt.z);
      }
      this.updateAvatar(rp.id, rp.color, [rp.eye.x, rp.eye.y, rp.eye.z], rp.yaw, rp.pitch, rp.w, rp.dead, dt);
    }
    this.sendT -= dt;
    if (this.sendT <= 0 && this.remotes.size) {
      this.sendT = 1 / SNAP_HZ;
      this.broadcastSnap();
    }
  }

  me() {
    const { eye, fwd } = this.g.arsenal.aimRay(this.g.camera);
    return { eye, fwd, yaw: Math.atan2(-fwd.x, -fwd.z), pitch: Math.asin(Math.max(-1, Math.min(1, fwd.y))) };
  }

  broadcastSnap() {
    const rags = this.g.rags;
    const props = this.g.props.items;
    const buf = new Float32Array(rags.length * PART_FLOATS + props.length * 7);
    let o = 0;
    const meta = [];
    for (const r of rags) {
      if (!r.netId) r.netId = ++this.ragSeq;
      meta.push([r.netId, r.index, Math.round(r.health), r.netFlags()]);
      for (const k in r.parts) {
        const b = r.parts[k].body;
        buf[o++] = b.position.x; buf[o++] = b.position.y; buf[o++] = b.position.z;
        buf[o++] = b.quaternion.x; buf[o++] = b.quaternion.y; buf[o++] = b.quaternion.z; buf[o++] = b.quaternion.w;
      }
    }
    for (const it of props) {
      const b = it.body;
      buf[o++] = b.position.x; buf[o++] = b.position.y; buf[o++] = b.position.z;
      buf[o++] = b.quaternion.x; buf[o++] = b.quaternion.y; buf[o++] = b.quaternion.z; buf[o++] = b.quaternion.w;
    }
    const m = this.me();
    const pl = this.g.player;
    const players = [['host', ...arr(m.eye), r2(m.yaw), r2(m.pitch), this.g.arsenal.current, Math.round(pl.hp), pl.dead ? 1 : 0, COLORS[0], this.g.playing ? 1 : 0, enc(this.g.name())]];
    for (const rp of this.remotes.values()) players.push([rp.id, ...arr(rp.eye), r2(rp.yaw), r2(rp.pitch), rp.w, Math.round(rp.hp), rp.dead ? 1 : 0, rp.color, 1, enc(rp.name)]);
    const msg = {
      t: 'sn', b: buf.buffer, rg: meta, np: props.length, pv: this.g.props.version,
      pl: players, gr: this.g.arsenal.grenades.map((g) => arr(g.body.position)),
      ts: this.g.timeScale(), ev: this.events,
    };
    this.events = [];
    const pv = this.g.props.version;
    for (const rp of this.remotes.values()) {
      // وصف الحاجات بيتبعت بس لما تتغير
      if (rp.pv !== pv) { rp.pv = pv; this.send(rp, { ...msg, pd: props.map((i) => i.desc) }); }
      else this.send(rp, msg);
    }
  }

  // ---------- الضيف ----------
  async join(code) {
    this.leave();
    code = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 4) throw Object.assign(new Error('code'), { type: 'bad-code' });
    this.status('mpConnecting', { code });
    await this.openPeer();
    await new Promise((res, rej) => {
      const c = this.peer.connect(PREFIX + code, { reliable: true });
      const t = setTimeout(() => rej(Object.assign(new Error('timeout'), { type: 'timeout' })), 15000);
      this.peer.on('error', (e) => { clearTimeout(t); rej(e); });
      c.on('open', () => { clearTimeout(t); this.conn = c; this.code = code; res(); });
      c.on('data', (m) => { try { this.clientMsg(m); } catch (e) { console.error(e); } });
      c.on('close', () => this.lost());
    }).catch((e) => { this.peer?.destroy(); this.peer = null; throw e; });
  }

  lost() {
    if (this.role !== 'client') return;
    this.status('mpLost');
    this.g.onLost?.();
  }

  clientMsg(m) {
    switch (m.t) {
      case 'wel':
        if (m.map !== this.g.settings.map) { this.g.switchMap(m.map, this.code); return; }
        this.role = 'client';
        this.myId = m.id;
        this.color = m.color;
        this.g.becomeClient();
        this.status('mpJoined', { code: this.code });
        break;
      case 'full': this.status('mpFull'); this.leave(); break;
      case 'sn': this.applySnap(m); break;
      case 'kn': this.g.knock(m.ty, m.dx, m.dz); break;
      case 'shot': this.g.shot(m.d); break;
      case 'pick': this.g.pick(); break;
      case 'bl': this.g.blast(vec(m.c), m.r); break;
      case 'hit': this.g.onHit({ killed: m.k }); break;
      case 'reset': this.g.clientReset(); break;
    }
  }

  act(m) {
    try { if (this.conn && this.conn.open) this.conn.send(m); } catch (e) { /* اتقفل */ }
  }

  applySnap(m) {
    if (this.role !== 'client') return;
    const buf = toF32(m.b);
    let o = 0;
    const seen = new Set();
    const list = [];
    for (const [id, index, health, flags] of m.rg) {
      let rag = this.ragMap.get(id);
      if (!rag) {
        rag = this.g.makePuppet(index, buf[o], buf[o + 2]);
        rag.fresh = true;
        this.ragMap.set(id, rag);
      }
      rag.applyNet(health, flags);
      rag.netBuf = buf;
      rag.netOff = o;
      o += PART_FLOATS;
      seen.add(id);
      list.push(rag);
    }
    for (const [id, rag] of this.ragMap) if (!seen.has(id)) { rag.dispose(); this.ragMap.delete(id); }
    this.g.rags = list;

    const props = this.g.props;
    if (m.pd) { props.fromDesc(m.pd); this.pv = m.pv; }
    this.propBuf = m.np === props.items.length ? buf : null;
    this.propOff = o;

    const alive = new Set();
    for (const p of m.pl) {
      if (p[0] === this.myId) continue;
      alive.add(p[0]);
      if (!p[10]) continue; // المضيف لسه في القائمة
      this.updateAvatar(p[0], p[9], [p[1], p[2], p[3]], p[4], p[5], p[6], !!p[8], 0);
      this.setAvatarName(p[0], dec(p[11]));
    }
    for (const id of [...this.avatars.keys()]) if (!alive.has(id)) this.removeAvatar(id);
    this.playerCount = m.pl.length;

    // القنابل
    while (this.grenadeMeshes.length < m.gr.length) {
      const g = new THREE.Mesh(this.g.arsenal.grenadeGeo, new THREE.MeshStandardMaterial({ color: 0x3d4a2a, emissive: 0xff3300, emissiveIntensity: 1 }));
      this.g.scene.add(g);
      this.grenadeMeshes.push(g);
    }
    this.grenadeMeshes.forEach((g, i) => {
      g.visible = i < m.gr.length;
      if (g.visible) g.position.set(...m.gr[i]);
    });

    for (const e of m.ev) {
      if (e[0] === 's') {
        if (e[3] === this.myId && LOCAL_SFX.has(e[1])) continue;
        sfx[e[1]]?.(...e[2]);
      } else if (e[0] === 'f') {
        if (e[3] === this.myId && e[1] === 'tracer') continue;
        this.replayFx(e[1], e[2]);
      }
    }
    this.g.onTimeScale?.(m.ts);
  }

  clientUpdate(dt, armed) {
    for (const r of this.g.rags) r.puppetUpdate(dt, r.netBuf, r.netOff);
    if (this.propBuf && this.g.props.puppets) this.g.props.applyNet(dt, this.propBuf, this.propOff);
    for (const [id, a] of this.avatars) this.updateAvatar(id, null, null, null, null, null, null, dt);
    this.sendT -= dt;
    if (this.sendT <= 0) {
      this.sendT = 1 / SNAP_HZ;
      const m = this.me();
      const a = this.g.arsenal;
      const pl = this.g.player;
      const msg = { t: 'st', e: arr(m.eye), f: arr(m.fwd), y: r2(m.yaw), p: r2(m.pitch), w: a.current, hp: Math.round(pl.hp), d: pl.dead, a: armed, n: enc(this.g.name()) };
      if (a.held) {
        const g = a.aimRay(a.grabFrom || a.aim);
        msg.ge = arr(g.eye);
        msg.gf = arr(g.fwd);
        msg.hd = r2(a.holdDist);
      }
      this.act(msg);
    }
  }

  // ---------- شكل اللاعبين التانيين ----------
  setAvatarName(id, name) {
    const a = this.avatars.get(id);
    if (!a || a.userData.name === name) return;
    const u = a.userData;
    if (u.label) { a.remove(u.label); u.label.material.map.dispose(); }
    u.name = name;
    u.label = name ? nameSprite(name, u.color) : null;
    if (u.label) a.add(u.label);
  }

  updateAvatar(id, color, eye, yaw, pitch, w, dead, dt) {
    let a = this.avatars.get(id);
    if (!a) {
      if (!eye) return;
      a = makeAvatar(color);
      a.position.set(...eye);
      this.g.scene.add(a);
      this.avatars.set(id, a);
    }
    const u = a.userData;
    if (eye) {
      u.tgt.set(...eye);
      u.yaw = yaw;
      u.pitch = pitch;
      u.dead = dead;
      u.gun.visible = isArmed(WEAPONS[w] || WEAPONS[0]);
    }
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 14);
      a.position.lerp(u.tgt, k);
      let d = u.yaw - a.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      a.rotation.y += d * k;
      u.headG.rotation.x += (u.pitch - u.headG.rotation.x) * k;
      u.fall += ((u.dead ? 1 : 0) - u.fall) * k;
      a.rotation.x = -u.fall * Math.PI / 2;
      if (u.fall > 0.01) a.position.y = u.tgt.y - u.fall * 1.35;
    }
  }

  removeAvatar(id) {
    const a = this.avatars.get(id);
    if (!a) return;
    this.g.scene.remove(a);
    this.avatars.delete(id);
  }

  leave() {
    if (this.role === 'host') {
      for (const rp of this.remotes.values()) { this.releaseRemote(rp, false); try { rp.conn.close(); } catch (e) { /* */ } }
      this.remotes.clear();
    }
    for (const id of [...this.avatars.keys()]) this.removeAvatar(id);
    const wasClient = this.role === 'client';
    this.role = 'off';
    try { this.conn?.close(); } catch (e) { /* */ }
    this.conn = null;
    this.peer?.destroy();
    this.peer = null;
    this.code = '';
    this.events = [];
    return wasClient;
  }
}
