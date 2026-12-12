import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { tweenCamera, cancelCameraTweens, isTweening } from './animations.js';

export const STATION_VIEW = { pos: new THREE.Vector3(40, 22, 66), target: new THREE.Vector3(0, 2, 0) };
export const EXPLORE_VIEW = { pos: new THREE.Vector3(150, 96, 205), target: new THREE.Vector3(0, 0, 0) };

// Station keep-out volume (cylinder) so the camera cannot clip into the hull.
const STATION_COLLIDER = { radius: 33, yMin: -10, yMax: 20 };

export function createControls({ camera, renderer, scene, station, planets, isMobile, colliders }) {
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = isMobile ? 0.7 : 0.55;
  controls.zoomSpeed = 0.8;
  controls.minDistance = 8;
  controls.maxDistance = 330;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.35;
  controls.target.copy(STATION_VIEW.target);
  camera.position.copy(STATION_VIEW.pos);
  controls.update();

  let follow = null;
  const saved = { min: controls.minDistance, max: controls.maxDistance, pan: controls.enablePan };
  const listeners = { select: [], hover: [], mode: [] };
  const emit = (n, ...a) => listeners[n].forEach((f) => f(...a));
  const api = { controls, on: (n, f) => listeners[n].push(f) };

  let override = null;
  function clearOverride() {
    if (!override) return;
    override = null; controls.enabled = true;
    camera.getWorldDirection(tmpDir); controls.target.copy(camera.position).addScaledVector(tmpDir, 12); controls.update();
  }
  const tmpDir = new THREE.Vector3();
  function dropFollow() {
    clearOverride();
    if (!follow) return;
    follow = null;
    controls.minDistance = saved.min; controls.maxDistance = saved.max; controls.enablePan = saved.pan;
  }
  let autoRotateWanted = true;
  let idleTimer = 0;
  let focused = null;   // currently focused planet entry
  let mode = 'station'; // 'station' | 'explore'

  /* ---------- picking ---------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let extraPick = () => [];
  api.setExtraPickables = (fn) => { extraPick = fn; };
  const pickTargets = () => [...station.interactive, ...planets.all.map((e) => e.hit), ...extraPick()];

  function resolve(obj) {
    while (obj) {
      if (obj.userData && obj.userData.type) return obj;
      obj = obj.parent;
    }
    return null;
  }
  function pick(ev) {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickTargets(), true);
    for (const h of hits) {
      if (h.object.isSprite && h.object.material.blending === THREE.AdditiveBlending) continue; // ignore glow flares
      const root = resolve(h.object);
      if (root) return root;
    }
    return null;
  }

  let hoverRoot = null, lastMove = 0;
  const setHover = (root, ev) => {
    if (root !== hoverRoot) {
      if (hoverRoot) (hoverRoot.userData.entry || hoverRoot.userData).hovered = false;
      hoverRoot = root;
      if (root) (root.userData.entry || root.userData).hovered = true;
      renderer.domElement.style.cursor = root ? 'pointer' : 'grab';
    }
    emit('hover', root, ev);
  };
  renderer.domElement.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'touch') return;
    const now = performance.now();
    if (now - lastMove < 40) return;
    lastMove = now;
    setHover(ev.buttons ? null : pick(ev), ev);
  });
  renderer.domElement.addEventListener('pointerleave', () => setHover(null));

  // click vs drag
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; pauseAuto(); });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
    const dt = performance.now() - down.t;
    down = null;
    if (moved > 6 || dt > 500) return;
    const root = pick(ev);
    if (root) emit('select', root);
  });

  /* ---------- auto rotation: pauses on interaction, resumes when idle ---------- */
  function pauseAuto() { controls.autoRotate = false; idleTimer = 0; }
  controls.addEventListener('start', () => { cancelCameraTweens(); pauseAuto(); });

  api.setAutoRotate = (on) => { autoRotateWanted = on; controls.autoRotate = on && !focused; idleTimer = 0; };
  api.isAutoRotate = () => autoRotateWanted;

  /* ---------- camera moves ---------- */
  const up = new THREE.Vector3(0, 1, 0);
  const sideShift = () => (window.innerWidth > 860 ? 'side' : 'below');

  function composeFocus(center, radius, outward, lift = 0.55) {
    // Camera sits outside looking in; the target is nudged so the subject sits clear of the info panel.
    const dist = radius * 4.2 + 6;
    const dir = outward.clone().setY(0).normalize();
    if (!isFinite(dir.x)) dir.set(1, 0, 0);
    const camPos = center.clone().addScaledVector(dir, dist).addScaledVector(up, radius * lift * 2 + 3);
    const fwd = center.clone().sub(camPos).normalize();
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    const target = center.clone();
    if (sideShift() === 'side') target.addScaledVector(right, radius * 1.6 + 3);
    else target.addScaledVector(up, -(radius * 1.1 + 2));
    return { camPos, target };
  }

  api.focusPlanet = (entry) => {
    dropFollow();
    if (focused && focused !== entry) focused.paused = false;
    focused = entry;
    entry.paused = true;
    controls.autoRotate = false;
    const { camPos, target } = composeFocus(entry.group.position.clone(), entry.radius * (entry.kind === 'project' ? 1.0 : 1.0), entry.group.position);
    tweenCamera(camera, controls, camPos, target, 1.8);
    mode = 'focus';
    emit('mode', 'focus');
  };

  api.focusModule = (m) => {
    dropFollow();
    if (focused) { focused.paused = false; focused = null; }
    controls.autoRotate = false;
    const u = m.userData;
    const world = m.localToWorld((u.focusLocal || new THREE.Vector3()).clone());
    if (u.panel === 'mission') {
      // Command center: view from above the ring
      const camPos = new THREE.Vector3(24, 26, 30);
      const fwd = world.clone().sub(camPos).normalize();
      const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
      const target = world.clone().add(new THREE.Vector3(0, 4, 0));
      if (sideShift() === 'side') target.addScaledVector(right, 7); else target.addScaledVector(up, -6);
      tweenCamera(camera, controls, camPos, target, 1.8);
    } else {
      const { camPos, target } = composeFocus(world, (u.radius || 2) * 2.2, world, 0.9);
      tweenCamera(camera, controls, camPos, target, 1.8);
    }
    mode = 'focus';
    emit('mode', 'focus');
  };

  api.release = () => {
    dropFollow();
    if (focused) { focused.paused = false; focused = null; }
    idleTimer = 0;
  };

  api.reset = () => {
    api.release();
    mode = 'station';
    tweenCamera(camera, controls, STATION_VIEW.pos, STATION_VIEW.target, 1.8, () => { controls.autoRotate = autoRotateWanted; });
    emit('mode', 'station');
  };
  api.explore = () => {
    api.release();
    mode = 'explore';
    tweenCamera(camera, controls, EXPLORE_VIEW.pos, EXPLORE_VIEW.target, 2.6, () => { controls.autoRotate = autoRotateWanted; });
    emit('mode', 'explore');
  };
  api.returnToStation = () => api.reset();
  api.mode = () => mode;


  /* ---------- third-person follow mode (character control / cinematics) ---------- */

  api.isFollowing = () => !!follow;
  api.enterFollow = (getPoint, { camPos = null, min = 5, max = 55, lookOffset = null } = {}) => {
    api.release();
    follow = { get: getPoint, prev: getPoint().clone() };
    controls.autoRotate = false;
    controls.enablePan = false;
    controls.minDistance = min; controls.maxDistance = max;
    const target = getPoint().clone();
    if (camPos) tweenCamera(camera, controls, camPos, target, 1.4);
    mode = 'control';
    emit('mode', 'control');
  };
  api.exitFollow = ({ toStation = true } = {}) => {
    if (!follow) return;
    dropFollow();
    if (toStation) api.reset();
  };
  const fwd = new THREE.Vector3();
  api.setOverride = (fn) => { if (fn) { override = fn; controls.enabled = false; controls.autoRotate = false; } else clearOverride(); };
  api.hasOverride = () => !!override;
  // rotate the camera around the orbit target (used by the jet chase camera to stay behind the aircraft)
  api.nudgeOrbit = (dy) => {
    const off = tmpDir.copy(camera.position).sub(controls.target);
    const c = Math.cos(dy), s2 = Math.sin(dy);
    camera.position.set(controls.target.x + off.x * c + off.z * s2, camera.position.y, controls.target.z - off.x * s2 + off.z * c);
  };
  api.cameraForwardXZ = (out) => { camera.getWorldDirection(out); out.y = 0; return out.lengthSq() < 1e-6 ? out.set(0, 0, -1) : out.normalize(); };
  api.cameraForward = (out) => camera.getWorldDirection(out);

  /* ---------- collision-aware camera ---------- */
  const spheres = () => planets.all.map((e) => ({ c: e.group.position, r: e.radius * 1.9 + 2 }));
  const home = scene.userData.home;
  const tmp = new THREE.Vector3();

  function collide() {
    const p = camera.position;
    if (follow && colliders) { colliders.push(p, 1.6); if (p.y < -400) p.y = -400; return; }
    // planets (incl. moons)
    for (const s of spheres()) {
      tmp.copy(p).sub(s.c);
      const d = tmp.length();
      if (d < s.r) p.copy(s.c).addScaledVector(tmp.normalize(), s.r);
    }
    // home world
    if (home) {
      tmp.copy(p).sub(home.center);
      const d = tmp.length(), minD = home.radius + 4;
      if (d < minD) p.copy(home.center).addScaledVector(tmp.normalize(), minD);
    }
    // station cylinder
    const C = STATION_COLLIDER;
    const rho = Math.hypot(p.x, p.z);
    if (rho < C.radius && p.y > C.yMin && p.y < C.yMax) {
      const pushR = C.radius - rho, pushUp = C.yMax - p.y, pushDown = p.y - C.yMin;
      const m = Math.min(pushR, pushUp, pushDown);
      if (m === pushUp) p.y = C.yMax;
      else if (m === pushDown) p.y = C.yMin;
      else {
        const k = rho > 0.001 ? C.radius / rho : 0;
        if (k) { p.x *= k; p.z *= k; } else p.x = C.radius;
      }
    }
  }

  const maxPanDist = 200;
  api.update = (dt) => {
    if (override) { override(dt); return; }
    // resume auto-rotate after a short idle period
    if (autoRotateWanted && !focused && !controls.autoRotate) {
      idleTimer += dt;
      if (idleTimer > 5 && !down) controls.autoRotate = true;
    }
    // keep a focused planet's target tracking (planet orbit is paused, so this is stable)
    if (follow) {
      const pnt = follow.get();
      if (!isTweening()) {
        fwd.copy(pnt).sub(follow.prev);
        camera.position.add(fwd); controls.target.add(fwd);
        controls.target.lerp(pnt, 1 - Math.exp(-5 * dt));
      }
      follow.prev.copy(pnt);
    }
    controls.update();
    // clamp panning
    if (!follow && controls.target.length() > maxPanDist) controls.target.setLength(maxPanDist);
    collide();
  };

  return api;
}
