// Lightweight animation registry + tween helper so the main loop stays tiny.
import * as THREE from 'three';

const updaters = new Set();
const tweens = new Set();

export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Register a per-frame callback (dt seconds, elapsed seconds). Returns a remover. */
export function addUpdater(fn) {
  updaters.add(fn);
  return () => updaters.delete(fn);
}

/** Tween camera position + orbit target together. */
export function tweenCamera(camera, controls, toPos, toTarget, duration = 1.8, onDone) {
  const fromPos = camera.position.clone();
  const fromTarget = controls.target.clone();
  const tw = { t: 0, duration, fromPos, fromTarget, toPos: toPos.clone(), toTarget: toTarget.clone(), camera, controls, onDone };
  // cancel previous camera tweens
  tweens.forEach((o) => { if (o.camera) tweens.delete(o); });
  tweens.add(tw);
  return tw;
}

export function cancelCameraTweens() {
  tweens.forEach((o) => { if (o.camera) tweens.delete(o); });
}

export function isTweening() {
  return tweens.size > 0;
}

/** Generic number tween. */
export function tween(duration, onUpdate, onDone) {
  const tw = { t: 0, duration, onUpdate, onDone };
  tweens.add(tw);
  return tw;
}

export function updateAnimations(dt, elapsed, rawDt = dt) {
  updaters.forEach((fn) => fn(dt, elapsed));
  tweens.forEach((tw) => {
    tw.t += rawDt;
    const k = Math.min(1, tw.t / tw.duration);
    const e = easeInOutCubic(k);
    if (tw.camera) {
      tw.camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
      tw.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    } else if (tw.onUpdate) {
      tw.onUpdate(e);
    }
    if (k >= 1) {
      tweens.delete(tw);
      if (tw.onDone) tw.onDone();
    }
  });
}

export { THREE };
