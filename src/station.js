import * as THREE from 'three';
import { makeHullTexture, makeWindowTexture, makeWindowTextureV, makeSolarTexture, glowSprite, mulberry32 } from './utils.js';
import { addUpdater } from './animations.js';
import { PROFILE } from './data.js';

export const STATION_RADIUS = 40; // used for camera collision

const NEON_BLUE = new THREE.Color('#4d8dff');
const NEON_PURPLE = new THREE.Color('#a45cff');
const NEON_CYAN = new THREE.Color('#5ff0ff');

/* ---------- shared materials ---------- */
function makeMaterials() {
  const hull = makeHullTexture(3);
  const hullMat = (rx = 2, ry = 2, tint = '#ffffff') => {
    const t = hull.clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({ map: t, color: tint, metalness: 0.82, roughness: 0.38, envMapIntensity: 1.1 });
  };
  const windows = makeWindowTexture(7);
  const windowsV = makeWindowTextureV(9);
  const winMat = (tex, rx, ry) => {
    const t = tex.clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({ color: '#0a0e26', emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 2.1, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide });
  };
  const neon = (c, i = 3) => new THREE.MeshStandardMaterial({ color: '#000000', emissive: c, emissiveIntensity: i, toneMapped: false });
  const solar = makeSolarTexture();
  return {
    hullMat, winMat, windows, windowsV, neon,
    dark: new THREE.MeshStandardMaterial({ color: '#242b45', metalness: 0.9, roughness: 0.45 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d8e2ff', metalness: 1, roughness: 0.18 }),
    gold: new THREE.MeshStandardMaterial({ color: '#d4a93a', metalness: 1, roughness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#8fb4ff', metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.32, clearcoat: 1, envMapIntensity: 2.5, side: THREE.DoubleSide, depthWrite: false }),
    solar: new THREE.MeshStandardMaterial({ map: solar, metalness: 0.85, roughness: 0.25, envMapIntensity: 1.6, side: THREE.DoubleSide }),
    solarBack: new THREE.MeshStandardMaterial({ color: '#8a93b3', metalness: 0.7, roughness: 0.5 })
  };
}

const shadow = (o, cast = true, recv = true) => { o.castShadow = cast; o.receiveShadow = recv; return o; };
const polar = (r, a, y = 0) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);

/* ---------- label sprite ---------- */
export function makeLabel(text, color = '#9fc0ff') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(8,10,36,0.72)';
  g.strokeStyle = color; g.lineWidth = 3;
  const r = 18;
  g.beginPath(); g.roundRect(6, 6, 500, 84, r); g.fill(); g.stroke();
  g.fillStyle = '#eaf0ff'; g.font = '600 34px "Segoe UI", system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text.toUpperCase(), 256, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.92 }));
  s.scale.set(7.2, 1.35, 1);
  return s;
}

/* ---------- cylindrical module ---------- */
function buildModule(M, { length, radius, label, panel, accent, tower = false, seed = 1 }) {
  const g = new THREE.Group();
  const start = 0;
  const body = shadow(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 40).rotateZ(Math.PI / 2), M.hullMat(length / 4, 2)));
  body.position.x = start + length / 2;
  g.add(body);

  // structural ribs
  const ribGeo = new THREE.TorusGeometry(radius + 0.06, 0.14, 8, 40).rotateY(Math.PI / 2);
  for (let x = 1.2; x < length - 0.5; x += 2.6) {
    const rib = shadow(new THREE.Mesh(ribGeo, M.dark), true, false);
    rib.position.x = start + x;
    g.add(rib);
  }

  // observation window strips (top arc + both sides)
  const arcLen = Math.PI * 0.55;
  [Math.PI / 2, Math.PI / 2 + 2.1, Math.PI / 2 - 2.1].forEach((center, i) => {
    const win = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.05, radius + 0.05, length - 2.2, 24, 1, true, center - arcLen / 2, arcLen).rotateZ(Math.PI / 2),
      M.winMat(M.windowsV, 1, (length - 2.2) / 14 + 0.2)
    );
    win.position.x = start + length / 2;
    win.rotation.x = 0;
    g.add(win);
  });

  // accent neon rings (unique material so hover can highlight it)
  const accentMat = M.neon(accent, 2.6);
  const ringGeo = new THREE.TorusGeometry(radius + 0.18, 0.06, 8, 48).rotateY(Math.PI / 2);
  [0.35, length - 0.35].forEach((x) => { const r = new THREE.Mesh(ringGeo, accentMat); r.position.x = start + x; g.add(r); });

  // inner collar (joins the ring)
  const collar = shadow(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius * 0.9, 2.4, 24).rotateZ(Math.PI / 2), M.dark));
  collar.position.x = start - 0.4;
  g.add(collar);

  // outer nose with glowing lens
  const nose = shadow(new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius, 1.5, 32).rotateZ(Math.PI / 2), M.hullMat(1, 1)));
  nose.position.x = start + length + 0.75;
  g.add(nose);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.48, 32).rotateY(Math.PI / 2), accentMat);
  lens.position.x = start + length + 1.52;
  g.add(lens);
  const flare = glowSprite(accent, radius * 5.2, 0.8);
  flare.position.x = start + length + 1.8;
  g.add(flare);

  // optional observation tower (inspired by tall station towers)
  if (tower) {
    const tw = new THREE.Group();
    const h = 7 + radius;
    const shaft = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.1, h, 20), M.hullMat(1, 2)));
    shaft.position.y = h / 2;
    const lit = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 1.12, h * 0.8, 20, 1, true), M.winMat(M.windows, 3, 1));
    lit.position.y = h * 0.42;
    const deck = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.9, 0.9, 24), M.hullMat(1, 1)));
    deck.position.y = h + 0.2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
    cap.position.y = h + 0.65;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 3.4, 8), M.chrome);
    mast.position.y = h + 2.2;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 12), M.neon('#ff4d7d', 4));
    beacon.position.y = h + 3.95;
    tw.add(shaft, lit, deck, cap, mast, beacon);
    tw.position.set(length * 0.55, radius - 0.4, 0);
    g.add(tw);
    g.userData.beacon = beacon;
  }

  const lbl = makeLabel(label, '#' + accent.getHexString());
  lbl.position.set(length * 0.5, radius + (tower ? 14 : 3.2), 0);
  g.add(lbl);

  g.userData = { ...g.userData, type: 'module', panel, label, accentMat, lbl, hover: 0, focusLocal: new THREE.Vector3(length * 0.5, 0, 0), length, radius };
  return g;
}

/* ---------- solar array wing ---------- */
function buildWing(M, w = 7, l = 12) {
  const g = new THREE.Group();
  const panel = shadow(new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, l), [M.solarBack, M.solarBack, M.solar, M.solarBack, M.solarBack, M.solarBack]));
  panel.geometry.groupsNeedUpdate = true;
  panel.material = [M.solarBack, M.solarBack, M.solar, M.solarBack, M.solarBack, M.solarBack];
  g.add(panel);
  const frame = shadow(new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.2, 0.3), M.gold));
  frame.position.z = -l / 2; g.add(frame);
  const frame2 = frame.clone(); frame2.position.z = l / 2; g.add(frame2);
  const spine = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, l), M.chrome)); g.add(spine);
  return g;
}

/* ---------- dish antenna ---------- */
function buildDish(M, s = 1) {
  const g = new THREE.Group();
  const dish = shadow(new THREE.Mesh(new THREE.SphereGeometry(2 * s, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.32), M.chrome));
  dish.material = M.chrome.clone(); dish.material.side = THREE.DoubleSide;
  dish.rotation.x = Math.PI; dish.position.y = 1.3 * s;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * s, 0.05 * s, 1.5 * s, 8), M.chrome);
  arm.position.y = 2.1 * s;
  const feed = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 10, 10), M.neon('#5ff0ff', 3));
  feed.position.y = 2.9 * s;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 1.4 * s, 12), M.dark);
  mast.position.y = 0.7 * s;
  g.add(dish, arm, feed, mast);
  return g;
}

/* ================= MAIN BUILDER ================= */
export function createStation(scene) {
  const M = makeMaterials();
  const station = new THREE.Group();
  station.name = 'station';
  const ringAssembly = new THREE.Group(); // rotates slowly
  station.add(ringAssembly);
  const interactive = [];
  const blinkers = [];

  /* ---- main ring (lathe cross-section) ---- */
  const profile = [
    [9.6, -1.0], [10.6, -1.7], [15.0, -1.7], [16.2, -1.0], [16.5, 0.3], [16.1, 1.15], [15.3, 1.25], [15.1, 0.7],
    [11.3, 0.7], [11.0, 1.25], [10.1, 1.25], [9.6, 0.5], [9.6, -1.0]
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const ringMat = M.hullMat(14, 1);
  ringMat.side = THREE.DoubleSide;
  const ring = shadow(new THREE.Mesh(new THREE.LatheGeometry(profile, 128), ringMat));
  ringAssembly.add(ring);

  // lit window band around the outer wall
  const band = new THREE.Mesh(new THREE.CylinderGeometry(16.47, 16.47, 1.0, 160, 1, true), M.winMat(M.windows, 26, 1));
  band.position.y = -0.35;
  ringAssembly.add(band);
  // neon trim
  const trimBlue = new THREE.Mesh(new THREE.TorusGeometry(16.3, 0.07, 8, 160).rotateX(Math.PI / 2), M.neon(NEON_BLUE, 3.2));
  trimBlue.position.y = 0.55; ringAssembly.add(trimBlue);
  const trimPurple = new THREE.Mesh(new THREE.TorusGeometry(15.4, 0.06, 8, 160).rotateX(Math.PI / 2), M.neon(NEON_PURPLE, 3.2));
  trimPurple.position.y = 1.25; ringAssembly.add(trimPurple);
  const trimLow = new THREE.Mesh(new THREE.TorusGeometry(15.4, 0.06, 8, 160).rotateX(Math.PI / 2), M.neon(NEON_CYAN, 2.4));
  trimLow.position.y = -1.7; ringAssembly.add(trimLow);

  // inner deck disc + radial spokes (illuminated corridors)
  const deck = shadow(new THREE.Mesh(new THREE.CylinderGeometry(10.8, 10.8, 0.5, 96), M.hullMat(6, 6, '#c8d0e8')));
  deck.position.y = 0.2; ringAssembly.add(deck);
  const spokeGeo = new THREE.BoxGeometry(6.4, 0.9, 1.1);
  const spokeStrip = new THREE.BoxGeometry(6.0, 0.05, 0.22);
  const stripMat = M.neon(NEON_BLUE, 2.8);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * (Math.PI / 4);
    const sp = shadow(new THREE.Mesh(spokeGeo, M.hullMat(2, 1)));
    sp.position.copy(polar(8.9, a, 0.65)); sp.rotation.y = -a; ringAssembly.add(sp);
    const st = new THREE.Mesh(spokeStrip, stripMat);
    st.position.copy(polar(8.9, a, 1.13)); st.rotation.y = -a; ringAssembly.add(st);
    const wn = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.28, 1.14), M.winMat(M.windows, 3, 1));
    wn.position.copy(polar(8.9, a, 0.7)); wn.rotation.y = -a; ringAssembly.add(wn);
  }

  // deck greebles (instanced detail)
  {
    const rand = mulberry32(42);
    const n = 420;
    const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M.hullMat(1, 1, '#aab4d4'), n);
    inst.castShadow = true; inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const lampGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    const lamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fb0ff').multiplyScalar(3), toneMapped: false }), 160);
    const lamps2 = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#c08bff').multiplyScalar(3), toneMapped: false }), 120);
    let li = 0, li2 = 0;
    for (let i = 0; i < n; i++) {
      const outer = rand() > 0.35;
      const r = outer ? 11.6 + rand() * 3.3 : 5.5 + rand() * 4.8;
      const a = rand() * Math.PI * 2;
      const sx = 0.3 + rand() * 1.3, sz = 0.3 + rand() * 1.3, sy = 0.1 + rand() * 0.5;
      const baseY = outer ? 0.7 : 0.45;
      dummy.position.copy(polar(r, a, baseY + sy / 2));
      dummy.rotation.set(0, -a + (rand() > 0.5 ? 0 : Math.PI / 2), 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix(); inst.setMatrixAt(i, dummy.matrix);
      if (rand() > 0.5 && li < 160) {
        dummy.position.y = baseY + sy + 0.06; dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
        lamps.setMatrixAt(li++, dummy.matrix);
      } else if (li2 < 120) {
        dummy.position.y = baseY + sy + 0.06; dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
        lamps2.setMatrixAt(li2++, dummy.matrix);
      }
    }
    lamps.count = li; lamps2.count = li2;
    ringAssembly.add(inst, lamps, lamps2);
    blinkers.push({ mat: lamps.material, base: new THREE.Color('#7fb0ff'), phase: 0 }, { mat: lamps2.material, base: new THREE.Color('#c08bff'), phase: 1.7 });
  }

  /* ---- central command hub (static, counter-rotating to ring) ---- */
  const hub = new THREE.Group();
  station.add(hub);
  const tiers = [
    [6.4, 6.0, 1.2, 1.3], [5.0, 4.6, 1.1, 2.4], [3.6, 3.3, 1.2, 3.55], [2.7, 2.5, 1.8, 5.05]
  ];
  tiers.forEach(([rt, rb, h, y], i) => {
    const t = shadow(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 64), M.hullMat(5 - i, 1)));
    t.position.y = y; hub.add(t);
    const lit = new THREE.Mesh(new THREE.CylinderGeometry(rt + 0.02, rb + 0.02, h * 0.28, 64, 1, true), M.winMat(M.windows, 12 - i * 2, 1));
    lit.position.y = y + h * 0.05; hub.add(lit);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(rt + 0.03, 0.05, 6, 96).rotateX(Math.PI / 2), M.neon(i % 2 ? NEON_PURPLE : NEON_BLUE, 3));
    edge.position.y = y + h / 2; hub.add(edge);
  });
  // command center dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.45, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
  dome.position.y = 5.95; hub.add(dome);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 2), M.neon(NEON_CYAN, 2.5));
  core.position.y = 6.3; hub.add(core);
  const coreGlow = glowSprite('#7fb0ff', 9, 0.8); coreGlow.position.y = 6.3; hub.add(coreGlow);
  // command center interactive hit (Mission Control)
  const hubHit = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 7, 24), new THREE.MeshBasicMaterial({ visible: false }));
  hubHit.position.y = 3.6;
  const hubGroup = new THREE.Group();
  hubGroup.add(hubHit);
  hubGroup.userData = { type: 'module', panel: 'mission', label: 'Command Center', hover: 0, accentMat: M.neon(NEON_CYAN, 2.5), focusLocal: new THREE.Vector3(0, 4, 0), radius: 5 };
  hub.add(hubGroup);
  interactive.push(hubGroup);

  // spire + antennas
  const spire = new THREE.Group();
  const spireParts = [[0.5, 1.0, 2.2], [0.38, 0.5, 2.2], [0.26, 0.38, 2.2], [0.16, 0.26, 2.4], [0.08, 0.16, 2.6]];
  let sy = 6.9;
  spireParts.forEach(([rt, rb, h], i) => {
    const s = shadow(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 20), i % 2 ? M.chrome : M.hullMat(1, 1)));
    s.position.y = sy + h / 2; spire.add(s);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(rb + 0.05, 0.05, 6, 24).rotateX(Math.PI / 2), M.neon(i % 2 ? NEON_PURPLE : NEON_BLUE, 3));
    collar.position.y = sy + 0.05; spire.add(collar);
    sy += h;
  });
  const topBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), M.neon('#ff4d7d', 5));
  topBeacon.position.y = sy + 0.3; spire.add(topBeacon);
  const topGlow = glowSprite('#ff6a98', 3.4, 0.9); topGlow.position.y = sy + 0.3; spire.add(topGlow);
  blinkers.push({ mesh: topBeacon, glow: topGlow, phase: 0, rate: 2.2 });
  hub.add(spire);

  // lower hub (underside like a docking spindle + reactor)
  const lowerTiers = [[6.0, 4.2, 2.0, -2.7], [4.2, 3.0, 2.0, -4.6], [3.0, 1.6, 1.8, -6.4]];
  lowerTiers.forEach(([rt, rb, h, y], i) => {
    const t = shadow(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 48), M.hullMat(4, 1, '#b9c2dd')));
    t.position.y = y; hub.add(t);
    const e = new THREE.Mesh(new THREE.TorusGeometry(rb + 0.03, 0.05, 6, 64).rotateX(Math.PI / 2), M.neon(NEON_PURPLE, 3));
    e.position.y = y - h / 2; hub.add(e);
  });
  const reactor = new THREE.Mesh(new THREE.SphereGeometry(1.2, 24, 16), M.neon('#8f7bff', 3.2));
  reactor.position.y = -7.8; hub.add(reactor);
  const reactorGlow = glowSprite('#8f6bff', 12, 0.95); reactorGlow.position.y = -7.8; hub.add(reactorGlow);
  // four hanging thruster pods (like the hanging pods in the concept)
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const pod = new THREE.Group();
    const cyl = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 3.6, 16), M.hullMat(1, 1)));
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.3, 16), M.neon(NEON_BLUE, 3.5));
    nozzle.position.y = -1.9;
    const gl = glowSprite('#5b8cff', 4, 0.8); gl.position.y = -2.2;
    pod.add(cyl, nozzle, gl);
    pod.position.copy(polar(13.2, a, -3.6));
    ringAssembly.add(pod);
    const strut = shadow(new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, 0.4), M.dark));
    strut.position.copy(polar(10.2, a, -1.6)); strut.rotation.y = -a; strut.rotation.z = -0.1; ringAssembly.add(strut);
  }

  /* ---- modules ---- */
  const defs = [
    { a: 0, length: 17, radius: 2.1, label: 'Education Module', panel: 'education', accent: NEON_BLUE, tower: true },
    { a: 45, length: 10, radius: 1.4, label: 'Soft Skills Habitat', panel: 'softskills', accent: new THREE.Color('#ff9ad5') },
    { a: 90, length: 17, radius: 2.1, label: 'Internship Bay', panel: 'internship', accent: NEON_PURPLE, tower: true },
    { a: 135, length: 10, radius: 1.4, label: 'Comms Module', panel: 'personal', accent: NEON_CYAN },
    { a: 180, length: 17, radius: 2.1, label: 'Certificates Vault', panel: 'certificates', accent: new THREE.Color('#ffd166') },
    { a: 225, length: 10, radius: 1.4, label: 'Recreation Deck', panel: 'personal', accent: new THREE.Color('#7dffb0') },
    { a: 270, length: 13, radius: 1.8, label: 'GitHub Data Core', panel: 'github', accent: new THREE.Color('#8aa4ff') },
    { a: 315, length: 13, radius: 1.8, label: 'Contact Array', panel: 'contact', accent: new THREE.Color('#ff7be0') }
  ];
  const modules = [];
  defs.forEach((d, i) => {
    const m = buildModule(M, { ...d, seed: i });
    const a = (d.a * Math.PI) / 180;
    m.position.copy(polar(15.8, a, -0.1));
    m.rotation.y = -a;
    ringAssembly.add(m);
    modules.push(m);
    interactive.push(m);
  });

  // contact array: comm dishes on the contact module
  const contactMod = modules[7];
  const dishA = buildDish(M, 1.2); dishA.position.set(6, 1.7, 0); contactMod.add(dishA);
  const dishB = buildDish(M, 0.8); dishB.position.set(10, 1.5, 0.2); dishB.rotation.z = 0.35; contactMod.add(dishB);
  // comm dishes on hub
  [0.8, 2.4, 4.0, 5.6].forEach((ang, i) => {
    if (i % 2) return;
    const d = buildDish(M, 0.9);
    d.position.copy(polar(5.0, ang + 0.4, 3.3)); d.rotation.z = -0.4; d.rotation.y = -ang;
    hub.add(d);
  });

  // solar wings on the long modules (ISS-style, perpendicular to the module)
  [0, 2, 4].forEach((idx) => {
    const m = modules[idx];
    [-1, 1].forEach((side) => {
      const w = buildWing(M, 6, 9);
      w.position.set(m.userData.length * 0.5, 0, side * (m.userData.radius + 4.7));
      m.add(w);
      const arm = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 2.2, 10).rotateX(Math.PI / 2), M.chrome));
      arm.position.set(m.userData.length * 0.5, 0, side * (m.userData.radius + 0.3)); m.add(arm);
    });
  });

  // tall solar masts rising from the ring (4 large sun-tracking arrays)
  const trackers = [];
  for (let i = 0; i < 4; i++) {
    const a = (22.5 + i * 90) * Math.PI / 180;
    const mast = new THREE.Group();
    const post = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 8.5, 12), M.hullMat(1, 2)));
    post.position.y = 4.2; mast.add(post);
    const head = new THREE.Group(); head.position.y = 8.6; mast.add(head);
    const boom = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 17), M.chrome)); head.add(boom);
    [-1, 1].forEach((s) => {
      const w = buildWing(M, 6.5, 7.5);
      w.position.z = s * 4.6; head.add(w);
    });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), M.neon(NEON_CYAN, 4)); lamp.position.y = 0.6; head.add(lamp);
    head.rotation.x = 0; head.rotation.y = 0;
    mast.position.copy(polar(14.3, a, 1.2));
    mast.rotation.y = -a;
    head.rotation.z = 0.3;
    ringAssembly.add(mast);
    trackers.push(head);
  }

  /* ---- docking ports around the ring ---- */
  for (let i = 0; i < 4; i++) {
    const a = (67.5 + i * 90) * Math.PI / 180;
    const port = new THREE.Group();
    const tube = shadow(new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 3.0, 24).rotateZ(Math.PI / 2), M.hullMat(1, 1)));
    tube.position.x = 1.5;
    const flange = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 32).rotateY(Math.PI / 2), M.neon(NEON_CYAN, 3));
    flange.position.x = 3.05;
    const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24).rotateY(Math.PI / 2), M.dark);
    hatch.position.x = 3.03;
    port.add(tube, flange, hatch);
    port.position.copy(polar(16.1, a, -0.2)); port.rotation.y = -a;
    ringAssembly.add(port);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), M.neon(i % 2 ? '#5bffa0' : '#ff7a7a', 4));
    lamp.position.set(2.0, 1.3, 0); port.add(lamp);
    blinkers.push({ mesh: lamp, phase: i * 1.3, rate: 1.6 });
  }

  /* ---- docking platform + parking area ---- */
  const dockAngle = (157.5 * Math.PI) / 180;
  const dockAnchor = new THREE.Group();
  dockAnchor.position.copy(polar(16.2, dockAngle, -1.4));
  dockAnchor.rotation.y = -dockAngle;
  ringAssembly.add(dockAnchor);
  const gantry = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 8.4, 16).rotateZ(Math.PI / 2), M.hullMat(4, 1)));
  gantry.position.x = 4.2; dockAnchor.add(gantry);
  const gantryLit = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 6.6, 16, 1, true).rotateZ(Math.PI / 2), M.winMat(M.windows, 6, 1));
  gantryLit.position.x = 4.2; dockAnchor.add(gantryLit);
  const padRoot = new THREE.Group(); padRoot.position.set(19, -1.2, 0); dockAnchor.add(padRoot);
  const pad = shadow(new THREE.Mesh(new THREE.CylinderGeometry(13.4, 14.2, 0.9, 6), M.hullMat(3, 3, '#c0c8e0')));
  padRoot.add(pad);
  const padRing = new THREE.Mesh(new THREE.TorusGeometry(10.2, 0.07, 8, 64).rotateX(Math.PI / 2), M.neon(NEON_CYAN, 3));
  padRing.position.y = 0.48; padRoot.add(padRing);
  const padCross = new THREE.Mesh(new THREE.BoxGeometry(22, 0.03, 0.18), M.neon(NEON_BLUE, 2.6)); padCross.position.y = 0.47; padRoot.add(padCross);
  const padCross2 = padCross.clone(); padCross2.rotation.y = Math.PI / 2; padRoot.add(padCross2);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.5, 8), M.neon(i % 2 ? NEON_PURPLE : NEON_BLUE, 3.5));
    l.position.copy(polar(12.4, a, 0.6)); padRoot.add(l);
    blinkers.push({ mesh: l, phase: i * 0.6, rate: 1.1 });
  }
  const pole = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 3, 12), M.dark)); pole.position.y = -1.9; padRoot.add(pole);
  const padLabel = makeLabel('Docking Platform', '#5ff0ff'); padLabel.position.set(0, 14, 0); padLabel.scale.set(4.6, 0.86, 1); padRoot.add(padLabel);
  const parkingSlot = new THREE.Object3D(); parkingSlot.position.set(-3.4, 0.45, -6.4); padRoot.add(parkingSlot);

  scene.add(station);

  /* ---- animation ---- */
  addUpdater((dt, t) => {
    ringAssembly.rotation.y += dt * 0.018;
    hub.rotation.y -= dt * 0.006;
    core.rotation.y += dt * 0.6;
    trackers.forEach((h, i) => { h.rotation.z = 0.3 + Math.sin(t * 0.08 + i) * 0.12; });
    blinkers.forEach((b) => {
      if (b.mat) {
        const k = 1.6 + Math.sin(t * 1.4 + b.phase) * 1.3;
        b.mat.color.copy(b.base).multiplyScalar(k);
      } else if (b.mesh) {
        const on = (Math.sin(t * (b.rate || 2) + b.phase) > 0.2) ? 1 : 0.15;
        b.mesh.scale.setScalar(0.6 + on * 0.6);
        if (b.glow) b.glow.material.opacity = 0.15 + on * 0.85;
      }
    });
    // hover highlight
    interactive.forEach((m) => {
      const u = m.userData;
      u.hover += ((u.hovered ? 1 : 0) - u.hover) * Math.min(1, dt * 8);
      u.accentMat.emissiveIntensity = 2.6 + u.hover * 4;
      if (u.lbl) { u.lbl.scale.set(7.2 * (1 + u.hover * 0.22), 1.35 * (1 + u.hover * 0.22), 1); u.lbl.material.opacity = 0.75 + u.hover * 0.25; }
    });
    core.material.emissiveIntensity = 2.2 + Math.sin(t * 2) * 0.6;
    reactor.material.emissiveIntensity = 2.6 + Math.sin(t * 1.5) * 0.8;
  });

  return { group: station, ringAssembly, hub, interactive, parkingSlot, modules, padRoot, dockAnchor, PAD_TOP: 0.45, PAD_WALK_RADIUS: 10.2 };
}
