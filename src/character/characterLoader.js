import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mulberry32 } from '../utils.js';

export const HERO_SCALE = 1.9;
export const BONE_NAMES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'
];
export const FINGERS = ['i', 'm', 'r', 'p', 't']; // index, middle, ring, pinky, thumb

/* ---------------- textures ---------------- */
function circuitTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
  const rand = mulberry32(5);
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 26; i++) {
      let x = rand() * 512, y = rand() * 512, a = (Math.floor(rand() * 6) * Math.PI) / 3 + Math.PI / 6;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        const len = 30 + rand() * 70;
        x += Math.cos(a) * len; y += Math.sin(a) * len; g.lineTo(x, y);
        a += (rand() > 0.5 ? 1 : -1) * (Math.PI / 3);
      }
      if (pass === 0) { g.strokeStyle = '#2f78ff'; g.lineWidth = 5; g.shadowColor = '#5aa8ff'; g.shadowBlur = 10; }
      else { g.strokeStyle = '#bfe0ff'; g.lineWidth = 1.4; g.shadowBlur = 0; }
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1, 1);
  return t;
}
function scaleBumpTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  const rand = mulberry32(9);
  const R = 14, h = R * Math.sqrt(3);
  for (let row = -1; row < 256 / h + 1; row++) {
    for (let col = -1; col < 256 / (R * 1.5) + 1; col++) {
      const x = col * R * 1.5, y = row * h + (col % 2 ? h / 2 : 0);
      const v = 110 + rand() * 60;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.beginPath();
      for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; g.lineTo(x + Math.cos(a) * (R - 1.2), y + Math.sin(a) * (R - 1.2)); }
      g.closePath(); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
  return t;
}

/* ---------------- materials ---------------- */
export function makeHeroMaterials() {
  const circuit = circuitTexture();
  const bump = scaleBumpTexture();
  return {
    circuit,
    suit: new THREE.MeshStandardMaterial({ color: '#070a14', metalness: 0.5, roughness: 0.42, bumpMap: bump, bumpScale: 0.9, emissive: '#ffffff', emissiveMap: circuit, emissiveIntensity: 0.3, envMapIntensity: 0.8 }),
    armor: new THREE.MeshStandardMaterial({ color: '#141a30', metalness: 0.92, roughness: 0.24, bumpMap: bump, bumpScale: 0.5, envMapIntensity: 1.6 }),
    glove: new THREE.MeshStandardMaterial({ color: '#080b16', metalness: 0.45, roughness: 0.5, envMapIntensity: 1 }),
    glow: new THREE.MeshStandardMaterial({ color: '#000', emissive: '#3d8bff', emissiveIntensity: 3.4, toneMapped: false }),
    glowSoft: new THREE.MeshStandardMaterial({ color: '#000', emissive: '#7a5cff', emissiveIntensity: 2.4, toneMapped: false }),
    skin: new THREE.MeshStandardMaterial({ color: '#a96f48', roughness: 0.55, metalness: 0 }),
    hair: new THREE.MeshStandardMaterial({ color: '#0d0907', roughness: 0.5, metalness: 0.1 }),
    mask: new THREE.MeshStandardMaterial({ color: '#0a0d18', roughness: 0.3, metalness: 0.75, envMapIntensity: 1.5 }),
    visor: new THREE.MeshStandardMaterial({ color: '#000', emissive: '#6fd2ff', emissiveIntensity: 5, toneMapped: false }),
    gold: new THREE.MeshStandardMaterial({ color: '#b48a3a', metalness: 1, roughness: 0.3 }),
    eyeW: new THREE.MeshStandardMaterial({ color: '#efe9e2', roughness: 0.3 }),
    iris: new THREE.MeshStandardMaterial({ color: '#2a170d', roughness: 0.25 }),
    brow: new THREE.MeshStandardMaterial({ color: '#120b08', roughness: 0.8 })
  };
}

/* ---------------- geometry helpers ---------------- */
const cyl = (rt, rb, h, seg = 20) => new THREE.CylinderGeometry(rt, rb, h, seg);
function add(parent, geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rot) m.rotation.set(...o.rot);
  if (o.scale) m.scale.set(...o.scale);
  m.castShadow = true; m.receiveShadow = o.receive !== false;
  parent.add(m);
  return m;
}
function bone(name, parent, x, y, z) {
  const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z);
  if (parent) parent.add(b);
  return b;
}

// Point on a tapered elliptical cylinder surface (angle 0 = front +Z).
function surf(spec, y, ang) {
  const k = (y - (spec.cy - spec.h / 2)) / spec.h;
  const r = (spec.rb + (spec.rt - spec.rb) * Math.min(1, Math.max(0, k))) * 1.035;
  return new THREE.Vector3(spec.sx * r * Math.sin(ang), y, spec.sz * r * Math.cos(ang));
}
// Merge thin glowing "circuit" tubes along polylines into one mesh.
function glowLines(parent, polylines, mat, radius = 0.0042) {
  const geos = [];
  const up = new THREE.Vector3(0, 1, 0);
  polylines.forEach((pts) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dir = b.clone().sub(a); const len = dir.length();
      if (len < 1e-4) continue;
      const g = new THREE.CylinderGeometry(radius, radius, len, 5, 1);
      const q = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
      g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
      geos.push(g);
      const s = new THREE.SphereGeometry(radius * 1.25, 5, 4); s.translate(b.x, b.y, b.z); geos.push(s);
    }
  });
  if (!geos.length) return null;
  const m = new THREE.Mesh(mergeGeometries(geos), mat);
  parent.add(m);
  return m;
}
// jagged polyline on a cylinder: entries are [y, angle]
const onSurf = (spec, pairs) => pairs.map(([y, a]) => surf(spec, y, a));

/* ================= PROCEDURAL COMMANDER ================= */
export function buildProceduralCommander() {
  const M = makeHeroMaterials();
  const rig = new THREE.Group(); rig.name = 'commanderRig';
  const B = {};
  const mk = (n, p, x, y, z) => (B[n] = bone(n, p, x, y, z));

  /* --- skeleton --- */
  mk('hips', rig, 0, 0.95, 0);
  mk('spine', B.hips, 0, 0.06, 0);
  mk('chest', B.spine, 0, 0.16, 0);
  mk('neck', B.chest, 0, 0.27, 0);
  mk('head', B.neck, 0, 0.07, 0);
  [['L', 1], ['R', -1]].forEach(([s, sg]) => {
    mk('upperArm' + s, B.chest, sg * 0.215, 0.2, 0);
    mk('foreArm' + s, B['upperArm' + s], 0, -0.29, 0);
    mk('hand' + s, B['foreArm' + s], 0, -0.26, 0);
    mk('thigh' + s, B.hips, sg * 0.095, -0.03, 0);
    mk('shin' + s, B['thigh' + s], 0, -0.43, 0);
    mk('foot' + s, B['shin' + s], 0, -0.42, 0);
    // fingers: index, middle, ring, pinky (z = front..back), thumb
    const zs = { i: 0.029, m: 0.01, r: -0.009, p: -0.027 };
    ['i', 'm', 'r', 'p'].forEach((f) => {
      const len1 = f === 'p' ? 0.03 : 0.036, len2 = f === 'p' ? 0.024 : 0.03;
      const b1 = mk(`f${s}_${f}1`, B['hand' + s], 0, -0.09, zs[f]);
      const b2 = mk(`f${s}_${f}2`, b1, 0, -len1, 0);
      const fm = M.glove;
      add(b1, cyl(0.0095, 0.0085, len1, 8), fm, 0, -len1 / 2, 0);
      add(b2, cyl(0.0085, 0.0075, len2, 8), fm, 0, -len2 / 2, 0);
      add(b2, new THREE.SphereGeometry(0.0078, 8, 6), fm, 0, -len2, 0);
    });
    const t1 = mk(`f${s}_t1`, B['hand' + s], -sg * 0.004, -0.035, 0.04);
    t1.rotation.x = -0.5;
    const t2 = mk(`f${s}_t2`, t1, 0, -0.034, 0);
    add(t1, cyl(0.011, 0.0095, 0.034, 8), M.glove, 0, -0.017, 0);
    add(t2, cyl(0.0095, 0.008, 0.03, 8), M.glove, 0, -0.015, 0);
    add(t2, new THREE.SphereGeometry(0.0085, 8, 6), M.glove, 0, -0.03, 0);
  });

  /* --- hips / belt --- */
  const hipsSpec = { cy: -0.02, h: 0.17, rt: 0.17, rb: 0.16, sx: 1.12, sz: 0.76 };
  add(B.hips, cyl(0.17, 0.16, 0.17, 28), M.suit, 0, -0.02, 0, { scale: [1.12, 1, 0.76] });
  add(B.hips, cyl(0.178, 0.178, 0.05, 28), M.armor, 0, 0.07, 0, { scale: [1.12, 1, 0.78] });
  add(B.hips, new THREE.BoxGeometry(0.06, 0.045, 0.022), M.gold, 0, 0.07, 0.143);
  add(B.hips, new THREE.BoxGeometry(0.05, 0.034, 0.012), M.armor, 0, 0.07, 0.156);
  [1, -1].forEach((sg) => {
    add(B.hips, cyl(0.04, 0.04, 0.05, 6), M.armor, sg * 0.16, 0.06, 0.075, { rot: [Math.PI / 2, 0, 0.3 * sg] });
    add(B.hips, new THREE.BoxGeometry(0.1, 0.11, 0.035), M.armor, sg * 0.11, -0.07, 0.115, { rot: [0.15, sg * -0.35, 0] });
  });
  glowLines(B.hips, [onSurf(hipsSpec, [[-0.07, -0.5], [-0.03, -0.35], [-0.09, -0.22], [-0.05, -0.1]]), onSurf(hipsSpec, [[-0.07, 0.5], [-0.03, 0.35], [-0.09, 0.22], [-0.05, 0.1]])], M.glow);

  /* --- spine / chest --- */
  const waist = { cy: 0.08, h: 0.17, rt: 0.145, rb: 0.16, sx: 1.2, sz: 0.74 };
  add(B.spine, cyl(0.145, 0.16, 0.17, 28), M.suit, 0, 0.08, 0, { scale: [1.2, 1, 0.74] });
  [0.04, 0.09, 0.14].forEach((y) => add(B.spine, new THREE.BoxGeometry(0.17, 0.018, 0.035), M.armor, 0, y, 0.108));
  const chestSpec = { cy: 0.14, h: 0.36, rt: 0.2, rb: 0.15, sx: 1.3, sz: 0.76 };
  add(B.chest, cyl(0.2, 0.15, 0.36, 32), M.suit, 0, 0.14, 0, { scale: [1.3, 1, 0.76] });
  add(B.chest, new THREE.BoxGeometry(0.34, 0.22, 0.055), M.armor, 0, 0.17, 0.125, { rot: [-0.12, 0, 0] });
  add(B.chest, new THREE.BoxGeometry(0.17, 0.12, 0.05), M.armor, 0, 0.06, 0.12, { rot: [0.25, 0, 0] });
  add(B.chest, new THREE.BoxGeometry(0.36, 0.3, 0.05), M.armor, 0, 0.17, -0.118);
  [1, -1].forEach((sg) => add(B.chest, cyl(0.045, 0.05, 0.09, 6), M.armor, sg * 0.15, 0.27, 0.0, { rot: [0, 0, sg * 0.5] }));
  glowLines(B.chest, [
    onSurf(chestSpec, [[0.31, 0.22], [0.25, 0.42], [0.2, 0.2], [0.13, 0.32], [0.07, 0.12], [0.0, 0.2]]),
    onSurf(chestSpec, [[0.31, -0.22], [0.25, -0.42], [0.2, -0.2], [0.13, -0.32], [0.07, -0.12], [0.0, -0.2]]),
    onSurf(chestSpec, [[0.27, 0.0], [0.2, 0.0], [0.13, 0.05]]),
    onSurf(chestSpec, [[0.18, 0.62], [0.12, 0.78], [0.05, 0.7]]),
    onSurf(chestSpec, [[0.18, -0.62], [0.12, -0.78], [0.05, -0.7]]),
    onSurf(chestSpec, [[0.2, 3.14], [0.1, 3.0], [0.0, 3.14]])
  ], M.glow);
  glowLines(B.spine, [onSurf(waist, [[0.15, 0.3], [0.1, 0.45], [0.04, 0.3]]), onSurf(waist, [[0.15, -0.3], [0.1, -0.45], [0.04, -0.3]])], M.glow);

  /* --- neck + head --- */
  add(B.neck, cyl(0.052, 0.056, 0.1, 16), M.suit, 0, 0.0, 0);
  add(B.neck, cyl(0.078, 0.092, 0.075, 20), M.armor, 0, -0.025, 0);
  const headC = new THREE.Vector3(0, 0.1, 0.004);
  const hr = [0.092, 0.115, 0.1];
  // FULL-FACE armored helmet: nothing but armor and the glowing visor is visible on the face
  const hm = add(B.head, new THREE.SphereGeometry(1, 48, 32), M.mask, headC.x, headC.y, headC.z, { scale: [hr[0] * 1.03, hr[1] * 1.03, hr[2] * 1.04] });
  hm.castShadow = true;
  add(B.head, new THREE.SphereGeometry(1, 28, 20), M.mask, 0, headC.y - 0.075, 0.034, { scale: [0.066, 0.062, 0.074] });            // jaw / chin guard
  add(B.head, new THREE.BoxGeometry(0.03, 0.07, 0.02), M.armor, 0, headC.y - 0.02, 0.098, { rot: [-0.22, 0, 0] });                  // nose ridge
  add(B.head, new THREE.BoxGeometry(0.17, 0.016, 0.03), M.armor, 0, headC.y + 0.048, 0.086, { rot: [0.32, 0, 0] });                  // brow plate
  add(B.head, new THREE.BoxGeometry(0.02, 0.07, 0.03), M.armor, 0, headC.y + 0.1, 0.052, { rot: [0.5, 0, 0] });                      // forehead crest
  [1, -1].forEach((sg) => {
    // glowing visor slits
    add(B.head, new THREE.BoxGeometry(0.05, 0.0105, 0.012), M.visor, sg * 0.04, headC.y + 0.012, 0.094, { rot: [0, sg * 0.5, sg * -0.3] });
    // ear pods
    add(B.head, new THREE.CylinderGeometry(0.034, 0.034, 0.02, 20), M.armor, sg * 0.099, headC.y - 0.005, 0.002, { rot: [0, 0, Math.PI / 2] });
    add(B.head, new THREE.TorusGeometry(0.026, 0.0035, 8, 24), M.glow, sg * 0.11, headC.y - 0.005, 0.002, { rot: [0, Math.PI / 2, 0] });
    // cheek vents
    add(B.head, new THREE.BoxGeometry(0.014, 0.05, 0.012), M.armor, sg * 0.05, headC.y - 0.058, 0.088, { rot: [0, sg * 0.5, sg * 0.25] });
  });
  const maskGlow = [];
  [1, -1].forEach((sg) => {
    maskGlow.push([new THREE.Vector3(sg * 0.07, headC.y - 0.015, 0.07), new THREE.Vector3(sg * 0.062, headC.y - 0.06, 0.078), new THREE.Vector3(sg * 0.04, headC.y - 0.1, 0.087), new THREE.Vector3(sg * 0.012, headC.y - 0.122, 0.095)]);
    maskGlow.push([new THREE.Vector3(sg * 0.016, headC.y + 0.075, 0.093), new THREE.Vector3(sg * 0.03, headC.y + 0.04, 0.101)]);
  });
  glowLines(B.head, maskGlow, M.glow, 0.0024);

  // curly black hair (cap + instanced curls)
  add(B.head, new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.36), M.hair, headC.x, headC.y + 0.004, headC.z - 0.006, { scale: [hr[0] * 1.07, hr[1] * 1.06, hr[2] * 1.08] });
  {
    const rand = mulberry32(77), n = 210;
    const curls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M.hair, n);
    curls.castShadow = true;
    const d = new THREE.Object3D();
    let i = 0, tries = 0;
    while (i < n && tries++ < 3000) {
      const y = rand() * 1.15 - 0.2, ph = rand() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - y * y));
      const dir = new THREE.Vector3(Math.cos(ph) * s, y, Math.sin(ph) * s);
      if (dir.z > 0.05 && y < 0.64) continue;     // keep the face clear
      if (dir.z < 0.05 && y < -0.05) continue;     // stop at ear level at the back
      const k = 1.02 + rand() * 0.16;
      d.position.set(headC.x + dir.x * hr[0] * k, headC.y + 0.006 + dir.y * hr[1] * k, headC.z + dir.z * hr[2] * k);
      const sc = 0.02 + rand() * 0.016;
      d.scale.set(sc, sc * (0.85 + rand() * 0.3), sc); d.rotation.set(rand() * 6, rand() * 6, 0);
      d.updateMatrix(); curls.setMatrixAt(i++, d.matrix);
    }
    curls.count = i;
    B.head.add(curls);
  }

  /* --- arms --- */
  const uaSpec = { cy: -0.145, h: 0.29, rt: 0.055, rb: 0.047, sx: 1, sz: 1 };
  const faSpec = { cy: -0.13, h: 0.26, rt: 0.046, rb: 0.038, sx: 1, sz: 1 };
  [['L', 1], ['R', -1]].forEach(([s, sg]) => {
    const ua = B['upperArm' + s], fa = B['foreArm' + s], hd = B['hand' + s];
    add(ua, new THREE.SphereGeometry(0.058, 16, 12), M.suit, 0, 0, 0);
    add(ua, cyl(0.055, 0.047, 0.29, 18), M.suit, 0, -0.145, 0);
    add(ua, new THREE.SphereGeometry(0.098, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), M.armor, sg * 0.012, 0.035, 0, { scale: [1.0, 0.7, 1.0], rot: [0, 0, sg * -0.25] });
    add(ua, cyl(0.075, 0.07, 0.03, 8), M.armor, sg * 0.012, 0.0, 0, { rot: [0, 0, sg * -0.25] });
    glowLines(ua, [onSurf(uaSpec, [[-0.04, sg * 1.2], [-0.1, sg * 1.0], [-0.15, sg * 1.25], [-0.24, sg * 1.0]])], M.glow);
    add(fa, new THREE.SphereGeometry(0.045, 14, 10), M.suit, 0, 0, 0);
    add(fa, new THREE.CylinderGeometry(0.046, 0.038, 0.26, 18), M.suit, 0, -0.13, 0);
    add(fa, cyl(0.054, 0.047, 0.15, 8), M.armor, 0, -0.17, 0);
    add(fa, cyl(0.058, 0.058, 0.02, 8), M.armor, 0, -0.095, 0);
    add(fa, cyl(0.06, 0.06, 0.02, 8), M.gold, 0, -0.245, 0);
    glowLines(fa, [onSurf(faSpec, [[-0.03, sg * 1.3], [-0.08, sg * 1.1], [-0.12, sg * 1.35], [-0.2, sg * 1.1]]), onSurf(faSpec, [[-0.1, 0.4], [-0.16, 0.25], [-0.22, 0.4]])], M.glow);
    // glove
    add(hd, cyl(0.041, 0.036, 0.04, 14), M.armor, 0, 0.0, 0);
    add(hd, new THREE.BoxGeometry(0.034, 0.09, 0.078), M.glove, 0, -0.05, 0.003);
    add(hd, new THREE.BoxGeometry(0.036, 0.04, 0.07), M.armor, sg * -0.0035, -0.03, 0.003);
    glowLines(hd, [[new THREE.Vector3(sg * 0.019, -0.02, 0.03), new THREE.Vector3(sg * 0.019, -0.06, 0.012), new THREE.Vector3(sg * 0.019, -0.075, -0.01)]], M.glow, 0.003);
  });

  /* --- legs --- */
  const thSpec = { cy: -0.215, h: 0.43, rt: 0.085, rb: 0.065, sx: 1, sz: 1 };
  const shSpec = { cy: -0.21, h: 0.42, rt: 0.06, rb: 0.047, sx: 1, sz: 1 };
  [['L', 1], ['R', -1]].forEach(([s, sg]) => {
    const th = B['thigh' + s], sh = B['shin' + s], ft = B['foot' + s];
    add(th, new THREE.SphereGeometry(0.088, 16, 12), M.suit, 0, 0, 0);
    add(th, cyl(0.085, 0.065, 0.43, 20), M.suit, 0, -0.215, 0);
    add(th, new THREE.BoxGeometry(0.1, 0.21, 0.035), M.armor, sg * 0.012, -0.13, 0.072, { rot: [-0.08, 0, 0] });
    glowLines(th, [onSurf(thSpec, [[-0.02, sg * 0.8], [-0.08, sg * 0.5], [-0.13, sg * 0.75], [-0.22, sg * 0.4], [-0.3, sg * 0.7]]), onSurf(thSpec, [[-0.1, -sg * 0.9], [-0.18, -sg * 1.2], [-0.27, -sg * 1.0]])], M.glow);
    add(sh, new THREE.SphereGeometry(0.056, 14, 10), M.suit, 0, 0, 0);
    add(sh, cyl(0.06, 0.047, 0.42, 18), M.suit, 0, -0.21, 0);
    // hexagonal knee pad
    add(sh, cyl(0.078, 0.082, 0.05, 6), M.armor, 0, 0.0, 0.058, { rot: [Math.PI / 2, 0, 0] });
    add(sh, cyl(0.048, 0.05, 0.03, 6), M.glowSoft, 0, 0.0, 0.088, { rot: [Math.PI / 2, 0, 0] });
    add(sh, new THREE.BoxGeometry(0.075, 0.2, 0.03), M.armor, 0, -0.17, 0.052, { rot: [0.06, 0, 0] });
    glowLines(sh, [onSurf(shSpec, [[-0.06, sg * 0.9], [-0.14, sg * 0.7], [-0.2, sg * 0.95], [-0.3, sg * 0.7]])], M.glow);
    // boot
    add(sh, cyl(0.058, 0.052, 0.17, 12), M.armor, 0, -0.335, 0);
    add(ft, new THREE.BoxGeometry(0.088, 0.07, 0.25), M.armor, 0, -0.03, 0.055);
    add(ft, new THREE.BoxGeometry(0.09, 0.02, 0.27), M.glove, 0, -0.065, 0.055);
    add(ft, new THREE.SphereGeometry(0.044, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.armor, 0, -0.045, 0.18, { scale: [1, 0.7, 1.2], rot: [Math.PI / 2 * 0, 0, 0] });
    glowLines(ft, [[new THREE.Vector3(sg * 0.045, -0.02, 0.0), new THREE.Vector3(sg * 0.045, -0.02, 0.12), new THREE.Vector3(sg * 0.03, -0.015, 0.17)]], M.glow, 0.003);
  });

  // palm anchors for hand energy effects
  const palmL = new THREE.Object3D(); palmL.position.set(0, -0.06, 0.0); B.handL.add(palmL);
  const palmR = new THREE.Object3D(); palmR.position.set(0, -0.06, 0.0); B.handR.add(palmR);

  rig.traverse((o) => { if (o.isMesh) { o.frustumCulled = true; } });
  // hip-centred pivot compensation: skeleton root sits at y=0.95
  return { rig, bones: B, mats: M, palms: { L: palmL, R: palmR }, procedural: true };
}

/* ---------------- loader entry (optional GLB, procedural fallback) ---------------- */
// A GLB placed at public/models/commander.glb is used only when it contains bones named exactly
// like BONE_NAMES (so the procedural animation clips can drive it). Otherwise the procedural hero is used.
export async function loadCharacter({ url = './models/commander.glb', onStatus = () => {} } = {}) {
  onStatus('Looking for a custom character model…');
  try {
    const head = await fetch(url, { method: 'HEAD' });
    const type = head.headers.get('content-type') || '';
    if (head.ok && !type.includes('text/html')) {
      onStatus('Loading character model…');
      const gltf = await new GLTFLoader().loadAsync(url);
      const bones = {};
      gltf.scene.traverse((o) => { if (o.isBone || BONE_NAMES.includes(o.name)) bones[o.name] = o; });
      if (BONE_NAMES.every((n) => bones[n])) {
        gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        const M = makeHeroMaterials();
        const mk = () => new THREE.Object3D();
        const palmL = mk(), palmR = mk(); bones.handL.add(palmL); bones.handR.add(palmR);
        return { rig: gltf.scene, bones, mats: M, palms: { L: palmL, R: palmR }, procedural: false };
      }
      console.warn('commander.glb found but its bones do not match the expected rig names; using the built-in model.');
    }
  } catch (e) { /* no custom model: fall through */ }
  onStatus('Building procedural Commander…');
  return buildProceduralCommander();
}
