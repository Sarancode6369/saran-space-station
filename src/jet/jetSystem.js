import * as THREE from 'three';
import { buildJet } from './jetModel.js';
import { createJetStation } from './jetStation.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const clamp = THREE.MathUtils.clamp;
const MAXS = 30, BOOST = 1.85, SAFE_ALT = 30;
const STAND = { x: 2.4, z: 2.9 };     // pad-local boarding spot beside the cockpit
const JET_FACE = { x: 1.2, z: 0.0 };   // what the Commander looks at while boarding

/**
 * Commander SARAN V's jet: boarding sequence, seated pilot, VTOL take-off, manual + autopilot flight,
 * planet visits, landing, exit, three camera modes (chase / cockpit / cinematic) and the console UI.
 */
export function createJetSystem({ scene, camera, cameraApi, station, planets, colliders, hero, input, fx, mobile }) {
  const pad = station.padRoot, TOP = station.PAD_TOP;
  const jet = buildJet({ mobile }); scene.add(jet.group);
  const jstation = createJetStation({ station });
  const canvas = document.getElementById('scene');

  const J = {
    phase: 'parked',            // parked | open | seated | rising | flying | landing
    busy: false, label: 'Jet docked',
    pos: new THREE.Vector3(), yaw: 0, pitch: 0, roll: 0, speed: 0, cmdSpeed: 0, vy: 0,
    auto: null, land: null, rise: null, gen: 0,
    canopyT: 0, canopy: 0, gearT: 1, gear: 1, powerT: 0.15, power: 0.15, throttle: 0,
    cam: 'cinematic', camFrom: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, camBlend: 1,
    camLock: false, chaseYaw: 0, chasePitch: 0, chaseDist: 22, lookYaw: 0, lookPitch: 0, orbit: 0,
    follow: new THREE.Vector3(), prevYaw: 0, stick: new THREE.Vector2()
  };
  const V = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4(), e: new THREE.Euler() };
  const waiters = [];
  const until = (fn) => new Promise((res) => { if (fn()) res(); else waiters.push({ fn, res }); });

  /* ---------------- pad frame helpers ---------------- */
  const slotWorld = (out) => { pad.updateWorldMatrix(true, false); return pad.localToWorld(out.set(0, TOP, 0)); };
  const slotYaw = () => hero.padYaw() + Math.PI / 2;
  const padPoint = (x, y, z, out = new THREE.Vector3()) => { pad.updateWorldMatrix(true, false); return pad.localToWorld(out.set(x, TOP + y, z)); };
  const applyTransform = () => { jet.group.position.copy(J.pos); jet.group.rotation.set(-J.pitch, J.yaw, J.roll, 'YXZ'); jet.group.updateMatrixWorld(true); };

  /* ---------------- obstacles on the pad (pad-local circles) ---------------- */
  const JET_OBS = [];
  [[-5, 0, 1.5], [-2.3, 0, 1.5], [0.4, 0, 1.5], [3.1, 0, 1.4], [5.2, 0, 1.0],
    [-0.4, 3, 1.5], [-1.9, 4.5, 1.5], [-3.4, 6, 1.5], [-3, 2.2, 1.7],
    [-0.4, -3, 1.5], [-1.9, -4.5, 1.5], [-3.4, -6, 1.5], [-3, -2.2, 1.7]].forEach(([x, z, r]) => JET_OBS.push({ x, z, r }));
  let obsOn = false;
  function setObstacles(on) {
    if (on === obsOn) return; obsOn = on;
    JET_OBS.forEach((o) => { const i = hero.obstacles.indexOf(o); if (on && i < 0) hero.obstacles.push(o); if (!on && i >= 0) hero.obstacles.splice(i, 1); });
  }
  setObstacles(true);

  /* ---------------- autopilot ---------------- */
  function cancelAuto() { J.gen++; if (J.auto) { const r = J.auto.resolve; J.auto = null; r(false); } }
  function flyTo(points, { speed = 26, lookAt = null, ignore = null, loop = false } = {}) {
    return new Promise((resolve) => {
      if (J.auto) { const r = J.auto.resolve; J.auto = null; r(false); }
      J.gen++;
      J.auto = { pts: points, i: 0, speed, lookAt, ignore, loop, resolve };
    });
  }
  const ptsAt = (v) => () => v;

  function steerAuto(dt) {
    const A = J.auto; const p = A.pts[A.i](); const last = A.i === A.pts.length - 1 && !A.loop;
    V.a.copy(p).sub(J.pos); const dh = Math.hypot(V.a.x, V.a.z), dist = V.a.length();
    const arrive = last ? 1.6 : 9;
    if (dist < arrive) {
      if (last) { const r = A.resolve; J.auto = null; J.cmdSpeed = 0; r(true); return; }
      A.i = (A.i + 1) % A.pts.length; return;
    }
    let want = J.yaw;
    if (dh > 2.5) want = Math.atan2(V.a.x, V.a.z);
    else if (A.lookAt) { const l = A.lookAt(); want = Math.atan2(l.x - J.pos.x, l.z - J.pos.z); }
    const err = angDiff(J.yaw, want);
    const rate = clamp(err * 2.6, -1.5, 1.5);
    J.yaw += rate * dt; J.turn = rate;
    const slow = last ? clamp(dist / 18, 0.08, 1) : 1;
    const align = 1 - 0.75 * sm(0.5, 1.6, Math.abs(err));
    J.cmdSpeed = A.speed * slow * align;
    J.vyT = clamp((p.y - J.pos.y) * 1.1, -14, 14);
  }

  /* ---------------- flight update ---------------- */
  function flyUpdate(dt, inp) {
    J.turn = 0; J.vyT = 0;
    const takeover = J.auto && (Math.abs(inp.x) > 0.4 || inp.z < -0.4 || inp.climb || inp.down);
    if (takeover) { cancelAuto(); J.cmdSpeed = J.speed; J.label = 'Manual flight'; }
    if (J.auto) steerAuto(dt);
    else {
      if (inp.z > 0.05) J.cmdSpeed = Math.min(MAXS, J.cmdSpeed + 14 * dt * inp.z);
      if (inp.z < -0.05) J.cmdSpeed = Math.max(0, J.cmdSpeed + 22 * dt * inp.z);
      const rate = -inp.x * 1.25 * clamp(0.4 + J.speed / 14, 0.4, 1);
      J.yaw += rate * dt; J.turn = rate;
      J.vyT = ((inp.climb ? 1 : 0) - (inp.down ? 1 : 0)) * 12;
    }
    const boost = inp.up && !J.auto ? BOOST : 1;
    J.speed += (J.cmdSpeed * boost - J.speed) * (1 - Math.exp(-1.7 * dt));
    J.vy += (J.vyT - J.vy) * (1 - Math.exp(-3 * dt));
    V.a.set(Math.sin(J.yaw), 0, Math.cos(J.yaw)).multiplyScalar(J.speed);
    J.pos.addScaledVector(V.a, dt); J.pos.y += J.vy * dt;
    colliders.push(J.pos, 3.2, { ignore: J.auto ? J.auto.ignore : null });
    // keep clear of the docking pad deck while cruising
    pad.updateWorldMatrix(true, false);
    const l = pad.worldToLocal(V.b.copy(J.pos));
    if (Math.hypot(l.x, l.z) < 15 && l.y < TOP + 3.4 && l.y > TOP - 2 && !(J.land)) { l.y = TOP + 3.4; pad.localToWorld(l); J.pos.y = l.y; if (J.vy < 0) J.vy = 0; }
    const pt = clamp(Math.atan2(J.vy, Math.max(J.speed, 6)), -0.55, 0.65);
    J.pitch += (pt - J.pitch) * (1 - Math.exp(-4 * dt));
    J.roll += (clamp(-J.turn * 0.55, -0.7, 0.7) - J.roll) * (1 - Math.exp(-4 * dt));
    J.throttleT = clamp(J.speed / (MAXS * BOOST) + (boost > 1 ? 0.25 : 0), 0.12, 1);
    J.stick.set(inp.x, inp.z);
  }

  /* ---------------- take-off / landing ---------------- */
  function riseUpdate(dt) {
    const R = J.rise; if (!R) return; R.t += dt; const k = Math.min(1, R.t / R.dur), e = sm(0, 1, k);
    slotWorld(V.a); J.pos.set(V.a.x, V.a.y + e * R.h, V.a.z); J.yaw = slotYaw();
    J.gearT = k > 0.28 ? 0 : 1; J.throttleT = 0.35 + 0.4 * Math.sin(Math.PI * Math.min(1, k * 1.2));
    J.pitch = 0; J.roll = 0;
    if (k >= 1) { const r = R.resolve; J.rise = null; r(); }
  }
  function landUpdate(dt) {
    const L = J.land; if (!L) return; slotWorld(V.a); const ty = slotYaw();
    const errY = angDiff(J.yaw, ty);
    J.yaw += clamp(errY * 2.4, -1.2, 1.2) * dt; J.turn = errY;
    const ex = V.a.x - J.pos.x, ez = V.a.z - J.pos.z, eh = Math.hypot(ex, ez);
    const g = 1 - Math.exp(-2.6 * dt);
    J.pos.x += ex * g; J.pos.z += ez * g;
    J.speed *= Math.exp(-3 * dt); J.cmdSpeed = 0;
    if (L.stage === 'align') {
      L.h += (9 - L.h) * (1 - Math.exp(-3 * dt));
      if (Math.abs(errY) < 0.12 && eh < 0.9) L.stage = 'descend';
      J.gearT = 1;
    } else {
      L.h = Math.max(0, L.h - (0.7 + Math.min(4, L.h * 0.55)) * dt);
      J.throttleT = 0.3 + 0.2 * sm(0, 4, L.h);
      if (L.h <= 0.001) {
        J.pos.copy(V.a); J.land = null; J.speed = 0; J.vy = 0; J.throttleT = 0; J.powerT = 0.55; J.pitch = J.roll = 0;
        fx.shockwave(V.a.clone(), 1.0); jstation.setDocked(true); setObstacles(true);
        const r = L.resolve; r();
      }
    }
    J.pos.y = V.a.y + L.h;
    J.vy = 0; J.pitch += (0 - J.pitch) * (1 - Math.exp(-4 * dt)); J.roll += (0 - J.roll) * (1 - Math.exp(-4 * dt));
  }

  /* ---------------- scripted sequences ---------------- */
  async function launchJet() {
    if (J.phase !== 'parked' || J.busy) return;
    J.busy = true; J.label = 'Walking to the jet…';
    hero.setControl(false, { keepCamera: true });
    autoCam('cinematic');
    J.powerT = 0.5;
    await hero.walkTo(STAND.x, STAND.z, { faceLocal: JET_FACE, speed: 5.4 });
    J.label = 'Opening cockpit…';
    await hero.playSpecial('activate', { faceLocal: JET_FACE, timeScale: 1.7 });
    J.canopyT = 1; await until(() => J.canopy > 0.97);
    J.phase = 'open'; J.busy = false; J.label = 'Cockpit open';
  }
  async function enterCockpit() {
    if (J.busy) return;
    if (J.phase === 'parked') await launchJet();
    if (J.phase !== 'open' || J.busy) return;
    J.busy = true; J.label = 'Boarding…';
    await hero.seatEnter(jet.seatAnchor);
    J.label = 'Closing cockpit…'; J.canopyT = 0; await until(() => J.canopy < 0.03);
    J.phase = 'seated'; J.powerT = 0.9; J.busy = false; J.label = 'Pilot ready';
    setPilotMode(true);
  }
  async function takeOff() {
    if (J.busy) return;
    if (J.phase === 'parked' || J.phase === 'open') await enterCockpit();
    if (J.phase !== 'seated' || J.busy) return;
    J.busy = true; J.label = 'Taking off…'; J.powerT = 1;
    jstation.setDocked(false); setObstacles(false);
    if (!cameraApi.hasOverride()) autoCam('cinematic');
    await new Promise((resolve) => { J.phase = 'rising'; J.rise = { t: 0, dur: 2.8, h: 9, resolve }; });
    J.phase = 'flying'; J.cmdSpeed = 0; J.speed = 0; J.busy = false; J.label = 'Airborne — fly freely';
    autoCam('chase');
  }
  const ensureFlying = async () => {
    if (J.busy) return false;
    if (J.phase !== 'flying') await takeOff();
    return J.phase === 'flying';
  };

  async function flyAround() {
    if (!(await ensureFlying())) return;
    J.label = 'Patrolling the station';
    const a0 = Math.atan2(J.pos.z, J.pos.x);
    const pts = [];
    for (let i = 1; i <= 18; i++) { const a = a0 + (i / 18) * TAU; const y = 14 + 6 * Math.sin(a * 2); pts.push(ptsAt(new THREE.Vector3(Math.cos(a) * 70, y, Math.sin(a) * 70))); }
    flyTo(pts, { speed: 24, loop: true });
  }
  function planetTarget(entry) {
    const R = entry.radius, c = entry.group.position;
    const out = V.c.set(c.x, 0, c.z); if (out.lengthSq() < 1) out.set(1, 0, 0); out.normalize();
    const side = new THREE.Vector3(out.z, 0, -out.x);
    return c.clone().addScaledVector(out, R * 1.5).addScaledVector(side, R * 2.3).add(new THREE.Vector3(0, R * 0.35, 0));
  }
  async function goToPlanet(entry) {
    const lift = Math.max(SAFE_ALT, entry.group.position.y + 10);
    const here = J.pos.clone(); const low = here.y < lift - 3;
    const pts = [];
    if (low) pts.push(() => V.a.set(J.pos.x, lift, J.pos.z).clone());
    pts.push(() => { const t = planetTarget(entry); t.y = Math.max(t.y, lift * 0.92); return t; });
    pts.push(() => planetTarget(entry));
    J.label = `Flying to ${entry.data ? entry.data.name : 'planet'}…`;
    const ok = await flyTo(pts, { speed: 28, ignore: entry, lookAt: () => entry.group.position });
    if (ok) J.label = `Orbiting ${entry.data ? entry.data.name : 'planet'}`;
    return ok;
  }
  async function visitPlanet(entry) {
    J.camLock = true; // the planet view the visitor chose stays on screen
    if (!(await ensureFlying())) return;
    await goToPlanet(entry);
  }
  async function explorePlanets() {
    if (!(await ensureFlying())) return;
    const list = [...planets.skillPlanets, ...planets.projectPlanets];
    const token = ++J.tour;
    for (const e of list) {
      if (J.tour !== token || J.phase !== 'flying') return;
      const ok = await goToPlanet(e);
      if (!ok || J.tour !== token) return;
      await new Promise((r) => setTimeout(r, 1800));
    }
    if (J.tour === token) J.label = 'Tour complete';
  }
  J.tour = 0;
  async function returnToStation() {
    if (J.phase !== 'flying' || J.busy) return false;
    J.tour++;
    J.label = 'Returning to the station…';
    const lift = Math.max(SAFE_ALT, J.pos.y);
    const pts = [
      () => V.a.set(J.pos.x, lift, J.pos.z).clone(),
      () => padPoint(36, lift - TOP * 0 - 14, 0),
      () => padPoint(14, 10, 0)
    ];
    // first leg only needed when far below the safe altitude
    const hi = J.pos.y >= lift - 4; if (hi) pts.shift();
    const ok = await flyTo(pts, { speed: 26, lookAt: () => padPoint(0, 0, 0) });
    if (ok) J.label = 'Over the docking pad';
    return ok;
  }
  async function landJet({ autoExit = false } = {}) {
    if (J.phase !== 'flying' || J.busy) return;
    J.tour++;
    const p = padPoint(0, 0, 0);
    if (Math.hypot(J.pos.x - p.x, J.pos.z - p.z) > 22 || J.pos.y > 40) { if (!(await returnToStation())) return; }
    if (J.phase !== 'flying') return;
    J.busy = true; cancelAuto(); J.label = 'Landing…'; J.phase = 'landing';
    await new Promise((resolve) => { J.land = { stage: 'align', h: Math.max(4, J.pos.y - slotWorld(V.a).y), resolve }; J.gearT = 1; J.powerT = 1; });
    if (!hero.isSeated()) {   // empty jet (arrival): park it and hand the camera back
      J.phase = 'parked'; J.busy = false; J.label = 'Jet docked'; J.powerT = 0.15;
      if (cameraApi.hasOverride()) { cameraApi.setOverride(null); J.cam = 'free'; cameraApi.reset(); }
      return;
    }
    J.phase = 'seated'; J.busy = false; J.label = 'Landed — ready to disembark';
    autoCam('cinematic');
    if (autoExit) await exitCockpit();
  }
  async function exitCockpit() {
    if (J.phase !== 'seated' || J.busy) return;
    J.busy = true; J.label = 'Opening cockpit…';
    J.canopyT = 1; await until(() => J.canopy > 0.97);
    J.label = 'Disembarking…';
    await hero.seatExit(STAND.x, STAND.z, J.yaw + Math.PI / 2);
    hero.hero.visible = true;
    setPilotMode(false);
    J.phase = 'open'; J.canopyT = 0; J.powerT = 0.2;
    await hero.playSpecial('stance', { faceCamera: true });
    await until(() => J.canopy < 0.03);
    J.phase = 'parked'; J.busy = false; J.label = 'Jet docked';
    cameraApi.setOverride(null); J.cam = 'free';
    cameraApi.reset();
  }

  /* ---------------- cameras ---------------- */
  const camPos = new THREE.Vector3(), camQ = new THREE.Quaternion();
  const upV = new THREE.Vector3(0, 1, 0);
  function lookQuat(eye, target, out) { V.m.lookAt(eye, target, upV); return out.setFromRotationMatrix(V.m); }

  function computeCam(dt, t, outPos, outQ) {
    const jp = V.a.copy(J.pos);
    if (J.cam === 'cockpit') {
      jet.group.updateMatrixWorld(true);
      outPos.set(0, 3.82, 1.55); jet.group.localToWorld(outPos);
      V.e.set(J.lookPitch, J.lookYaw, 0, 'YXZ'); V.q.setFromEuler(V.e);
      outQ.copy(jet.group.quaternion).multiply(V.q);
      // rotate 180° around Y: camera looks along -Z, jet nose is +Z
      outQ.multiply(V.q.setFromAxisAngle(upV, Math.PI));
    } else if (J.cam === 'chase') {
      const yaw = J.yaw + J.chaseYaw;
      const d = J.chaseDist * (1 + 0.18 * (J.speed / MAXS));
      const hgt = Math.sin(0.3 + J.chasePitch) * d, hz = Math.cos(0.3 + J.chasePitch) * d;
      outPos.set(jp.x - Math.sin(yaw) * hz, jp.y + 2 + hgt, jp.z - Math.cos(yaw) * hz);
      V.c.set(Math.sin(J.yaw) * 6, 2.2, Math.cos(J.yaw) * 6).add(jp);
      lookQuat(outPos, V.c, outQ);
    } else { // cinematic: circle the jet (and the Commander) with a slow rise and fall
      J.orbit += dt * (J.phase === 'flying' ? 0.45 : 0.3);
      const R = J.phase === 'flying' ? 24 : 15;
      V.c.copy(jp); V.c.y += 2.6;
      outPos.set(V.c.x + Math.sin(J.orbit) * R, V.c.y + 3.5 + 2.6 * Math.sin(t * 0.4), V.c.z + Math.cos(J.orbit) * R);
      lookQuat(outPos, V.c, outQ);
    }
  }
  function camFn(dt) {
    computeCam(dt, performance.now() / 1000, camPos, camQ);
    J.camBlend = Math.min(1, J.camBlend + dt / 1.1);
    const e = sm(0, 1, J.camBlend);
    if (J.camBlend < 1) { camera.position.lerpVectors(J.camFrom.p, camPos, e); camera.quaternion.slerpQuaternions(J.camFrom.q, camQ, e); }
    else if (J.cam === 'chase') { camera.position.lerp(camPos, 1 - Math.exp(-7 * dt)); camera.quaternion.slerp(camQ, 1 - Math.exp(-7 * dt)); }
    else { camera.position.copy(camPos); camera.quaternion.copy(camQ); }
    if (J.cam !== 'cockpit') colliders.push(camera.position, 1.5);
    hero.hero.visible = J.cam !== 'cockpit' || !hero.isSeated();
  }
  function setCam(mode) {
    if (mode === 'cockpit' && !hero.isSeated()) mode = 'chase';
    J.camFrom.p.copy(camera.position); J.camFrom.q.copy(camera.quaternion); J.camBlend = 0;
    J.cam = mode; J.lookYaw = J.lookPitch = 0;
    if (mode === 'chase') J.chaseYaw = J.chasePitch = 0;
    if (mode === 'cinematic') J.orbit = Math.atan2(camera.position.x - J.pos.x, camera.position.z - J.pos.z);
    cameraApi.setOverride(camFn);
    refreshCamButtons();
  }
  const autoCam = (m) => { if (!J.camLock) setCam(m); };
  const CAM_CYCLE = ['chase', 'cockpit', 'cinematic'];
  const cycleCam = () => { let i = CAM_CYCLE.indexOf(J.cam); for (let k = 0; k < 3; k++) { i = (i + 1) % 3; if (CAM_CYCLE[i] !== 'cockpit' || hero.isSeated()) break; } setCam(CAM_CYCLE[i]); };

  // mouse / touch camera control
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { if (cameraApi.hasOverride() && J.cam !== 'free') drag = { x: e.clientX, y: e.clientY }; });
  window.addEventListener('pointerup', () => { drag = null; });
  window.addEventListener('pointermove', (e) => {
    if (!drag || !cameraApi.hasOverride()) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (J.cam === 'cockpit') { J.lookYaw = clamp(J.lookYaw - dx * 0.005, -1.6, 1.6); J.lookPitch = clamp(J.lookPitch - dy * 0.004, -0.8, 0.7); }
    else if (J.cam === 'chase') { J.chaseYaw -= dx * 0.006; J.chasePitch = clamp(J.chasePitch + dy * 0.004, -0.2, 1.0); }
    else J.orbit -= dx * 0.006;
  });
  canvas.addEventListener('wheel', (e) => { if (J.cam === 'chase' && cameraApi.hasOverride()) J.chaseDist = clamp(J.chaseDist + Math.sign(e.deltaY) * 2, 12, 44); }, { passive: true });

  /* ---------------- pilot mode (input + help text) ---------------- */
  const help = document.getElementById('ctrl-help'); const helpDefault = help ? help.innerHTML : '';
  function setPilotMode(on) {
    input.setEnabled(on);
    document.body.classList.toggle('hero-control', on);
    document.body.classList.toggle('jet-pilot', on);
    const hud = document.getElementById('jet-hud'); if (hud) hud.hidden = !on;
    if (help) help.innerHTML = on ? 'W/↑ accelerate · S/↓ slow · A/D turn · Space boost · R climb · C dive · V camera · E land · drag mouse = look' : helpDefault;
    const btn = document.getElementById('btn-control'); if (btn && on) btn.textContent = '✈ Piloting';
    else if (btn) btn.textContent = '🦸 Control Commander';
  }

  /* ---------------- console UI ---------------- */
  const $ = (id) => document.getElementById(id);
  const consoleEl = $('jet-console');
  const btns = {
    launch: $('jb-launch'), enter: $('jb-enter'), takeoff: $('jb-takeoff'), fly: $('jb-fly'),
    explore: $('jb-explore'), ret: $('jb-return'), land: $('jb-land'), exit: $('jb-exit')
  };
  const camBtns = { chase: $('jc-chase'), cockpit: $('jc-cockpit'), cinematic: $('jc-cinematic') };
  const run = (fn) => () => { J.camLock = false; if (consoleEl && window.innerWidth <= 860) consoleEl.hidden = true; fn(); };
  btns.launch?.addEventListener('click', run(launchJet));
  btns.enter?.addEventListener('click', run(enterCockpit));
  btns.takeoff?.addEventListener('click', run(takeOff));
  btns.fly?.addEventListener('click', run(flyAround));
  btns.explore?.addEventListener('click', run(explorePlanets));
  btns.ret?.addEventListener('click', run(returnToStation));
  btns.land?.addEventListener('click', run(() => landJet()));
  btns.exit?.addEventListener('click', run(exitCockpit));
  Object.entries(camBtns).forEach(([k, el]) => el?.addEventListener('click', () => { if (J.phase === 'parked' || (k === 'cockpit' && !hero.isSeated())) return; setCam(k); }));
  $('jet-close')?.addEventListener('click', () => { consoleEl.hidden = true; });
  $('btn-jet')?.addEventListener('click', () => toggleConsole());
  function toggleConsole(show) { if (!consoleEl) return; consoleEl.hidden = show === undefined ? !consoleEl.hidden : !show; }
  function refreshCamButtons() { Object.entries(camBtns).forEach(([k, el]) => el && el.classList.toggle('on', J.cam === k)); }
  let lastKey = '';
  function refreshUI() {
    const ph = J.phase, b = J.busy, fl = ph === 'flying';
    const en = {
      launch: ph === 'parked' && !b, enter: (ph === 'parked' || ph === 'open') && !b, takeoff: (ph === 'parked' || ph === 'open' || ph === 'seated') && !b,
      fly: !b && ph !== 'landing' && ph !== 'rising', explore: !b && ph !== 'landing' && ph !== 'rising', ret: fl && !b, land: fl && !b, exit: ph === 'seated' && !b
    };
    const key = JSON.stringify(en) + J.label + J.cam;
    if (key === lastKey) return; lastKey = key;
    Object.entries(en).forEach(([k, v]) => { if (btns[k]) btns[k].disabled = !v; });
    const st = $('jet-state'); if (st) st.textContent = J.label;
    refreshCamButtons();
  }
  function updateReadout() {
    const hud = $('jet-hud'); if (!hud || hud.hidden) return;
    const alt = Math.max(0, J.pos.y - slotWorld(V.b).y);
    const hdg = ((J.yaw * 180 / Math.PI) % 360 + 360) % 360;
    hud.querySelector('[data-k=spd]').textContent = Math.round(J.speed * 12);
    hud.querySelector('[data-k=alt]').textContent = Math.round(alt * 4);
    hud.querySelector('[data-k=hdg]').textContent = String(Math.round(hdg)).padStart(3, '0');
    hud.querySelector('[data-k=cam]').textContent = J.cam.toUpperCase();
  }

  /* ---------------- per-frame ---------------- */
  jstation.setDocked(true);
  function update(dt, t) {
    dt = Math.min(Math.max(dt, 1e-4), 0.05);
    const raw = hero.rawInput();
    const pilot = hero.isSeated() && (J.phase === 'flying' || J.phase === 'seated');
    const inp = pilot ? raw : { x: 0, z: 0, up: false, down: false, climb: false };
    if (pilot && (raw.cam || raw.fly)) cycleCam();
    if (pilot && raw.interact && !J.busy) { if (J.phase === 'flying') landJet(); else if (J.phase === 'seated') exitCockpit(); }

    switch (J.phase) {
      case 'parked': case 'open': case 'seated': {
        slotWorld(J.pos); J.yaw = slotYaw(); J.pitch = J.roll = 0; J.speed = 0; J.throttleT = 0; break;
      }
      case 'rising': riseUpdate(dt); break;
      case 'flying': flyUpdate(dt, inp); break;
      case 'landing': landUpdate(dt); break;
    }
    // smooth animated parts
    const step = (cur, target, rate) => cur + clamp(target - cur, -rate * dt, rate * dt);
    J.canopy = step(J.canopy, J.canopyT, 0.8); J.gear = step(J.gear, J.gearT, 0.9);
    J.power += (J.powerT - J.power) * (1 - Math.exp(-2 * dt));
    J.throttle += ((J.throttleT || 0) - J.throttle) * (1 - Math.exp(-3 * dt));
    jet.setCanopy(sm(0, 1, J.canopy)); jet.setGear(sm(0, 1, J.gear)); jet.setPower(J.power); jet.setThrottle(J.throttle);
    // stick follows the pilot's input
    jet.stick.rotation.z += (-J.stick.x * 0.35 - jet.stick.rotation.z) * Math.min(1, dt * 8);
    jet.stick.rotation.x += (J.stick.y * 0.3 - jet.stick.rotation.x) * Math.min(1, dt * 8);
    J.stick.multiplyScalar(Math.max(0, 1 - dt * 4));
    applyTransform();
    jet.update(dt, t);

    // waiters (promises resolved from the frame loop)
    for (let i = waiters.length - 1; i >= 0; i--) { const w = waiters[i]; if (w.fn()) { waiters.splice(i, 1); w.res(); } }

    if (J.cam !== 'free' && !cameraApi.hasOverride()) { J.cam = 'free'; refreshCamButtons(); }
    refreshUI(); updateReadout();
  }

  /* ---------------- E key on the ground near the jet ---------------- */
  function tryInteract() {
    if (J.busy || hero.isSeated()) return false;
    if (J.phase !== 'parked' && J.phase !== 'open') return false;
    const p = hero.localPos();
    if (Math.hypot(p.x - STAND.x, p.z - STAND.z) > 5.5) return false;
    enterCockpit(); return true;
  }

  // initial placement
  slotWorld(J.pos); J.yaw = slotYaw(); applyTransform();
  refreshUI();

  return {
    jet, J, launchJet, enterCockpit, takeOff, flyAround, explorePlanets, returnToStation, landJet, exitCockpit, visitPlanet,
    update, tryInteract, toggleConsole, setCam, cycleCam, STAND,
    isActive: () => J.phase !== 'parked' && J.phase !== 'open',
    isBusy: () => J.busy,
    /** Return button / Reset: bring the jet home, land it and let the Commander step out. */
    async returnAndLand() {
      J.camLock = false;
      if (J.phase === 'flying') { await landJet({ autoExit: true }); }
      else if (J.phase === 'seated') await exitCockpit();
    },
    /** The jet arrives from deep space and parks on the pad (cinematic, after the hero intro). */
    async arrive() {
      J.busy = true; J.phase = 'landing'; J.label = 'Jet inbound…'; setCam('cinematic');
      jstation.setDocked(false); setObstacles(false);
      slotWorld(V.a); J.pos.set(V.a.x + 70, V.a.y + 36, V.a.z - 30); J.yaw = Math.atan2(-70, 30); J.gearT = 1; J.powerT = 1; J.throttleT = 0.6;
      J.speed = 24; applyTransform();
      const pts = [() => padPoint(40, 22, 0), () => padPoint(14, 11, 0)];
      J.phase = 'flying'; J.busy = false;
      await flyTo(pts, { speed: 28, lookAt: () => padPoint(0, 0, 0) });
      J.phase = 'flying'; await landJet();
      J.powerT = 0.15;
    }
  };
}
