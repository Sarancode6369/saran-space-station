import * as THREE from 'three';
import { glowSprite } from '../utils.js';

/**
 * "SV-01 Nightfall" — Commander SARAN V's personal jet. Procedural, detailed, sized so the
 * (scaled) Commander fits in the cockpit. Nose points +Z, up is +Y, +X is the jet's left side.
 * Origin = ground contact level of the landing gear.
 */
const shadow = (o) => { o.castShadow = true; o.receiveShadow = true; return o; };

function decalTexture(lines) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 1024, 256);
  g.textAlign = 'center'; g.shadowColor = '#4d8bff'; g.shadowBlur = 14;
  g.fillStyle = '#cfe2ff'; g.font = '800 104px "Segoe UI", system-ui, sans-serif';
  g.fillText(lines[0], 512, 120);
  g.shadowBlur = 8; g.fillStyle = '#8fb4ff'; g.font = '600 60px "Segoe UI", system-ui, sans-serif';
  g.fillText(lines[1], 512, 200);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function dashTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#04102a'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#4da3ff'; g.lineWidth = 3; g.strokeRect(6, 6, 500, 244);
  g.fillStyle = '#4da3ff'; g.font = '700 26px monospace'; g.fillText('SV-01  NAV  ◈  READY', 24, 44);
  g.strokeStyle = '#7a5cff'; g.lineWidth = 2;
  g.beginPath(); for (let x = 0; x < 480; x += 8) { const y = 150 + Math.sin(x * 0.05) * 30 * Math.sin(x * 0.012); x ? g.lineTo(24 + x, y) : g.moveTo(24, y); } g.stroke();
  g.fillStyle = 'rgba(77,163,255,0.5)';
  for (let i = 0; i < 9; i++) g.fillRect(24 + i * 52, 210 - (i * 37 % 40), 36, 14 + (i * 37 % 40));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildJet({ mobile = false } = {}) {
  const g = new THREE.Group(); g.name = 'jet';
  g.rotation.order = 'YXZ';

  const M = {
    hull: new THREE.MeshStandardMaterial({ color: '#46538a', metalness: 0.55, roughness: 0.34, envMapIntensity: 1.6 }),
    panel: new THREE.MeshStandardMaterial({ color: '#56649c', metalness: 0.5, roughness: 0.36, envMapIntensity: 1.5 }),
    carbon: new THREE.MeshStandardMaterial({ color: '#0b0e1c', metalness: 0.5, roughness: 0.4, envMapIntensity: 1.2 }),
    wing: new THREE.MeshStandardMaterial({ color: '#3a4678', metalness: 0.55, roughness: 0.34, side: THREE.DoubleSide, envMapIntensity: 1.6 }),
    blue: new THREE.MeshStandardMaterial({ color: '#000', emissive: '#3d8bff', emissiveIntensity: 3.6, toneMapped: false }),
    purple: new THREE.MeshStandardMaterial({ color: '#000', emissive: '#8a5cff', emissiveIntensity: 3.0, toneMapped: false }),
    engine: new THREE.MeshStandardMaterial({ color: '#000', emissive: '#4da3ff', emissiveIntensity: 0.4, toneMapped: false }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#0b1c4a', metalness: 0, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.26, envMapIntensity: 3.2, depthWrite: false }),
    seat: new THREE.MeshStandardMaterial({ color: '#0a0c16', metalness: 0.4, roughness: 0.6 }),
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color('#5aa0ff').multiplyScalar(1.7), transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    flameCore: new THREE.MeshBasicMaterial({ color: new THREE.Color('#d6e8ff').multiplyScalar(2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    dash: new THREE.MeshBasicMaterial({ map: dashTexture(), toneMapped: false })
  };

  /* ---- fuselage ---- */
  const prof = [[0, -6.2], [0.45, -6.1], [0.9, -5.4], [1.2, -3.6], [1.35, -1.4], [1.2, 0.4], [0.95, 1.5], [0.9, 3.0], [0.8, 4.4], [0.45, 5.6], [0.1, 6.3], [0, 6.4]].map(([r, y]) => new THREE.Vector2(r, y));
  const fuselageGeo = new THREE.LatheGeometry(prof, 56).rotateX(Math.PI / 2).scale(1.15, 0.62, 1);
  const fuselage = shadow(new THREE.Mesh(fuselageGeo, M.hull));
  fuselage.position.y = 1.7; g.add(fuselage);
  // dorsal spine plate + intakes
  const spine = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 4.4), M.panel)); spine.position.set(0, 2.3, -3.2); g.add(spine);
  [1, -1].forEach((s) => {
    const intake = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.5), M.carbon)); intake.position.set(s * 1.0, 2.0, -1.2); intake.rotation.z = s * 0.2; g.add(intake);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 6.4), M.blue); strip.position.set(s * 1.3, 1.78, -1.4); g.add(strip); // flank light line
    const strip2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 3.2), M.purple); strip2.position.set(s * 1.0, 1.4, 3.1); g.add(strip2);
  });
  // nose probe + nose ring
  const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.06, 1.6, 8).rotateX(Math.PI / 2), M.panel); probe.position.set(0, 1.7, 6.9); g.add(probe);
  const noseRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.03, 8, 32), M.blue); noseRing.position.set(0, 1.7, 5.55); g.add(noseRing);

  /* ---- wings ---- */
  const wShape = new THREE.Shape();           // shape (x, -z)
  wShape.moveTo(1.0, -1.5); wShape.lineTo(6.4, 3.2); wShape.lineTo(6.4, 4.4); wShape.lineTo(1.0, 4.2); wShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wShape, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 1 }).rotateX(-Math.PI / 2);
  const wingR = new THREE.Group();
  const w = shadow(new THREE.Mesh(wingGeo, M.wing)); w.position.y = 1.55; wingR.add(w);
  const dx = 5.4, dz = -4.7, L = Math.hypot(dx, dz);
  const lead = new THREE.Mesh(new THREE.BoxGeometry(L, 0.05, 0.1), M.blue); lead.position.set(1.0 + dx / 2, 1.76, -1.5 + dz / 2); lead.rotation.y = Math.atan2(-dz, dx); wingR.add(lead);
  const tipLight = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), M.purple); tipLight.position.set(6.4, 1.66, -3.4); wingR.add(tipLight);
  const tipFin = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 1.1), M.panel)); tipFin.position.set(6.4, 1.9, -3.8); wingR.add(tipFin);
  const wingL = wingR.clone(true); wingL.scale.x = -1;
  g.add(wingR, wingL);
  // tail planes
  [1, -1].forEach((s) => {
    const tp = shadow(new THREE.Mesh(wingGeo, M.wing)); tp.scale.set(0.36 * s, 1, 0.3); tp.position.set(s * 0.65, 1.75, -4.1); g.add(tp);
  });
  // twin canted fins
  const finShape = new THREE.Shape(); finShape.moveTo(-5.9, 0); finShape.lineTo(-3.4, 0); finShape.lineTo(-4.5, 2.8); finShape.lineTo(-5.9, 2.8); finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.12, bevelEnabled: false }).rotateY(-Math.PI / 2);
  [1, -1].forEach((s) => {
    const fin = shadow(new THREE.Mesh(finGeo, M.wing)); fin.position.set(s * 0.95, 2.0, 0); fin.rotation.z = -s * 0.24; g.add(fin);
    const fl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.3), M.purple); fl.position.set(s * (0.95 + 0.62), 4.78, -5.2); g.add(fl);
  });
  // ID decals on wing tops (read outward)
  const decalTex = decalTexture(['COMMANDER SARAN V', 'SV-01 · NIGHTFALL']);
  const decalMat = new THREE.MeshBasicMaterial({ map: decalTex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  [1, -1].forEach((s) => {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), decalMat);
    d.rotation.set(-Math.PI / 2, 0, s > 0 ? 0 : Math.PI);
    d.position.set(s * 3.3, 1.8, -2.2);
    g.add(d);
  });

  /* ---- cockpit ---- */
  const seatAnchor = new THREE.Object3D(); seatAnchor.position.set(0, 2.05, 1.2); g.add(seatAnchor);
  const back = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.7, 0.28), M.seat)); back.position.set(0, 2.85, 0.35); back.rotation.x = -0.12; g.add(back);
  const head = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.2), M.seat)); head.position.set(0, 3.95, 0.3); g.add(head);
  [1, -1].forEach((s) => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.5, 0.06), M.blue); r.position.set(s * 0.5, 2.85, 0.19); r.rotation.x = -0.12; g.add(r); });
  // coaming ring (hides the hull/hero intersection) + dash hood
  const coam = shadow(new THREE.Mesh(new THREE.TorusGeometry(1, 0.1, 10, 48), M.panel));
  coam.rotation.x = Math.PI / 2; coam.scale.set(1.12, 2.55, 1); coam.position.set(0, 2.27, 2.35); g.add(coam);
  const coamGlow = new THREE.Mesh(new THREE.TorusGeometry(1, 0.02, 6, 48), M.blue);
  coamGlow.rotation.x = Math.PI / 2; coamGlow.scale.set(1.12, 2.55, 1); coamGlow.position.set(0, 2.36, 2.35); g.add(coamGlow);
  const hood = shadow(new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.36, 1.3), M.carbon)); hood.position.set(0, 2.42, 4.0); hood.rotation.x = -0.28; g.add(hood);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), M.dash); screen.position.set(0, 2.63, 3.85); screen.rotation.x = -0.28 - Math.PI / 2; g.add(screen);
  // flight stick (right hand) + throttle (left hand)
  const stick = new THREE.Group(); stick.position.set(-0.05, 2.3, 2.5); g.add(stick);
  stick.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.62, 10), M.panel).translateY(0.31));
  stick.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), M.carbon).translateY(0.66));
  stick.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.08), M.blue).translateY(0.74));
  const throttle = new THREE.Group(); throttle.position.set(0.85, 2.3, 2.15); g.add(throttle);
  throttle.add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.5, 10), M.panel).translateY(0.25));
  throttle.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), M.carbon).translateY(0.54));
  const panelL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 1.1), M.carbon); panelL.position.set(0.85, 2.27, 2.2); g.add(panelL);
  const panelLight = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.05), M.blue); panelLight.position.set(0.85, 2.31, 2.55); g.add(panelLight);

  /* ---- canopy (hinged at the rear, opens upward at the front) ---- */
  const canopy = new THREE.Group(); canopy.position.set(0, 2.2, -0.2); g.add(canopy);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), M.glass);
  dome.scale.set(1.25, 2.3, 2.7); dome.position.set(0, -0.05, 2.7); dome.renderOrder = 2; canopy.add(dome);
  const baseRing = shadow(new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 8, 48), M.panel));
  baseRing.rotation.x = Math.PI / 2; baseRing.scale.set(1.25, 2.7, 1); baseRing.position.set(0, -0.05, 2.7); canopy.add(baseRing);
  [-1.6, 0, 1.6].forEach((dz2) => {
    const k = Math.sqrt(Math.max(0.05, 1 - (dz2 / 2.7) ** 2));
    const rib = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 36, Math.PI), M.panel);
    rib.scale.set(1.25 * k, 2.3 * k, 1); rib.position.set(0, -0.05, 2.7 + dz2); canopy.add(rib);
  });
  const canopyStrip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.012, 6, 48), M.blue);
  canopyStrip.rotation.x = Math.PI / 2; canopyStrip.scale.set(1.26, 2.72, 1); canopyStrip.position.set(0, -0.02, 2.7); canopy.add(canopyStrip);

  /* ---- engines ---- */
  const flames = [];
  const engineLight = new THREE.PointLight('#4d8bff', 0, 22, 1.8); engineLight.position.set(0, 1.7, -7.4); g.add(engineLight);
  [1, -1].forEach((s) => {
    const nac = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.52, 2.4, 20).rotateX(Math.PI / 2), M.hull)); nac.position.set(s * 0.98, 1.55, -5.1); g.add(nac);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 10, 28), M.engine); ring.position.set(s * 0.98, 1.55, -6.35); g.add(ring);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20).rotateY(Math.PI), M.engine); inner.position.set(s * 0.98, 1.55, -6.34); g.add(inner);
    const f = new THREE.Group(); f.position.set(s * 0.98, 1.55, -6.4); g.add(f);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.46, 4.6, 18, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -2.3), M.flame);
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.6, 14, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.3), M.flameCore);
    f.add(cone, core);
    const glow = glowSprite('#5fa0ff', 3.4, 0.9); glow.position.set(0, 0, -0.3); f.add(glow);
    flames.push({ f, cone, core, glow, ring, inner });
  });

  /* ---- landing gear ---- */
  const gears = [];
  function gear(x, z, drop, wheelR, wheels, swing) {
    const gr = new THREE.Group(); gr.position.set(x, 1.45, z); g.add(gr);
    const strut = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, drop, 10), M.panel)); strut.position.y = -drop / 2; gr.add(strut);
    const oleo = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10), M.blue); oleo.position.y = -drop * 0.55; gr.add(oleo);
    wheels.forEach((wx) => {
      const wh = shadow(new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.22, 20).rotateZ(Math.PI / 2), M.carbon)); wh.position.set(wx, -drop, 0); gr.add(wh);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.5, wheelR * 0.5, 0.24, 12).rotateZ(Math.PI / 2), M.panel); hub.position.set(wx, -drop, 0); gr.add(hub);
    });
    gears.push({ gr, swing });
  }
  gear(0, 4.1, 1.45 - 0.38, 0.38, [0], { axis: 'x', dir: 1 });
  gear(1.5, -1.2, 1.45 - 0.46, 0.46, [-0.14, 0.14], { axis: 'z', dir: -1 });
  gear(-1.5, -1.2, 1.45 - 0.46, 0.46, [-0.14, 0.14], { axis: 'z', dir: 1 });

  /* ---- nav lights ---- */
  const navL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: '#ff5b5b', toneMapped: false })); navL.position.set(6.4, 1.66, -3.4); g.add(navL);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), new THREE.MeshBasicMaterial({ color: '#5bff9c', toneMapped: false })); navR.position.set(-6.4, 1.66, -3.4); g.add(navR);
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })); strobe.position.set(0, 4.85, -5.7); g.add(strobe);
  // soft under-glow disk (hover feel)
  const under = glowSprite('#4d8bff', 9, 0.0); under.position.set(0, 0.6, 0); g.add(under);

  /* ---- animation API ---- */
  const st = { canopy: 0, gear: 1, throttle: 0, power: 0, stick: new THREE.Vector2(), flicker: 0 };
  const api = {
    group: g, seatAnchor, stick, throttle, canopyPivot: canopy,
    setCanopy(k) { st.canopy = k; canopy.rotation.x = -1.2 * k; },
    setGear(k) {
      st.gear = k;
      gears.forEach(({ gr, swing }) => {
        gr.visible = k > 0.03;
        gr.scale.y = 0.35 + 0.65 * k;
        if (swing.axis === 'z') gr.rotation.z = swing.dir * (1 - k) * 1.5; else gr.rotation.x = -(1 - k) * 1.5;
      });
    },
    setThrottle(k) { st.throttle = k; },
    setPower(k) { st.power = k; },
    update(dt, t) {
      st.flicker = 0.88 + 0.12 * Math.sin(t * 43) * Math.sin(t * 17.3);
      const th = st.throttle, p = st.power;
      flames.forEach((fl) => {
        const L = (0.04 + th * 1.0) * st.flicker * (p > 0.2 ? 1 : 0);
        fl.f.visible = L > 0.02;
        fl.cone.scale.set(0.6 + th * 0.5, 0.6 + th * 0.5, Math.max(0.05, L));
        fl.core.scale.set(0.7 + th * 0.5, 0.7 + th * 0.5, Math.max(0.05, L * 0.9));
        fl.glow.material.opacity = 0.35 + 0.6 * th;
        fl.ring.material.emissiveIntensity = fl.inner.material.emissiveIntensity = 0.4 + p * 3.6 + th * 2;
      });
      engineLight.intensity = (p * 6 + th * 40) * st.flicker;
      M.dash.color.setScalar(0.45 + 0.55 * p);
      noseRing.material = p > 0.3 ? M.blue : M.panel;
      navL.visible = navR.visible = Math.sin(t * 5) > -0.3;
      strobe.visible = Math.sin(t * 3.2) > 0.85;
      under.material.opacity = Math.max(0, p * 0.25 + th * 0.2) * (st.gear < 0.5 ? 1 : 0.6);
    },
    materials: M
  };
  api.setGear(1);
  return api;
}
