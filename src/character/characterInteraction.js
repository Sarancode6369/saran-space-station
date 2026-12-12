import * as THREE from 'three';
import { glowSprite } from '../utils.js';
import { addUpdater } from '../animations.js';

const HOLOS = [
  { id: 'skills', title: 'SKILLS', sub: 'Skill planets', panel: 'skills', color: '#5aa8ff' },
  { id: 'projects', title: 'PROJECTS', sub: 'Mission planets', panel: 'projects', color: '#a45cff' },
  { id: 'about', title: 'ABOUT ME', sub: 'Meet the Commander', panel: 'about', color: '#5ff0ff' },
  { id: 'contact', title: 'CONTACT', sub: 'Open a channel', panel: 'contact', color: '#ff7be0' },
  { id: 'jet', title: 'JET NAV', sub: 'Launch & fly the jet', panel: 'jet', color: '#8a7bff' }
];
// pad-local placement (degrees from +X), radius of the screen, radius of the standing spot
const PLACE = [[-62, 9.6, 6.0], [-30, 9.6, 6.2], [30, 9.6, 6.2], [62, 9.6, 6.0], [140, 9.0, 7.2]];

function holoTexture(h) {
  const w = 512, ht = 320;
  const c = document.createElement('canvas'); c.width = w; c.height = ht;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, ht);
  g.fillStyle = 'rgba(10,20,60,0.55)'; g.fillRect(0, 0, w, ht);
  g.strokeStyle = h.color; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, ht - 16);
  g.lineWidth = 1.5; g.globalAlpha = 0.35;
  for (let x = 24; x < w; x += 32) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x, ht - 20); g.stroke(); }
  for (let y = 24; y < ht; y += 32) { g.beginPath(); g.moveTo(20, y); g.lineTo(w - 20, y); g.stroke(); }
  g.globalAlpha = 1;
  g.fillStyle = h.color; g.font = '700 22px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'left';
  g.fillText('◈ HOLO-INTERFACE', 34, 52);
  g.fillStyle = '#ffffff'; g.font = '700 70px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center';
  g.shadowColor = h.color; g.shadowBlur = 18;
  g.fillText(h.title, w / 2, 168);
  g.shadowBlur = 0; g.fillStyle = h.color; g.font = '400 28px "Segoe UI", system-ui, sans-serif';
  g.fillText(h.sub, w / 2, 216);
  g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = '400 20px "Segoe UI", system-ui, sans-serif';
  g.fillText('Press E or tap ✋ to activate', w / 2, 270);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createInteraction({ scene, station, controller, cameraApi, openPanel, mobile, onInteractExtra = null }) {
  const pad = station.padRoot;
  const holos = [];
  const hitMeshes = [];

  HOLOS.forEach((h, i) => {
    const a = THREE.MathUtils.degToRad(PLACE[i][0]);
    const R = PLACE[i][1];
    const lx = Math.cos(a) * R, lz = Math.sin(a) * R;
    const g = new THREE.Group();
    g.position.set(lx, station.PAD_TOP, lz);
    g.rotation.y = Math.atan2(-lx, -lz);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.32, 20), new THREE.MeshStandardMaterial({ color: '#1b2140', metalness: 0.9, roughness: 0.35 }));
    base.position.y = 0.16; base.castShadow = true; g.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.035, 8, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#000', emissive: h.color, emissiveIntensity: 3.5, toneMapped: false }));
    ring.position.y = 0.34; g.add(ring);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3.3, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(h.color), transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    beam.position.y = 2.0; beam.rotation.x = Math.PI; g.add(beam);
    const mat = new THREE.MeshBasicMaterial({ map: holoTexture(h), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.75), mat);
    screen.position.y = 4.2; g.add(screen);
    const glow = glowSprite(h.color, 8, 0.35); glow.position.y = 4.2; g.add(glow);
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 4.6), new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
    hit.position.y = 3.2; hit.userData = { type: 'hologram', holo: null, label: `${h.title}: ${h.sub}` }; g.add(hit);
    pad.add(g);
    const holo = { ...h, g, screen, mat, beam, lx, lz, flash: 0, stand: { x: Math.cos(a) * PLACE[i][2], z: Math.sin(a) * PLACE[i][2] } };
    hit.userData.holo = holo;
    holos.push(holo); hitMeshes.push(hit);
    controller.obstacles.push({ x: lx, z: lz, r: 0.9 });
  });

  cameraApi.setExtraPickables(() => [controller.hit, ...hitMeshes]);

  addUpdater((dt, t) => {
    holos.forEach((h, i) => {
      h.flash = Math.max(0, h.flash - dt * 1.4);
      h.mat.opacity = 0.78 + 0.1 * Math.sin(t * 3 + i) + 0.12 * Math.sin(t * 17 + i * 3) * 0.3 + h.flash * 0.4;
      h.screen.position.y = 4.2 + Math.sin(t * 1.3 + i) * 0.08;
      h.beam.material.opacity = 0.1 + h.flash * 0.25 + 0.03 * Math.sin(t * 4 + i);
    });
  });

  let busy = false;
  async function useHologram(h, { walk = true } = {}) {
    if (controller.isSeated()) { openPanel(h.panel); return; }
    if (busy) return; busy = true;
    try {
      if (!controller.isGrounded()) { await controller.returnToPad(); }
      controller.setControl(false, { keepCamera: true });
      const face = { x: h.lx, z: h.lz };
      if (walk) {
        await controller.playSpecial('point', { faceLocal: face, timeScale: 1.25 });
        await controller.walkTo(h.stand.x, h.stand.z, { faceLocal: face, speed: 6 });
      }
      h.flash = 1;
      setTimeout(() => openPanel(h.panel), 900);
      await controller.playSpecial('activate', { faceLocal: face });
    } finally { busy = false; }
  }

  async function heroClicked() {
    openPanel('about');
    if (busy) return;
    busy = true;
    try { await controller.playSpecial('greet', { faceCamera: true }); } finally { busy = false; }
  }

  function onSelect(root) {
    const u = root.userData;
    if (u.type === 'hero') { heroClicked(); return true; }
    if (u.type === 'hologram') { useHologram(u.holo); return true; }
    return false;
  }

  controller.onInteract(() => {
    if (onInteractExtra && onInteractExtra()) return;
    const p = controller.localPos();
    let best = null, bd = 7.5;
    holos.forEach((h) => { const d = Math.hypot(h.lx - p.x, h.lz - p.z); if (d < bd) { bd = d; best = h; } });
    if (best && controller.isGrounded()) useHologram(best, { walk: bd > 5.8 });
    else if (!best) { heroClicked(); }
  });

  /* ---------- cinematic intro ---------- */
  async function runIntro({ onDone = () => {} } = {}) {
    const P = controller.padWorld(controller.LAND_LOCAL.x, 0, controller.LAND_LOCAL.y, new THREE.Vector3());
    const out = new THREE.Vector3(P.x, 0, P.z).normalize();
    const side = new THREE.Vector3(out.z, 0, -out.x);
    const camPos = P.clone().addScaledVector(out, -9).addScaledVector(side, 12).add(new THREE.Vector3(0, 5.5, 0));
    let skipped = false;
    const skip = () => { if (skipped) return; skipped = true; cameraApi.exitFollow({ toStation: true }); onDone(); };
    window.addEventListener('pointerdown', skip, { once: true });
    cameraApi.enterFollow(() => controller.padWorld(controller.LAND_LOCAL.x, 3.4, controller.LAND_LOCAL.y, new THREE.Vector3()), { camPos, min: 6, max: 60 });
    await controller.startIntro();
    window.removeEventListener('pointerdown', skip);
    if (!skipped) { skipped = true; cameraApi.exitFollow({ toStation: true }); onDone(); }
  }

  return { onSelect, runIntro, holos, useHologram, heroClicked };
}
