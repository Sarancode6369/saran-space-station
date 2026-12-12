import * as THREE from 'three';
import { BONE_NAMES } from './characterLoader.js';

/* ------------------------------------------------------------------
 * Procedural animation clips authored as pose functions, sampled into
 * real THREE.AnimationClips (quaternion tracks per bone). A weight-based
 * blender on top of AnimationMixer gives smooth transitions:
 * idle <-> walk <-> run, hover <-> fly, and one-shot specials.
 * Conventions (hero faces +Z, left = +X):
 *   thigh.x < 0 = leg forward     shin.x > 0 = knee bend     foot.x > 0 = toes down
 *   arm.x  < 0 = arm forward      forearm.x < 0 = elbow bend arm abduct: L +z, R -z
 *   hips/spine/chest.x > 0 = lean forward   head.x > 0 = look down   y > 0 = turn left
 * ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;

const FINGER_BONES = [];
['L', 'R'].forEach((s) => { ['i', 'm', 'r', 'p', 't'].forEach((f) => { FINGER_BONES.push(`f${s}_${f}1`, `f${s}_${f}2`); }); });
const ALL_BONES = [...BONE_NAMES, ...FINGER_BONES];

const blank = () => { const p = {}; ALL_BONES.forEach((n) => (p[n] = [0, 0, 0])); p.hipsPos = [0, 0.95, 0]; return p; };

// curl: 0 open .. 1.2 fist. per-finger overrides in `ov`.
function hand(p, side, curl, ov = {}) {
  const sg = side === 'L' ? -1 : 1;
  ['i', 'm', 'r', 'p'].forEach((f) => {
    const c = ov[f] ?? curl;
    p[`f${side}_${f}1`] = [0, 0, sg * c * 1.0];
    p[`f${side}_${f}2`] = [0, 0, sg * c * 1.2];
  });
  const t = ov.t ?? curl;
  p[`f${side}_t1`] = [-0.5 + t * 0.3, 0, sg * t * 0.5];
  p[`f${side}_t2`] = [0, 0, sg * t * 0.9];
}
function mixPose(a, b, k) {
  const o = {};
  for (const key in a) o[key] = a[key].map((v, i) => lerp(v, b[key][i], k));
  return o;
}
const set = (p, bone, x = 0, y = 0, z = 0) => { p[bone] = [x, y, z]; };

/* ---------------- poses ---------------- */
function standPose(u = 0, amp = 1) {
  const p = blank(); const ph = u * TAU;
  set(p, 'chest', 0.016 * Math.sin(ph) * amp, 0.02 * Math.sin(ph + 2) * amp, 0);
  set(p, 'spine', 0.01 * Math.sin(ph) * amp, 0, 0.01 * Math.sin(ph + 1) * amp);
  set(p, 'hips', 0, 0.02 * Math.sin(ph + 1) * amp, 0.015 * Math.sin(ph + 0.5) * amp);
  set(p, 'neck', 0.01 * Math.sin(ph + 0.3) * amp, 0, 0);
  set(p, 'head', 0.02 * Math.sin(2 * ph) * amp, 0.1 * Math.sin(ph + 0.5) * amp + 0.03 * Math.sin(2 * ph + 1) * amp, 0.02 * Math.sin(ph) * amp);
  ['L', 'R'].forEach((s) => {
    const sg = s === 'L' ? 1 : -1;
    set(p, 'upperArm' + s, 0.03 * Math.sin(ph + (s === 'L' ? 0 : 1)) * amp, 0, sg * (0.13 + 0.012 * Math.sin(ph + 1) * amp));
    set(p, 'foreArm' + s, -0.16 - 0.025 * Math.sin(ph) * amp, 0, 0);
    set(p, 'hand' + s, 0, sg * 0.05, sg * 0.06);
    set(p, 'thigh' + s, 0.015 * Math.sin(ph) * amp, 0, sg * 0.045);
    set(p, 'shin' + s, 0.04, 0, 0);
    set(p, 'foot' + s, -0.03, sg * 0.08, 0);
    hand(p, s, 0.32 + 0.06 * Math.sin(2 * ph + (s === 'L' ? 0 : 2)) * amp, { t: 0.25 });
  });
  p.hipsPos = [0, 0.95 + 0.006 * Math.sin(ph) * amp, 0];
  return p;
}

function walkPose(u, run = false) {
  const p = blank(); const ph = u * TAU;
  const A = run ? 0.95 : 0.5, flex = run ? 1.45 : 0.85, armS = run ? 0.95 : 0.45;
  const lean = run ? 0.3 : 0.05;
  ['L', 'R'].forEach((s) => {
    const sg = s === 'L' ? 1 : -1; const q = ph + (s === 'L' ? 0 : Math.PI);
    const thigh = -A * Math.sin(q) + (run ? -0.12 : 0);
    const shin = (run ? 0.35 : 0.12) + flex * Math.max(0, Math.cos(q)) ** 1.1;
    set(p, 'thigh' + s, thigh, 0, sg * (run ? 0.03 : 0.04));
    set(p, 'shin' + s, shin, 0, 0);
    set(p, 'foot' + s, 0.22 * Math.sin(q) - 0.22 * shin + (run ? 0.2 : 0), 0, 0);
    set(p, 'upperArm' + s, armS * Math.sin(q), 0, sg * (run ? 0.05 : 0.08));
    const fwd = Math.max(0, -Math.sin(q));
    set(p, 'foreArm' + s, (run ? -1.45 : -0.3) - (run ? 0.25 : 0.3) * fwd, 0, 0);
    set(p, 'hand' + s, 0, 0, 0);
    hand(p, s, run ? 1.0 : 0.4, { t: run ? 0.8 : 0.3 });
  });
  set(p, 'hips', lean * 0.35, -(run ? 0.16 : 0.1) * Math.sin(ph), 0.03 * Math.cos(ph));
  set(p, 'spine', lean * 0.4, (run ? 0.12 : 0.07) * Math.sin(ph), 0);
  set(p, 'chest', lean * 0.3, (run ? 0.14 : 0.08) * Math.sin(ph), 0);
  set(p, 'head', -lean * 0.8 - 0.03, -(run ? 0.1 : 0.06) * Math.sin(ph), 0);
  const bob = run ? 0.055 : 0.022;
  p.hipsPos = [0, (run ? 0.91 : 0.945) + bob * Math.cos(2 * ph + (run ? Math.PI : 0)) * (run ? -1 : 1), 0];
  return p;
}

function flyPose(u) {
  const p = blank(); const ph = u * TAU;
  set(p, 'spine', -0.1, 0, 0); set(p, 'chest', -0.18, 0, 0); set(p, 'neck', -0.25, 0, 0); set(p, 'head', -0.45 + 0.03 * Math.sin(ph), 0, 0);
  // leading right arm extended (like the reference), left arm tucked back
  set(p, 'upperArmR', -2.95, 0, -0.1); set(p, 'foreArmR', -0.04, 0, 0); set(p, 'handR', 0, 0, 0); hand(p, 'R', 0.05, { t: 0.1 });
  set(p, 'upperArmL', 0.45 + 0.03 * Math.sin(ph), 0, 0.22); set(p, 'foreArmL', -0.5, 0, 0); hand(p, 'L', 1.0, { t: 0.7 });
  ['L', 'R'].forEach((s, i) => {
    const sg = s === 'L' ? 1 : -1;
    set(p, 'thigh' + s, 0.14 + 0.06 * Math.sin(ph + i), 0, sg * 0.05);
    set(p, 'shin' + s, 0.32 + 0.08 * Math.sin(ph + i + 1), 0, 0);
    set(p, 'foot' + s, 0.65, 0, 0);
  });
  p.hipsPos = [0, 0.95 + 0.008 * Math.sin(ph), 0];
  return p;
}

function hoverPose(u) {
  const p = blank(); const ph = u * TAU;
  set(p, 'spine', 0.03, 0, 0); set(p, 'chest', -0.03 + 0.02 * Math.sin(ph), 0, 0); set(p, 'head', 0.03, 0.12 * Math.sin(ph), 0);
  ['L', 'R'].forEach((s, i) => {
    const sg = s === 'L' ? 1 : -1;
    set(p, 'upperArm' + s, 0.05 + 0.08 * Math.sin(ph + i), 0, sg * (0.42 + 0.05 * Math.sin(ph + 1 + i)));
    set(p, 'foreArm' + s, -0.45 - 0.05 * Math.sin(ph + i), 0, 0);
    hand(p, s, 0.18, { t: 0.15 });
    set(p, 'thigh' + s, -0.08 + 0.06 * Math.sin(ph + i * 1.5), 0, sg * 0.07);
    set(p, 'shin' + s, 0.4 + 0.1 * Math.sin(ph + 1 + i), 0, 0);
    set(p, 'foot' + s, 0.5, 0, 0);
  });
  p.hipsPos = [0, 0.95 + 0.015 * Math.sin(ph), 0];
  return p;
}

function crouchPose() {
  const p = blank();
  set(p, 'hips', 0.2, 0, 0); set(p, 'spine', 0.4, 0, 0); set(p, 'chest', 0.2, 0, 0); set(p, 'head', -0.45, 0, 0);
  ['L', 'R'].forEach((s) => {
    const sg = s === 'L' ? 1 : -1;
    set(p, 'thigh' + s, -1.25, 0, sg * 0.12); set(p, 'shin' + s, 1.9, 0, 0); set(p, 'foot' + s, -0.65, 0, 0);
    set(p, 'upperArm' + s, -0.35, 0, sg * 0.55); set(p, 'foreArm' + s, -0.4, 0, 0); hand(p, s, 0.5);
  });
  p.hipsPos = [0, 0.57, 0.04];
  return p;
}

function kneelPose() {
  const p = blank();
  set(p, 'hips', 0.15, 0, 0); set(p, 'spine', 0.55, 0, 0); set(p, 'chest', 0.3, 0, 0); set(p, 'neck', -0.2, 0, 0); set(p, 'head', -0.8, 0.12, 0);
  // front leg (right), back leg (left) with knee near the ground
  set(p, 'thighR', -1.5, 0, -0.1); set(p, 'shinR', 1.55, 0, 0); set(p, 'footR', 0.0, 0, 0);
  set(p, 'thighL', 0.6, 0, 0.1); set(p, 'shinL', 1.75, 0, 0); set(p, 'footL', 0.95, 0, 0);
  // left fist planted by the front foot, right arm swept back
  set(p, 'upperArmL', -0.25, 0, 0.22); set(p, 'foreArmL', -0.1, 0, 0); hand(p, 'L', 1.1);
  set(p, 'upperArmR', 0.95, 0, -0.55); set(p, 'foreArmR', -0.3, 0, 0); hand(p, 'R', 0.8);
  p.hipsPos = [0, 0.56, 0.05];
  return p;
}

function seatedPose(u = 0) {
  const p = blank(); const ph = u * TAU;
  set(p, 'hips', -0.04, 0, 0); set(p, 'spine', -0.06 + 0.01 * Math.sin(ph), 0, 0); set(p, 'chest', -0.03 + 0.012 * Math.sin(ph), 0, 0);
  set(p, 'neck', 0.0, 0, 0); set(p, 'head', -0.02 + 0.02 * Math.sin(ph * 2), 0.05 * Math.sin(ph), 0);
  ['L', 'R'].forEach((s) => {
    const sg = s === 'L' ? 1 : -1;
    set(p, 'thigh' + s, -1.5, 0, sg * 0.1); set(p, 'shin' + s, 1.5, 0, 0); set(p, 'foot' + s, 0.02, sg * 0.05, 0);
  });
  // right hand on the flight stick, left hand on the throttle
  set(p, 'upperArmR', -0.95, 0.08, -0.16); set(p, 'foreArmR', -0.85, 0, 0); set(p, 'handR', 0.15, 0, 0); hand(p, 'R', 0.95, { t: 0.7 });
  set(p, 'upperArmL', -0.75, -0.1, 0.3); set(p, 'foreArmL', -0.95, 0, 0); set(p, 'handL', 0.1, 0, 0); hand(p, 'L', 0.9, { t: 0.6 });
  p.hipsPos = [0, 0.5 + 0.004 * Math.sin(ph), 0];
  return p;
}
function seatBlend(u) { // stand -> seated with a small hop
  const e = sm(0, 1, u);
  const base = mixPose(standPose(0, 0.3), seatedPose(0), e);
  return mixPose(base, crouchPose(), Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.55);
}

/* ---------------- special actions ---------------- */
const SPECIALS = {
  climbIn: [1.5, (u) => seatBlend(u)],
  climbOut: [1.3, (u) => seatBlend(1 - u)],
  // duration (s), pose(u)
  heroLanding: [2.9, (u) => {
    const kneel = kneelPose(), stand = standPose(0, 0.6);
    const impact = sm(0, 0.08, u) * (1 - sm(0.12, 0.2, u) * 0.12);
    const rise = sm(0.44, 0.86, u);
    const base = mixPose(blank0(), kneel, impact);
    const withRise = mixPose(base, stand, rise);
    withRise.hipsPos = [0, lerp(lerp(0.95, 0.56, impact), 0.95, rise), lerp(0, 0.05, impact * (1 - rise))];
    // compensate the unwanted blank pose at u=0 by starting airborne-ish (matches the hover pose)
    return withRise;
  }],
  land: [0.9, (u) => {
    const c = u < 0.3 ? sm(0, 0.3, u) : 1 - sm(0.3, 0.95, u);
    const cp = crouchPose(); const sp = standPose(0, 0.3);
    const p = mixPose(sp, cp, c * 0.85);
    p.hipsPos = [0, lerp(0.95, 0.62, c * 0.85), lerp(0, 0.04, c)];
    return p;
  }],
  jump: [1.0, (u) => {
    const crouch = u < 0.2 ? sm(0, 0.2, u) : 0;
    const launch = sm(0.18, 0.34, u);
    const air = mixPose(standPose(0, 0.2), airTuck(), launch);
    const p = mixPose(air, crouchPose(), crouch * (1 - launch) * 0.6);
    p.hipsPos = [0, 0.95 - 0.3 * crouch * (1 - launch), 0];
    return p;
  }],
  greet: [3.0, (u) => {
    const p = standPose(u, 0.8);
    const e = sm(0.0, 0.22, u) * (1 - sm(0.82, 1, u));
    const wave = Math.sin(u * TAU * 4.5);
    set(p, 'upperArmR', lerp(p.upperArmR[0], -0.4, e), lerp(0, 0.5, e), lerp(p.upperArmR[2], -1.95, e));
    set(p, 'foreArmR', lerp(-0.16, -0.75, e), 0, lerp(0, -0.3 + 0.38 * wave, e));
    set(p, 'handR', 0, 0, lerp(0, 0.28 * wave, e)); hand(p, 'R', lerp(0.32, 0.05, e), { t: 0.05 });
    set(p, 'head', lerp(0, -0.06, e), lerp(p.head[1], -0.12, e), lerp(p.head[2], 0.08, e));
    set(p, 'chest', p.chest[0], lerp(p.chest[1], -0.12, e), 0);
    return p;
  }],
  point: [2.2, (u) => {
    const p = standPose(u, 0.5);
    const e = sm(0, 0.25, u) * (1 - sm(0.82, 1, u));
    set(p, 'upperArmR', lerp(p.upperArmR[0], -1.42, e), lerp(0, -0.1, e), lerp(p.upperArmR[2], -0.12, e));
    set(p, 'foreArmR', lerp(-0.16, -0.12, e), 0, 0); set(p, 'handR', 0, 0, 0);
    hand(p, 'R', 1.15, { i: lerp(1.15, 0.0, e), t: 0.9 });
    set(p, 'chest', 0, lerp(0, 0.1 * 0 - 0.1, e), 0); set(p, 'head', lerp(0, 0.02, e), lerp(0, -0.08, e), 0);
    return p;
  }],
  activate: [2.8, (u) => {
    const p = standPose(u, 0.4);
    const e = sm(0, 0.2, u) * (1 - sm(0.85, 1, u));
    const tap = Math.sin(u * TAU * 5);
    set(p, 'upperArmR', lerp(p.upperArmR[0], -1.15, e), lerp(0, -0.25, e), lerp(p.upperArmR[2], -0.28, e));
    set(p, 'foreArmR', lerp(-0.16, -1.0 + 0.15 * tap, e), 0, 0);
    set(p, 'upperArmL', lerp(p.upperArmL[0], -0.95, e), lerp(0, 0.2, e), lerp(p.upperArmL[2], 0.32, e));
    set(p, 'foreArmL', lerp(-0.16, -1.15 - 0.12 * tap, e), 0, 0);
    ['L', 'R'].forEach((s, i) => hand(p, s, lerp(0.32, 0.12 + 0.1 * Math.sin(u * TAU * 6 + i), e), { t: 0.1 }));
    set(p, 'chest', lerp(0, 0.1, e), 0, 0); set(p, 'head', lerp(0, 0.1, e), 0, 0);
    return p;
  }],
  victory: [3.4, (u) => {
    const p = standPose(u, 0.4);
    const e = sm(0, 0.15, u) * (1 - sm(0.88, 1, u));
    const jump = Math.max(0, Math.sin(u * TAU * 2.0 - 0.6)) * e;
    ['L', 'R'].forEach((s, i) => {
      const sg = s === 'L' ? 1 : -1;
      set(p, 'upperArm' + s, lerp(p['upperArm' + s][0], -0.2, e), 0, lerp(p['upperArm' + s][2], sg * 2.75, e));
      set(p, 'foreArm' + s, lerp(-0.16, -0.35, e), 0, 0);
      hand(p, s, lerp(0.3, 1.15, e), { t: 0.9 });
      set(p, 'thigh' + s, lerp(0, -0.15 - 0.2 * jump, e), 0, sg * lerp(0.045, 0.2, e));
      set(p, 'shin' + s, lerp(0.04, 0.2 + 0.7 * jump, e), 0, 0);
      set(p, 'foot' + s, lerp(-0.03, 0.55 * jump, e), 0, 0);
    });
    set(p, 'chest', lerp(0, -0.22, e), 0, 0); set(p, 'head', lerp(0, -0.32, e), 0, 0);
    p.hipsPos = [0, 0.95 + 0.32 * jump - 0.04 * e, 0];
    return p;
  }],
  stance: [3.0, (u) => { // look at the viewer, hands on hips
    const p = standPose(u, 0.6);
    const e = sm(0, 0.25, u) * (1 - sm(0.85, 1, u));
    ['L', 'R'].forEach((s) => {
      const sg = s === 'L' ? 1 : -1;
      set(p, 'upperArm' + s, lerp(p['upperArm' + s][0], 0.1, e), lerp(0, sg * -0.5, e), lerp(p['upperArm' + s][2], sg * 0.62, e));
      set(p, 'foreArm' + s, lerp(p['foreArm' + s][0], -1.45, e), 0, 0);
      hand(p, s, lerp(0.32, 0.5, e));
    });
    set(p, 'chest', lerp(p.chest[0], -0.07, e), 0, 0); set(p, 'head', lerp(p.head[0], -0.08, e), lerp(p.head[1], 0.0, e), lerp(p.head[2], 0.07, e));
    return p;
  }]
};
function blank0() { return standPose(0, 0.3); }
function airTuck() {
  const p = blank();
  ['L', 'R'].forEach((s) => {
    const sg = s === 'L' ? 1 : -1;
    set(p, 'upperArm' + s, -0.6, 0, sg * 0.9); set(p, 'foreArm' + s, -0.5, 0, 0); hand(p, s, 0.3);
    set(p, 'thigh' + s, -0.6, 0, sg * 0.08); set(p, 'shin' + s, 1.0, 0, 0); set(p, 'foot' + s, 0.4, 0, 0);
  });
  set(p, 'head', -0.1, 0, 0);
  return p;
}

/* ---------------- clip building ---------------- */
const _e = new THREE.Euler(); const _q = new THREE.Quaternion();
function buildClip(name, duration, poseAt, loop) {
  const fps = 30, n = Math.max(2, Math.round(duration * fps));
  const times = new Float32Array(n + 1);
  const quats = {}; ALL_BONES.forEach((b) => (quats[b] = new Float32Array((n + 1) * 4)));
  const hipsPos = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    const u = loop ? (i % n) / n : i / n;
    times[i] = (i / n) * duration;
    const p = poseAt(u);
    ALL_BONES.forEach((b) => {
      const e = p[b] || [0, 0, 0];
      _e.set(e[0], e[1], e[2], 'XYZ'); _q.setFromEuler(_e);
      quats[b].set([_q.x, _q.y, _q.z, _q.w], i * 4);
    });
    hipsPos.set(p.hipsPos, i * 3);
  }
  const tracks = ALL_BONES.map((b) => new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, quats[b]));
  tracks.push(new THREE.VectorKeyframeTrack('hips.position', times, hipsPos));
  return new THREE.AnimationClip(name, duration, tracks);
}

export function createClips() {
  const clips = {};
  clips.idle = buildClip('idle', 4, (u) => standPose(u), true);
  clips.walk = buildClip('walk', 1.0, (u) => walkPose(u, false), true);
  clips.run = buildClip('run', 1.0, (u) => walkPose(u, true), true);
  clips.fly = buildClip('fly', 1.6, flyPose, true);
  clips.hover = buildClip('hover', 2.6, hoverPose, true);
  clips.seated = buildClip('seated', 4, (u) => seatedPose(u), true);
  Object.entries(SPECIALS).forEach(([k, [dur, fn]]) => { clips[k] = buildClip(k, dur, fn, false); });
  return clips;
}

/* ---------------- animator: weight blending on AnimationMixer ---------------- */
export function createAnimator(rig) {
  const mixer = new THREE.AnimationMixer(rig);
  const clips = createClips();
  const actions = {}, w = {}, target = {}, resolvers = {};
  Object.entries(clips).forEach(([name, clip]) => {
    const a = mixer.clipAction(clip);
    a.enabled = true; a.setEffectiveWeight(0); a.play();
    if (!clip.name || SPECIALS[name]) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.paused = true; }
    actions[name] = a; w[name] = 0; target[name] = 0;
  });
  actions.idle.setEffectiveWeight(1); w.idle = 1; target.idle = 1;

  let special = null; let seatedFlag = false;
  const loco = { grounded: true, speed: 0, run: 0, air: 0 };

  mixer.addEventListener('finished', (e) => {
    const name = Object.keys(actions).find((k) => actions[k] === e.action);
    if (name && special === name) { special = null; }
    if (name && resolvers[name]) { resolvers[name](); delete resolvers[name]; }
  });

  function playOnce(name, { timeScale = 1 } = {}) {
    if (!actions[name]) return Promise.resolve();
    if (special && special !== name) { target[special] = 0; if (resolvers[special]) { resolvers[special](); delete resolvers[special]; } }
    const a = actions[name];
    a.reset(); a.paused = false; a.timeScale = timeScale; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play();
    special = name; target[name] = 1;
    return new Promise((res) => { resolvers[name] = res; });
  }
  function stopSpecial() {
    if (special) { target[special] = 0; if (resolvers[special]) { resolvers[special](); delete resolvers[special]; } special = null; }
  }
  /** speed: 0 idle .. 1 walk .. 2 run (continuous); air: 0 grounded .. 1 flying with fly01 body flight */
  function setLocomotion({ grounded, speed = 0, fly = 0 }) { loco.grounded = grounded; loco.speed = speed; loco.fly = fly; }

  let debug = null;
  function update(dt) {
    if (debug) {
      Object.keys(actions).forEach((n) => { const on = n === debug.name; w[n] = on ? 1 : 0; actions[n].paused = false; actions[n].setEffectiveWeight(w[n]); if (on) actions[n].time = debug.u * actions[n].getClip().duration; });
      mixer.update(0); return;
    }
    // base targets
    const names = ['idle', 'walk', 'run', 'hover', 'fly', 'seated'];
    names.forEach((n) => (target[n] = 0));
    Object.keys(SPECIALS).forEach((n) => { target[n] = n === special ? 1 : 0; });
    if (!special) {
      if (seatedFlag) target.seated = 1;
      else if (loco.grounded) {
        const s = Math.min(2, loco.speed);
        target.idle = Math.max(0, 1 - s * 1.6);
        target.walk = s < 1 ? Math.min(1, s * 1.6) : Math.max(0, 2 - s);
        target.run = Math.max(0, s - 1);
        const sum = target.idle + target.walk + target.run;
        if (sum > 0) { target.idle /= sum; target.walk /= sum; target.run /= sum; }
      } else {
        target.fly = loco.fly; target.hover = 1 - loco.fly;
      }
    }
    // keep a special's own target during its life
    const rate = 1 - Math.exp(-dt * 9);
    Object.keys(actions).forEach((n) => {
      w[n] += (target[n] - w[n]) * rate;
      if (w[n] < 0.002 && target[n] === 0) w[n] = 0;
      actions[n].setEffectiveWeight(w[n]);
    });
    // gait speed
    actions.walk.timeScale = 0.75 + Math.min(1, loco.speed) * 0.55;
    actions.run.timeScale = 0.95 + Math.max(0, loco.speed - 1) * 0.5;
    mixer.update(dt);
  }
  return { setSeated(v) { seatedFlag = !!v; }, scrub(name, u) { debug = name ? { name, u } : null; }, mixer, actions, clips, playOnce, stopSpecial, setLocomotion, update, isSpecial: () => special, weights: w };
}
