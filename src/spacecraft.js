import * as THREE from 'three';
import { makeHullTexture, glowSprite } from './utils.js';
import { addUpdater } from './animations.js';

let sharedMats;
function mats() {
  if (sharedMats) return sharedMats;
  const tex = makeHullTexture(21);
  tex.repeat.set(2, 1);
  sharedMats = {
    hull: new THREE.MeshStandardMaterial({ map: tex, color: '#e6ecff', metalness: 0.85, roughness: 0.26, envMapIntensity: 1.3 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1b2140', metalness: 0.9, roughness: 0.4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#0e1d55', emissive: '#2a4cff', emissiveIntensity: 0.45, metalness: 0.2, roughness: 0.04, clearcoat: 1, envMapIntensity: 3 }),
    wing: new THREE.MeshStandardMaterial({ color: '#c3cbe6', metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide, envMapIntensity: 1.2 }),
    stripe: (c) => new THREE.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: 3, toneMapped: false }),
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color('#6f9bff').multiplyScalar(1.6), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  };
  return sharedMats;
}

const shadow = (o) => { o.castShadow = true; o.receiveShadow = true; return o; };

/**
 * Detailed procedural spacecraft. Nose points to +X. Length ~11 units at scale 1.
 */
export function buildShip({ scale = 1, accent = '#a45cff', engine = '#5b8cff', landing = false } = {}) {
  const M = mats();
  const ship = new THREE.Group();

  // fuselage (lathe profile along Y, rotated to X)
  const prof = [[0.0, -4.4], [0.55, -4.3], [1.05, -3.6], [1.3, -2.0], [1.28, 0.8], [1.05, 2.6], [0.62, 4.0], [0.28, 5.0], [0.0, 5.5]].map(([r, y]) => new THREE.Vector2(r, y));
  const fus = new THREE.LatheGeometry(prof, 40).rotateZ(-Math.PI / 2).scale(1, 0.62, 1.05);
  ship.add(shadow(new THREE.Mesh(fus, M.hull)));

  // dorsal spine + intake
  const spine = shadow(new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.35, 0.7), M.dark));
  spine.position.set(-1.3, 0.78, 0); ship.add(spine);

  // cockpit canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), M.glass);
  canopy.scale.set(1.9, 0.55, 0.72); canopy.position.set(2.5, 0.42, 0); ship.add(canopy);

  // wings (swept, extruded) with tip lights
  const wShape = new THREE.Shape();
  wShape.moveTo(1.6, 0); wShape.lineTo(-1.2, 5.0); wShape.lineTo(-3.0, 5.0); wShape.lineTo(-2.4, 0.6); wShape.lineTo(-3.4, 0); wShape.closePath();
  const wGeo = new THREE.ExtrudeGeometry(wShape, { depth: 0.14, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 1 }).rotateX(-Math.PI / 2);
  [1, -1].forEach((s) => {
    const w = shadow(new THREE.Mesh(wGeo, M.wing));
    w.scale.z = s; w.position.y = -0.15; ship.add(w);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), M.stripe(s > 0 ? '#5bffa0' : '#ff6b6b'));
    tip.position.set(-2.1, -0.08, s * 5.05); ship.add(tip);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.03, 0.12), M.stripe(accent));
    stripe.position.set(-1.4, 0.0, s * 2.6); stripe.rotation.y = s * -0.55; ship.add(stripe);
  });

  // tail fin
  const fShape = new THREE.Shape();
  fShape.moveTo(0, 0); fShape.lineTo(-1.9, 0); fShape.lineTo(-3.0, 2.2); fShape.lineTo(-2.2, 2.2); fShape.closePath();
  const fin = shadow(new THREE.Mesh(new THREE.ExtrudeGeometry(fShape, { depth: 0.12, bevelEnabled: false }), M.hull));
  fin.position.set(-1.6, 0.4, -0.06); ship.add(fin);
  const finStripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.16), M.stripe(accent));
  finStripe.position.set(-3.2, 2.0, 0); finStripe.rotation.z = 1.0; ship.add(finStripe);

  // twin engines + glow
  const flames = [];
  [0.85, -0.85].forEach((z) => {
    const eng = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 2.4, 20).rotateZ(Math.PI / 2), M.dark));
    eng.position.set(-4.0, -0.1, z); ship.add(eng);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.06, 8, 20).rotateY(Math.PI / 2), M.stripe(engine));
    ring.position.set(-5.2, -0.1, z); ship.add(ring);
    const core = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20).rotateY(-Math.PI / 2), M.stripe(engine));
    core.position.set(-5.19, -0.1, z); ship.add(core);
    const g = glowSprite(engine, 3.2, 0.9); g.position.set(-5.5, -0.1, z); ship.add(g);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.4, 4.2, 14, 1, true).rotateZ(Math.PI / 2), M.flame);
    flame.position.set(-7.4, -0.1, z); ship.add(flame);
    flames.push({ flame, g });
  });

  // nav glow underbelly
  const belly = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.04, 0.14), M.stripe(accent));
  belly.position.set(0.3, -0.62, 0); ship.add(belly);

  if (landing) {
    [[1.8, 0], [-1.8, 0.9], [-1.8, -0.9]].forEach(([x, z]) => {
      const leg = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.9, 8), M.dark));
      leg.position.set(x, -0.85, z); ship.add(leg);
      const foot = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.08, 12), M.dark));
      foot.position.set(x, -1.3, z); ship.add(foot);
    });
  }

  ship.scale.setScalar(scale);
  ship.userData.flames = flames;
  return ship;
}

export function createSpacecraft(scene, station) {
  const ships = [];

  // parked hero ship on the docking platform
  const parked = buildShip({ scale: 0.9, accent: '#a45cff', engine: '#4d7cff', landing: true });
  parked.position.set(0, 1.45, 0);
  parked.rotation.y = 0.35; // nose pointing outward, away from the station
  station.parkingSlot.add(parked); parked.visible = false; // the Commander's jet now occupies the pad
  parked.userData.flames.forEach((f) => { f.flame.visible = false; f.g.material.opacity = 0.35; });

  // patrol ships on smooth orbits
  const routes = [
    { r: 62, y: 6, speed: 0.045, tilt: 0.12, phase: 0, scale: 0.7, accent: '#5ff0ff', engine: '#5b8cff' },
    { r: 78, y: -12, speed: -0.032, tilt: -0.18, phase: 2.2, scale: 0.55, accent: '#ff7be0', engine: '#b06bff' },
    { r: 72, y: 18, speed: 0.058, tilt: 0.08, phase: 4.1, scale: 0.42, accent: '#ffd166', engine: '#7fb0ff' }
  ];
  routes.forEach((rt) => {
    const s = buildShip(rt);
    scene.add(s);
    ships.push({ ship: s, ...rt });
  });

  const tmp = new THREE.Vector3(), next = new THREE.Vector3();
  const pos = (rt, t, out) => {
    const a = rt.phase + t * rt.speed;
    return out.set(Math.cos(a) * rt.r, rt.y + Math.sin(a * 2 + rt.phase) * 4, Math.sin(a) * rt.r * (1 + rt.tilt));
  };

  addUpdater((dt, t) => {
    ships.forEach((s) => {
      pos(s, t, tmp);
      pos(s, t + 0.2, next);
      s.ship.position.copy(tmp);
      s.ship.lookAt(next);
      s.ship.rotateY(-Math.PI / 2); // model nose is +X, lookAt aims +Z
      s.ship.rotateX(Math.sin(t * 0.5 + s.phase) * 0.12);
      s.ship.userData.flames.forEach((f, i) => {
        const fl = 0.85 + Math.sin(t * 30 + i * 2 + s.phase) * 0.15;
        f.flame.scale.set(fl, 1, 1);
        f.g.material.opacity = 0.75 + fl * 0.2;
      });
    });
    // idle hover on the parked ship
    parked.position.y = 1.45 + Math.sin(t * 0.9) * 0.05;
  });

  return { parked, ships };
}
