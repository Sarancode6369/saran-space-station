import * as THREE from 'three';
import { addUpdater } from '../animations.js';
import { makeLabel } from '../station.js';

/**
 * Hangar, glowing runway, charging station for the Commander's jet.
 * Everything is a child of the (slowly rotating) docking pad, in pad-local coordinates.
 * The jet's nose points to pad-local +X.
 */
export function createJetStation({ station }) {
  const pad = station.padRoot, TOP = station.PAD_TOP;
  const dark = new THREE.MeshStandardMaterial({ color: '#1c2342', metalness: 0.85, roughness: 0.38, envMapIntensity: 1.6 });
  const panel = new THREE.MeshStandardMaterial({ color: '#2a3460', metalness: 0.8, roughness: 0.34, envMapIntensity: 1.7 });
  const neon = (c, i = 3.4) => new THREE.MeshStandardMaterial({ color: '#000', emissive: c, emissiveIntensity: i, toneMapped: false });
  const sh = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const root = new THREE.Group(); pad.add(root);

  /* ---------------- hangar (behind the jet, on the pad's far rim) ---------------- */
  const hangar = new THREE.Group(); hangar.position.set(0, TOP, -9.9); root.add(hangar);
  const W = 12.4, H = 6.6, D = 3.8;
  const back = sh(new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.6), panel)); back.position.set(0, H / 2, -D / 2); hangar.add(back);
  [1, -1].forEach((s) => {
    const side = sh(new THREE.Mesh(new THREE.BoxGeometry(0.7, H, D), panel)); side.position.set(s * (W / 2 - 0.35), H / 2, 0); hangar.add(side);
    const door = sh(new THREE.Mesh(new THREE.BoxGeometry(1.8, H - 0.4, 0.3), dark)); door.position.set(s * (W / 2 - 1.8), H / 2, D / 2 - 0.2); hangar.add(door);
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.05, H - 0.6, 0.05), neon('#4d8bff', 3)); seam.position.set(s * (W / 2 - 2.75), H / 2, D / 2 - 0.02); hangar.add(seam);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, H, 0.08), neon('#7a5cff', 3)); post.position.set(s * (W / 2 + 0.03), H / 2, D / 2); hangar.add(post);
  });
  const roof = sh(new THREE.Mesh(new THREE.BoxGeometry(W, 0.6, D + 0.6), dark)); roof.position.set(0, H + 0.1, 0); hangar.add(roof);
  const roofGlow = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 0.05, 0.1), neon('#4d8bff', 3.6)); roofGlow.position.set(0, H - 0.25, D / 2 + 0.02); hangar.add(roofGlow);
  // interior glow wall panels + floor
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(W - 3.4, H - 1.4), new THREE.MeshBasicMaterial({ color: new THREE.Color('#1d3fa8').multiplyScalar(0.9), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  inner.position.set(0, H / 2 - 0.2, -D / 2 + 0.34); hangar.add(inner);
  for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(W - 3.6, 0.07, 0.08), neon('#4d8bff', 2.6)); b.position.set(0, 1.3 + i * 1.3, -D / 2 + 0.32); hangar.add(b); }
  const hLabel = makeLabel('Jet Hangar', '#5aa8ff'); hLabel.position.set(0, H + 1.6, 0.5); hLabel.scale.set(4.2, 0.78, 1); hangar.add(hLabel);

  /* ---------------- runway (guidance strip from the jet's nose out past the pad edge) ---------------- */
  const rc = document.createElement('canvas'); rc.width = 256; rc.height = 128;
  { const g = rc.getContext('2d'); g.clearRect(0, 0, 256, 128); g.strokeStyle = '#6fb0ff'; g.lineWidth = 12; g.lineJoin = 'miter';
    for (let i = 0; i < 2; i++) { const x = 40 + i * 110; g.beginPath(); g.moveTo(x, 18); g.lineTo(x + 56, 64); g.lineTo(x, 110); g.stroke(); } }
  const chevTex = new THREE.CanvasTexture(rc); chevTex.colorSpace = THREE.SRGBColorSpace; chevTex.wrapS = chevTex.wrapT = THREE.RepeatWrapping; chevTex.repeat.set(14, 1);
  const RUN_X0 = 7.4, RUN_X1 = 40;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(RUN_X1 - RUN_X0, 3.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: chevTex, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  strip.position.set((RUN_X0 + RUN_X1) / 2, TOP + 0.04, 0); root.add(strip);
  // runway extension deck beyond the pad rim
  const deck = sh(new THREE.Mesh(new THREE.BoxGeometry(RUN_X1 - 11.2, 0.3, 4.4), dark)); deck.position.set((RUN_X1 + 11.2) / 2, TOP - 0.15, 0); root.add(deck);
  [1, -1].forEach((s) => { const e = new THREE.Mesh(new THREE.BoxGeometry(RUN_X1 - 11.2, 0.05, 0.1), neon('#3d8bff', 3.6)); e.position.set((RUN_X1 + 11.2) / 2, TOP + 0.02, s * 2.15); root.add(e); });
  const lights = [];
  for (let i = 0; i < 11; i++) {
    [1, -1].forEach((s) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.28, 8), neon(i % 2 ? '#7a5cff' : '#4da3ff', 3.6));
      m.position.set(RUN_X0 + 0.8 + i * 2.9, TOP + 0.16, s * 2.4); root.add(m); lights.push({ m, i });
    });
  }
  const rLabel = makeLabel('Runway', '#5ff0ff'); rLabel.position.set(24, TOP + 3.0, 0); rLabel.scale.set(3.2, 0.6, 1); root.add(rLabel);

  /* ---------------- charging station ---------------- */
  const charger = new THREE.Group(); charger.position.set(-8.8, TOP, -2.8); root.add(charger);
  const base = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.4, 16), dark)); base.position.y = 0.2; charger.add(base);
  const pole = sh(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 3.0, 12), panel)); pole.position.y = 1.7; charger.add(pole);
  const head = sh(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), dark)); head.position.y = 3.3; charger.add(head);
  const chRing = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 8, 32).rotateX(Math.PI / 2), neon('#5ff0ff', 3.6)); chRing.position.y = 0.45; charger.add(chRing);
  const chOrb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), neon('#5ff0ff', 4)); chOrb.position.y = 3.3 + 0.55; charger.add(chOrb);
  const cLabel = makeLabel('Jet Charger', '#5ff0ff'); cLabel.position.set(0, 5.4, 0); cLabel.scale.set(3.0, 0.56, 1); charger.add(cLabel);
  // cable to the jet's belly port (jet is docked at pad origin, nose +X)
  const from = new THREE.Vector3(-8.8, TOP + 3.2, -2.8), to = new THREE.Vector3(-3.0, TOP + 1.05, 0.0);
  const curve = new THREE.CatmullRomCurve3([from, new THREE.Vector3(-7.2, TOP + 0.9, -2.3), new THREE.Vector3(-5.0, TOP + 0.45, -1.2), to]);
  const cableMat = neon('#3d8bff', 2.2);
  const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.06, 6, false), cableMat); root.add(cable);
  const plug = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), neon('#5ff0ff', 4)); plug.position.copy(to); root.add(plug);

  let docked = true, charge = 0;
  addUpdater((dt, t) => {
    chevTex.offset.x = -((t * 0.55) % 1);
    lights.forEach(({ m, i }) => { m.material.emissiveIntensity = 1.4 + 2.6 * Math.max(0, Math.sin(t * 4 - i * 0.7)); });
    charge += ((docked ? 1 : 0) - charge) * Math.min(1, dt * 1.5);
    cable.visible = plug.visible = docked;
    cableMat.emissiveIntensity = 1.2 + 1.8 * (0.5 + 0.5 * Math.sin(t * 5)) * charge;
    chRing.material.emissiveIntensity = 1.8 + 2 * (0.5 + 0.5 * Math.sin(t * 2.2));
    chOrb.scale.setScalar(0.8 + 0.25 * Math.sin(t * 3));
  });

  return { setDocked(v) { docked = v; }, hangar, charger, TOP };
}
