import * as THREE from 'three';
import { HERO_SCALE } from './characterLoader.js';
import { makeLabel } from '../station.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const WALK = 4.4, RUN = 10.5, JUMP_V = 9.5, GRAV = 24;
const FLY = 15, FLY_BOOST = 32, CRUISE = 30;
const LAND_LOCAL = new THREE.Vector2(3.0, 4.6);

export function createCharacterController({ scene, camera, cameraApi, station, planets, colliders, character, animator, cape, fx, input }) {
  const S = HERO_SCALE;
  const hero = new THREE.Group(); hero.name = 'commander'; scene.add(hero);
  const body = new THREE.Group(); body.position.y = 0.95 * S; body.scale.setScalar(S); hero.add(body);
  character.rig.position.y = -0.95; body.add(character.rig);

  // click target + floating nameplate
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.62 * S, 0.62 * S, 1.95 * S, 10), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.97 * S; hit.userData = { type: 'hero', label: 'Commander SARAN V (click for About Me)' }; hero.add(hit);
  const nameplate = makeLabel('Commander SARAN V', '#5aa8ff');
  nameplate.scale.set(4.4, 0.82, 1); nameplate.position.set(0, 2.0 * S + 0.9, 0); hero.add(nameplate);

  const pad = station.padRoot;
  const PAD_TOP = station.PAD_TOP, WALK_R = station.PAD_WALK_RADIUS;
  const obstacles = []; // the docked jet and the holograms register their own
  const carryV = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3(), want = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);

  const st = {
    grounded: true, lx: LAND_LOCAL.x, lz: LAND_LOCAL.y, ly: 0, vy: 0, yaw: 0, vel: new THREE.Vector3(), fv: new THREE.Vector3(),
    pitch: 0, fly01: 0, control: false, lock: 0, auto: null, landing: null, takeoffT: 0, padYaw: 0, walkTo: null,
    seat: null, needCapeReset: false, faceCamera: false, intro: null, hoverTarget: null, airborneJump: false, lastPos: new THREE.Vector3(), started: false, airVel: new THREE.Vector3()
  };

  /* ---------- pad helpers ---------- */
  const padYaw = () => { pad.updateWorldMatrix(true, false); const e = pad.matrixWorld.elements; return Math.atan2(e[8], e[0]); };
  const padWorld = (lx, ly, lz, out) => { pad.updateWorldMatrix(true, false); return pad.localToWorld(out.set(lx, PAD_TOP + ly, lz)); };
  const toLocalVec = (v, py) => { const c = Math.cos(py), s = Math.sin(py); return [v.x * c - v.z * s, v.x * s + v.z * c]; };
  const toWorldVec = (x, z, py, out) => { const c = Math.cos(py), s = Math.sin(py); return out.set(x * c + z * s, 0, -x * s + z * c); };

  st.padYaw = padYaw();
  st.yaw = Math.PI / 2 + st.padYaw;

  function groundCollide(lx, lz) {
    obstacles.forEach((o) => {
      const dx = lx - o.x, dz = lz - o.z, d = Math.hypot(dx, dz), R = o.r + 0.9;
      if (d < R) { const k = d > 1e-4 ? R / d : 0; if (k) { lx = o.x + dx * k; lz = o.z + dz * k; } else lx = o.x + R; }
    });
    const d = Math.hypot(lx, lz); if (d > WALK_R) { lx *= WALK_R / d; lz *= WALK_R / d; }
    return [lx, lz];
  }

  /* ---------- helpers ---------- */
  const heroPos = () => hero.position;
  function followPoint(out) { body.getWorldPosition(out); out.y += 0.32 * S; return out; }
  const camYawTo = (p) => Math.atan2(camera.position.x - p.x, camera.position.z - p.z);

  function setGroundedFromWorld() {
    pad.updateWorldMatrix(true, false);
    const l = pad.worldToLocal(tmp.copy(hero.position));
    st.lx = l.x; st.lz = l.z; st.ly = 0; st.vy = 0; st.grounded = true; st.vel.set(0, 0, 0);
    st.padYaw = padYaw();
  }
  function touchdown(strength = 1) {
    setGroundedFromWorld();
    st.landing = null; st.auto = null; st.fv.set(0, 0, 0);
    padWorld(st.lx, 0, st.lz, tmp2); hero.position.copy(tmp2);
    fx.shockwave(tmp2.clone(), 0.7 * strength);
    return animator.playOnce('land', { timeScale: 1.15 });
  }
  function takeOff() {
    if (!st.grounded) return;
    st.grounded = false; st.takeoffT = 0; st.landing = null;
    st.fv.copy(st.vel).multiplyScalar(0.4); st.fv.y = 7 + Math.max(0, st.vy);
    hero.position.y += 0.05;
  }
  function requestLanding() { if (!st.grounded) { st.auto = null; st.landing = { phase: 'approach' }; } }

  /* ---------- autopilot ---------- */
  function flyPath(points, { speed = CRUISE, final = 'hover', ignore = null } = {}) {
    return new Promise((resolve) => {
      if (st.grounded) takeOff();
      st.landing = null;
      st.auto = { pts: points, i: 0, speed, final, ignore, resolve };
      st.hoverTarget = null;
    });
  }
  const highAlt = () => 27;

  function planetHover(entry) {
    const R = entry.radius, c = entry.group.position;
    const out = new THREE.Vector3(c.x, 0, c.z); if (out.lengthSq() < 1) out.set(1, 0, 0); out.normalize();
    const side = new THREE.Vector3(out.z, 0, -out.x);
    return c.clone().addScaledVector(out, R * 1.3).addScaledVector(side, R * 1.9).addScaledVector(UP, R * 0.15);
  }
  async function visitPlanet(entry) {
    setControl(false, { keepCamera: true });
    st.faceCamera = false; animator.stopSpecial();
    const target = planetHover(entry);
    const lift = Math.max(highAlt(), target.y + 6);
    const here = hero.position.clone();
    const pts = [];
    if (st.grounded) { const rise = hero.position.clone(); rise.y += 5; pts.push(() => rise); }
    pts.push(() => new THREE.Vector3(here.x, lift, here.z), () => new THREE.Vector3(target.x, lift, target.z), () => target);
    await flyPath(pts, { final: 'hover', ignore: entry });
    st.faceCamera = true;
    await playSpecial('greet', { faceCamera: true });
  }
  async function returnToPad() {
    setControl(false, { keepCamera: true });
    st.faceCamera = false;
    if (st.grounded) return;
    const here = hero.position.clone();
    const lift = Math.max(highAlt(), here.y);
    const pts = [
      () => new THREE.Vector3(here.x, lift, here.z),
      () => padWorld(LAND_LOCAL.x, 0, LAND_LOCAL.y, new THREE.Vector3()).setY(lift),
      () => padWorld(LAND_LOCAL.x, 5, LAND_LOCAL.y, new THREE.Vector3())
    ];
    await flyPath(pts, { final: 'land' });
  }

  /* ---------- scripted ground actions ---------- */
  function walkTo(lx, lz, { faceLocal = null, speed = WALK } = {}) {
    return new Promise((resolve) => { st.walkTo = { x: lx, z: lz, face: faceLocal, speed, resolve }; st.lock++; });
  }
  async function playSpecial(name, { faceCamera = false, faceLocal = null, timeScale = 1 } = {}) {
    st.lock++;
    if (faceCamera) st.faceCamera = true;
    if (faceLocal) st.faceLocal = faceLocal;
    await animator.playOnce(name, { timeScale });
    st.lock--;
    st.faceLocal = null;
    if (faceCamera && !st.grounded) { /* keep facing while hovering */ } else st.faceCamera = false;
  }

  /* ---------- intro: cinematic dive and hero landing ---------- */
  function startIntro() {
    return new Promise((resolve) => {
      st.control = false; st.lock++; st.grounded = false; st.faceCamera = false;
      st.intro = { t: 0, dur: 2.0, off: new THREE.Vector3(8, 58, -10), resolve };
      st.fly01 = 1; st.pitch = 2.6; hero.visible = true; st.needCapeReset = true;
    });
  }
  async function finishIntro() {
    const r = st.intro.resolve; st.intro = null;
    setGroundedFromWorld();
    const land = padWorld(st.lx, 0, st.lz, new THREE.Vector3());
    fx.shockwave(land, 1.5);
    st.fly01 = 0; st.pitch = 0;
    st.lock--;
    await playSpecial('heroLanding');
    await playSpecial('greet', { faceCamera: true });
    r();
  }

  /* ---------- control mode ---------- */
  function setControl(on, { keepCamera = false } = {}) {
    if (on && st.seat) return;
    if (on === st.control) return;
    st.control = on; input.setEnabled(on);
    document.body.classList.toggle('hero-control', on);
    document.getElementById('btn-control')?.setAttribute('aria-pressed', String(on));
    const label = document.getElementById('btn-control'); if (label) label.textContent = on ? '🦸 Release Camera' : '🦸 Control Commander';
    if (on) {
      if (window.innerWidth > 860) document.getElementById('panel-close')?.click(); // clear the view for flying
      st.auto = null; st.landing = null; st.faceCamera = false;
      followPoint(tmp);
      const back = new THREE.Vector3(-Math.sin(st.yaw), 0, -Math.cos(st.yaw));
      const camPos = tmp.clone().addScaledVector(back, 15).addScaledVector(UP, 6);
      cameraApi.enterFollow(() => followPoint(tmp2), { camPos, min: 6, max: 48 });
    } else {
      if (!keepCamera) cameraApi.exitFollow({ toStation: true });
      if (!st.grounded && !st.auto && !st.intro) returnToPad();
    }
  }

  /* ---------- per-frame update ---------- */
  const prevPos = new THREE.Vector3(); let first = true;
  const EMPTY = { x: 0, z: 0, mag: 0, run: false, up: false, down: false, jump: false, fly: false, interact: false };
  let interactHandler = null; let rawLast = EMPTY;

  function update(dt, t) {
    dt = Math.min(Math.max(dt, 1e-4), 0.05);
    const raw = input.poll(); rawLast = raw;
    const inp = st.control && !st.lock ? raw : EMPTY;
    if (raw.interact && st.control && !st.lock && interactHandler) interactHandler();

    // pad rotation carries the grounded hero
    const py = padYaw(); const dYaw = angDiff(st.padYaw, py); st.padYaw = py;
    const carry = carryV.set(0, 0, 0);
    if (first) { padWorld(st.lx, 0, st.lz, hero.position); prevPos.copy(hero.position); first = false; }
    if (st.grounded && !st.intro) {
      st.yaw += dYaw;
      padWorld(st.lx, st.ly, st.lz, tmp); carry.copy(tmp).sub(hero.position);
    }

    if (st.seat) updateSeat(dt);
    else if (st.intro) updateIntro(dt);
    else if (st.grounded) updateGround(dt, inp, py);
    else updateFlight(dt, inp);

    // face camera / target when idle-scripted
    if (st.faceCamera && !st.intro && (st.grounded ? !st.vel.lengthSq() || st.lock : true) && !(st.control && !st.lock)) {
      st.yaw += angDiff(st.yaw, camYawTo(hero.position)) * (1 - Math.exp(-5 * dt));
    }
    if (st.faceLocal) {
      toWorldVec(st.faceLocal.x - st.lx, st.faceLocal.z - st.lz, py, tmp);
      st.yaw += angDiff(st.yaw, Math.atan2(tmp.x, tmp.z)) * (1 - Math.exp(-7 * dt));
    }

    if (!st.seat) { hero.rotation.y = st.yaw; body.rotation.x = st.pitch; } else body.rotation.x = 0;
    const hovering = !st.grounded && st.fly01 < 0.4;
    body.position.y = 0.95 * S + (hovering ? Math.sin(t * 1.7) * 0.12 : 0);

    // animation
    const spd = st.grounded ? st.vel.length() : st.airVel.length();
    const gs = spd <= WALK ? spd / WALK : 1 + (spd - WALK) / (RUN - WALK);
    animator.setLocomotion({ grounded: st.seat ? true : st.grounded, speed: st.grounded ? gs * (st.ly > 0.05 ? 0 : 1) : 0, fly: st.fly01 });
    animator.update(dt);
    hero.updateMatrixWorld(true);
    if (st.needCapeReset) { cape.reset(); st.needCapeReset = false; prevPos.copy(hero.position); }

    // physics-ish extras
    const vel = tmp.copy(hero.position).sub(prevPos).sub(carry).multiplyScalar(dt > 0 ? 1 / dt : 0);
    st.airVel.lerp(vel, 1 - Math.exp(-8 * dt));
    prevPos.copy(hero.position);
    const flying = !st.grounded;
    if (!st.seat) cape.update(dt, { shift: carry, velocity: vel, floorY: flying ? -1e9 : hero.position.y, wind: flying ? 1.4 : 1 });
    const power = Math.max(st.fly01 * 0.8, animator.isSpecial() ? 0.7 : 0, Math.min(1, spd / RUN) * 0.3);
    fx.update(dt, t, { fly01: st.fly01, speed01: Math.min(1, spd / RUN), speed: st.grounded ? 0 : st.airVel.length(), power });
  }

  function updateGround(dt, inp, py) {
    // scripted walk
    let wantX = 0, wantZ = 0, mag = 0, speedCap = WALK, run = false;
    if (st.walkTo) {
      const dx = st.walkTo.x - st.lx, dz = st.walkTo.z - st.lz, d = Math.hypot(dx, dz);
      if (d < 0.5) { const w = st.walkTo; st.walkTo = null; st.lock--; st.faceLocal = w.face; w.resolve(); }
      else { toWorldVec(dx / d, dz / d, py, want); wantX = want.x; wantZ = want.z; mag = 1; speedCap = st.walkTo.speed; }
    } else if (inp.mag > 0) {
      cameraApi.cameraForwardXZ(fwd); right.set(-fwd.z, 0, fwd.x);
      want.set(0, 0, 0).addScaledVector(fwd, inp.z).addScaledVector(right, inp.x);
      if (want.lengthSq() > 0) want.normalize();
      wantX = want.x; wantZ = want.z; mag = inp.mag; run = inp.run; speedCap = run ? RUN : WALK;
    }
    if (mag > 0) st.faceLocal = null;
    const target = tmp.set(wantX, 0, wantZ).multiplyScalar(speedCap * mag);
    const k = target.lengthSq() > st.vel.lengthSq() ? 7 : 10;
    st.vel.lerp(target, 1 - Math.exp(-k * dt));
    if (st.vel.lengthSq() < 0.0004) st.vel.set(0, 0, 0);

    // integrate in pad-local space with collisions
    const [vx, vz] = toLocalVec(st.vel, py);
    const ox = st.lx, oz = st.lz;
    const [nx, nz] = groundCollide(st.lx + vx * dt, st.lz + vz * dt);
    st.lx = nx; st.lz = nz;
    if (dt > 0) { const ax = (nx - ox) / dt, az = (nz - oz) / dt; toWorldVec(ax, az, py, tmp); st.vel.lerp(tmp, 0.6); }

    // jump / takeoff
    if (inp.jump && st.ly <= 0.01) { st.vy = JUMP_V; st.ly = 0.02; animator.playOnce('jump', { timeScale: 1.1 }); st.airborneJump = true; }
    else if (inp.jump && st.ly > 0.4) { takeOff(); return; }
    if (inp.fly) { takeOff(); return; }
    if (st.ly > 0 || st.vy > 0) {
      st.vy -= GRAV * dt; st.ly += st.vy * dt;
      if (st.ly <= 0) { st.ly = 0; if (st.vy < -4 && st.airborneJump) { animator.playOnce('land', { timeScale: 1.7 }); } st.vy = 0; st.airborneJump = false; }
    }

    if (st.vel.lengthSq() > 0.25) st.yaw += angDiff(st.yaw, Math.atan2(st.vel.x, st.vel.z)) * (1 - Math.exp(-11 * dt));
    st.pitch += (0 - st.pitch) * (1 - Math.exp(-8 * dt));
    st.fly01 += (0 - st.fly01) * (1 - Math.exp(-6 * dt));
    padWorld(st.lx, st.ly, st.lz, hero.position);
  }

  function updateFlight(dt, inp) {
    st.takeoffT += dt;
    const desired = want.set(0, 0, 0);
    let maxV = FLY, ignore = null;
    if (st.landing) {
      const T = padWorld(LAND_LOCAL.x, 0, LAND_LOCAL.y, tmp);
      const dx = T.x - hero.position.x, dz = T.z - hero.position.z, dh = Math.hypot(dx, dz);
      const L = st.landing;
      if (L.phase === 'approach') {
        const hs = Math.min(16, dh * 1.4);
        if (dh > 0.01) { desired.x = (dx / dh) * hs; desired.z = (dz / dh) * hs; }
        const aim = T.y + (dh > 3 ? 6 : 6);
        desired.y = THREE.MathUtils.clamp((aim - hero.position.y) * 1.4, -14, 12);
        if (dh < 1.2) L.phase = 'descend';
      } else {
        if (dh > 0.01) { const hs = Math.min(3, dh * 2); desired.x = (dx / dh) * hs; desired.z = (dz / dh) * hs; }
        const h = hero.position.y - T.y;
        desired.y = -THREE.MathUtils.clamp(h * 1.3, 1.6, 7);
        if (h < 0.12) { touchdown(); return; }
      }
      st.fv.lerp(desired, 1 - Math.exp(-4 * dt));
    } else if (st.auto) {
      const A = st.auto; ignore = A.ignore;
      const p = A.pts[A.i](); const last = A.i === A.pts.length - 1;
      const d = tmp.copy(p).sub(hero.position); const dist = d.length();
      const arrive = last ? 1.0 : 5;
      if (dist < arrive) {
        if (last) { const done = A.resolve; st.auto = null; if (A.final === 'land') st.landing = { phase: 'approach' }; done(); }
        else A.i++;
      } else {
        const sp = A.speed * (last ? THREE.MathUtils.clamp(dist / 14, 0.12, 1) : 1) * sm(0, 1.0, st.takeoffT + 0.15);
        desired.copy(d).multiplyScalar(sp / dist);
      }
      st.fv.lerp(desired, 1 - Math.exp(-2.6 * dt));
    } else {
      // manual flight
      maxV = inp.run ? FLY_BOOST : FLY;
      if (inp.mag > 0) {
        cameraApi.cameraForward(fwd); right.set(-fwd.z, 0, fwd.x).normalize();
        desired.addScaledVector(fwd, inp.z).addScaledVector(right, inp.x);
      }
      if (inp.up) desired.y += 1; if (inp.down) desired.y -= 1;
      if (desired.lengthSq() > 0) desired.normalize().multiplyScalar(maxV * Math.max(0.35, inp.mag || 1));
      if (st.takeoffT < 0.9 && desired.lengthSq() === 0) desired.set(0, 6, 0);
      if (inp.fly) { requestLanding(); }
      st.fv.lerp(desired, 1 - Math.exp(-3 * dt));
    }
    hero.position.addScaledVector(st.fv, dt);
    colliders.push(hero.position, 1.3, { ignore });
    // never sink below the dock surface while over it
    if (!st.landing) {
      pad.updateWorldMatrix(true, false);
      const l = pad.worldToLocal(tmp.copy(hero.position));
      if (Math.hypot(l.x, l.z) < 11 && l.y < PAD_TOP && l.y > PAD_TOP - 1.4) { l.y = PAD_TOP + 0.02; pad.localToWorld(l); hero.position.copy(l); if (st.fv.y < 0) st.fv.y = 0; }
    }

    const sp = st.fv.length(); const hs = Math.hypot(st.fv.x, st.fv.z);
    if (hs > 1.6) st.yaw += angDiff(st.yaw, Math.atan2(st.fv.x, st.fv.z)) * (1 - Math.exp(-6 * dt));
    const elev = Math.atan2(st.fv.y, Math.max(hs, 0.001));
    const frac = sm(3, 11, sp) * (st.landing && st.landing.phase === 'descend' ? 0 : 1);
    const pitchT = THREE.MathUtils.clamp((Math.PI / 2 - elev) * frac, 0, 2.7);
    st.pitch += (pitchT - st.pitch) * (1 - Math.exp(-5 * dt));
    st.fly01 += (frac - st.fly01) * (1 - Math.exp(-5 * dt));
  }

  /* ---------- seated in the jet ---------- */
  const qa = new THREE.Quaternion(), qFrom = new THREE.Quaternion(), vSeat = new THREE.Vector3(), vFrom = new THREE.Vector3();
  function seatTarget(out) {
    const A = st.seat.anchor; A.updateWorldMatrix(true, false);
    A.getWorldPosition(out); A.getWorldQuaternion(qa);
    out.addScaledVector(vSeat.set(0, -0.5 * S, 0).applyQuaternion(qa), 1);
    return out;
  }
  function updateSeat(dt) {
    const Z = st.seat;
    if (Z.exit) {
      Z.k = Math.min(1, Z.k + dt / Z.dur); const e = sm(0, 1, Z.k);
      const to = padWorld(Z.exit.x, 0, Z.exit.z, tmp2);
      hero.position.lerpVectors(Z.from, to, e); hero.position.y += Math.sin(Math.PI * e) * 1.3;
      const yawTo = Z.exit.yaw; qa.setFromAxisAngle(UP, yawTo);
      hero.quaternion.copy(Z.fromQ).slerp(qa, e);
      if (Z.k >= 1) {
        const done = Z.exit.resolve; st.seat = null; animator.setSeated(false);
        st.yaw = yawTo; hero.rotation.set(0, yawTo, 0); setGroundedFromWorld(); st.lock = Math.max(0, st.lock);
        nameplate.visible = true; st.needCapeReset = true; cape.mesh.visible = true; done();
      }
      return;
    }
    const tgt = seatTarget(tmp2);
    if (Z.k < 1) {
      Z.k = Math.min(1, Z.k + dt / Z.dur); const e = sm(0, 1, Z.k);
      hero.position.lerpVectors(Z.from, tgt, e); hero.position.y += Math.sin(Math.PI * e) * 1.3;
      hero.quaternion.copy(Z.fromQ).slerp(qa, e);
      if (Z.k >= 1 && Z.resolve) { const r = Z.resolve; Z.resolve = null; r(); }
    } else { hero.position.copy(tgt); hero.quaternion.copy(qa); }
  }
  function seatEnter(anchor) {
    return new Promise((resolve) => {
      setControl(false, { keepCamera: true });
      st.faceCamera = false; st.faceLocal = null; st.auto = null;
      st.seat = { anchor, k: 0, dur: 1.5, from: hero.position.clone(), fromQ: hero.quaternion.clone(), resolve };
      nameplate.visible = false; cape.mesh.visible = false;
      animator.playOnce('climbIn').then(() => animator.setSeated(true));
      animator.setSeated(true);
    });
  }
  function seatExit(lx, lz, yaw) {
    return new Promise((resolve) => {
      if (!st.seat) return resolve();
      Object.assign(st.seat, { exit: { x: lx, z: lz, yaw, resolve }, k: 0, dur: 1.3, from: hero.position.clone(), fromQ: hero.quaternion.clone() });
      animator.setSeated(false); animator.playOnce('climbOut');
      cape.reset(); cape.mesh.visible = true;
    });
  }

  function updateIntro(dt) {
    const I = st.intro; I.t += dt;
    const k = Math.min(1, I.t / I.dur), e = 1 - Math.pow(1 - k, 2.3);
    const land = padWorld(LAND_LOCAL.x, 0, LAND_LOCAL.y, tmp);
    hero.position.copy(land).addScaledVector(I.off, 1 - e);
    const dir = tmp2.copy(I.off).multiplyScalar(-1).normalize();
    st.yaw = Math.atan2(dir.x, dir.z);
    const dive = sm(0.62, 1.0, k);
    st.pitch = THREE.MathUtils.lerp(2.55, 0.0, dive);
    st.fly01 = 1 - sm(0.7, 1.0, k);
    st.airVel.set(0, -40 * (1 - k), 0);
    if (k >= 1) finishIntro();
  }

  /* ---------- public API ---------- */
  hero.visible = false;
  return {
    hero, body, st, obstacles, setControl, visitPlanet, returnToPad, walkTo, playSpecial, startIntro, update, padWorld, padYaw,
    followPoint, takeOff, requestLanding, hit, isControlling: () => st.control,
    onInteract(fn) { interactHandler = fn; },
    skipIntro() { if (st.intro) { st.intro.t = st.intro.dur; } },
    localPos: () => ({ x: st.lx, z: st.lz }),
    isGrounded: () => st.grounded, isBusy: () => st.lock > 0 || !!st.intro || !!st.auto || !!st.seat,
    rawInput: () => rawLast, seatEnter, seatExit, isSeated: () => !!st.seat, nameplate, LAND_LOCAL,
    placeOnPad() { first = true; st.needCapeReset = true; st.grounded = true; st.intro = null; st.lock = 0; st.lx = LAND_LOCAL.x; st.lz = LAND_LOCAL.y; hero.visible = true; },
    dispose() { scene.remove(hero); }
  };
}
