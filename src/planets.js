import * as THREE from 'three';
import { SKILL_PLANETS, PROJECT_PLANETS } from './data.js';
import { makePlanetTextures, makeCloudTexture, mulberry32, glowSprite } from './utils.js';
import { addUpdater } from './animations.js';
import { SUN_DIR } from './scene.js';
import { makeLabel } from './station.js';

const SIZE_SCALE = 1.9;
const tick = () => new Promise((r) => setTimeout(r, 0));

/* ---------- atmosphere (fresnel rim, brighter on the sun side) ---------- */
const atmoVert = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec3 vWN;
  void main() {
    vN = normalize(normalMatrix * normal);
    vWN = normalize(mat3(modelMatrix) * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const atmoFrag = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec3 vWN;
  uniform vec3 uColor; uniform float uIntensity; uniform vec3 uSun; uniform float uPower;
  void main() {
    float f = pow(clamp(1.0 - dot(normalize(vN), normalize(vV)), 0.0, 1.0), uPower);
    float lit = 0.3 + 0.7 * clamp(dot(normalize(vWN), uSun) * 0.8 + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(uColor * f * lit * uIntensity, f * lit);
  }
`;
function atmosphere(radius, color, intensity = 1.4, power = 3.0, scale = 1.14) {
  const m = new THREE.ShaderMaterial({
    vertexShader: atmoVert, fragmentShader: atmoFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity }, uSun: { value: SUN_DIR.clone() }, uPower: { value: power } }
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius * scale, 48, 32), m);
}

/* ---------- ring helper ---------- */
function makeRing(inner, outer, color, seed) {
  const rand = mulberry32(seed);
  const c = document.createElement('canvas'); c.width = 512; c.height = 4;
  const g = c.getContext('2d');
  const col = new THREE.Color(color);
  for (let x = 0; x < 512; x++) {
    const band = 0.25 + 0.75 * Math.abs(Math.sin(x * 0.11) * Math.sin(x * 0.037 + seed));
    const gap = rand() > 0.93 ? 0.05 : 1;
    const edge = Math.min(x, 511 - x) / 40;
    g.fillStyle = `rgba(${(col.r * 255) | 0},${(col.g * 255) | 0},${(col.b * 255) | 0},${Math.min(1, band * gap * Math.min(1, edge)) * 0.85})`;
    g.fillRect(x, 0, 1, 4);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.RingGeometry(inner, outer, 128, 1);
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - inner) / (outer - inner), 0.5);
  }
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

/* ---------- single planet ---------- */
function buildPlanet(d, idx, { radius, texW = 512, texH = 256, clouds = false, rings = false, kind }) {
  const group = new THREE.Group();
  const tex = makePlanetTextures(d.type, d.colors, 10 + idx * 7, texW, texH);
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map, bumpMap: tex.bump, bumpScale: d.type === 'gas' ? 0.4 : 3.5, roughness: d.type === 'ocean' ? 0.55 : 0.9, metalness: d.type === 'crystal' ? 0.45 : 0.02,
    emissive: tex.emissive ? '#ffffff' : '#000000', emissiveMap: tex.emissive || null, emissiveIntensity: tex.emissive ? 1.7 : 0,
    envMapIntensity: 0.5
  });
  if (d.type === 'crystal') { mat.roughness = 0.35; }
  const body = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat);
  body.castShadow = true; body.receiveShadow = true;
  group.add(body);

  let cloudMesh = null;
  if (clouds || d.type === 'ocean') {
    cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.015, 48, 32),
      new THREE.MeshStandardMaterial({ map: makeCloudTexture(idx + 3, 512, 256, 0.55), transparent: true, depthWrite: false, roughness: 1, opacity: 0.92 })
    );
    group.add(cloudMesh);
  }
  const atmo = atmosphere(radius, d.atmosphere, kind === 'project' ? 1.9 : 1.5);
  group.add(atmo);
  const halo = glowSprite(d.atmosphere, radius * 5.2, kind === 'project' ? 0.42 : 0.26);
  group.add(halo);

  if (rings) {
    const r = makeRing(radius * 1.45, radius * 2.35, d.atmosphere, idx + 5);
    r.rotation.x = Math.PI / 2 + 0.38; r.rotation.y = 0.2;
    group.add(r);
  }

  // moons = one per listed technology (decorative satellites)
  const moons = [];
  const items = d.items || d.tech || [];
  const rand = mulberry32(300 + idx);
  items.slice(0, 6).forEach((_, i) => {
    const mr = radius * (0.1 + rand() * 0.07);
    const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(mr, 2), new THREE.MeshStandardMaterial({ color: '#b9c0dc', roughness: 0.85, metalness: 0.1, emissive: d.atmosphere, emissiveIntensity: 0.12, flatShading: true }));
    moon.castShadow = true;
    const dist = radius * (1.65 + i * 0.28), tilt = (rand() - 0.5) * 0.9;
    moons.push({ moon, dist, tilt, speed: (0.25 + rand() * 0.35) / (1 + i * 0.4), phase: rand() * 6.28 });
    group.add(moon);
  });

  const label = makeLabel(kind === 'project' ? d.name : d.short, d.atmosphere);
  label.position.y = radius * (rings ? 2.0 : 1.55) + 1.6;
  label.scale.set(kind === 'project' ? 11 : 7.2, kind === 'project' ? 2.0 : 1.35, 1);
  group.add(label);

  // hit sphere (generous click target)
  const hit = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.5, 16, 12), new THREE.MeshBasicMaterial({ visible: false }));
  group.add(hit);

  return { group, body, cloudMesh, atmo, halo, moons, label, hit, radius };
}

/* ---------- asteroid belt ---------- */
function buildAsteroidBelt(inner, outer, count) {
  const rand = mulberry32(777);
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ color: '#8d86a8', roughness: 0.95, metalness: 0.1, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.castShadow = true; mesh.receiveShadow = true;
  const d = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2, r = inner + rand() * (outer - inner);
    d.position.set(Math.cos(a) * r, (rand() - 0.5) * 7, Math.sin(a) * r);
    d.rotation.set(rand() * 6, rand() * 6, rand() * 6);
    d.scale.setScalar(0.12 + Math.pow(rand(), 4) * 0.55);
    d.updateMatrix(); mesh.setMatrixAt(i, d.matrix);
  }
  return mesh;
}

/* ================= MAIN ================= */
export async function createPlanets(scene, mobile, onProgress = () => {}) {
  const all = [];
  const total = SKILL_PLANETS.length + PROJECT_PLANETS.length + 2;
  let done = 0;
  const step = async (label) => { done++; onProgress(done / total, label); await tick(); };

  /* backdrop home planet below the station (horizon like the concept art) */
  {
    const d = { type: 'ocean', colors: ['#061a52', '#1f6fd0', '#9fd0ff'], atmosphere: '#5aa9ff' };
    const R = 300;
    const tex = makePlanetTextures('ocean', d.colors, 4, mobile ? 512 : 1024, mobile ? 256 : 512);
    const home = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), new THREE.MeshStandardMaterial({ map: tex.map, bumpMap: tex.bump, bumpScale: 8, roughness: 0.6, metalness: 0.02, envMapIntensity: 0.4 }));
    body.receiveShadow = true;
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.004, 96, 64), new THREE.MeshStandardMaterial({ map: makeCloudTexture(8, mobile ? 512 : 1024, mobile ? 256 : 512, 0.57), transparent: true, depthWrite: false, roughness: 1, color: '#c9d4f5', opacity: 0.85 }));
    home.add(body, clouds, atmosphere(R, '#4f9bff', 0.95, 4.2, 1.03));
    home.position.set(-60, -330, -40);
    home.rotation.z = 0.2;
    scene.add(home);
    addUpdater((dt) => { body.rotation.y += dt * 0.0035; clouds.rotation.y += dt * 0.0048; });
    scene.userData.home = { center: home.position.clone(), radius: R * 1.05 };
  }
  await step('Forming home world');

  /* distant violet moon for depth */
  {
    const d = { type: 'rocky', colors: ['#2b1a4f', '#7a5cc7', '#e2d8ff'], atmosphere: '#a78bfa' };
    const tex = makePlanetTextures('rocky', d.colors, 31, 512, 256);
    const moon = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(46, 64, 48), new THREE.MeshStandardMaterial({ map: tex.map, bumpMap: tex.bump, bumpScale: 5, roughness: 0.95 }));
    moon.add(body, atmosphere(46, d.atmosphere, 1.2, 3.4, 1.1));
    moon.position.set(280, 90, -330);
    scene.add(moon);
    addUpdater((dt) => { body.rotation.y += dt * 0.01; });
  }
  await step('Placing distant moon');

  const belt = buildAsteroidBelt(95, 106, mobile ? 260 : 620);
  scene.add(belt);
  addUpdater((dt) => { belt.rotation.y += dt * 0.004; });

  /* ---- skill planets ---- */
  const skillPlanets = [];
  for (let i = 0; i < SKILL_PLANETS.length; i++) {
    const d = SKILL_PLANETS[i];
    const radius = d.size * SIZE_SCALE;
    const p = buildPlanet(d, i, { radius, kind: 'skill', rings: d.id === 'ai' || d.id === 'cs', texW: mobile ? 384 : 512, texH: mobile ? 192 : 256 });
    const entry = { data: d, kind: 'skill', ...p, angle: d.angle, orbit: d.orbit, height: d.height, speed: d.speed, paused: false, hover: 0, hovered: false, spin: 0.05 + (i % 3) * 0.02 };
    p.group.userData = { type: 'skill', id: d.id, entry };
    scene.add(p.group);
    skillPlanets.push(entry); all.push(entry);
    await step(`Terraforming ${d.short}`);
  }

  /* ---- project mission planets ---- */
  const projectPlanets = [];
  for (let i = 0; i < PROJECT_PLANETS.length; i++) {
    const d = PROJECT_PLANETS[i];
    const radius = d.size * SIZE_SCALE;
    const p = buildPlanet(d, i + 20, { radius, kind: 'project', rings: false, texW: mobile ? 384 : 768, texH: mobile ? 192 : 384 });
    // holographic mission ring
    const holo = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.35, 0.07, 8, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(d.atmosphere).multiplyScalar(2.2), toneMapped: false, transparent: true, opacity: 0.85 }));
    holo.rotation.x = Math.PI / 2 + 0.5;
    p.group.add(holo);
    const entry = { data: d, kind: 'project', ...p, holo, angle: d.angle, orbit: d.orbit, height: d.height, speed: d.speed, paused: false, hover: 0, hovered: false, spin: 0.04 };
    p.group.userData = { type: 'project', id: d.id, entry };
    scene.add(p.group);
    projectPlanets.push(entry); all.push(entry);
    await step(`Charting ${d.name}`);
  }

  /* ---- faint orbit guides ---- */
  const guides = new THREE.Group();
  all.forEach((e) => {
    const pts = [];
    for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * e.orbit, e.height, Math.sin(a) * e.orbit)); }
    const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: e.data.atmosphere, transparent: true, opacity: e.kind === 'project' ? 0.14 : 0.08, depthWrite: false }));
    guides.add(line);
  });
  scene.add(guides);

  /* ---- animation ---- */
  addUpdater((dt, t) => {
    all.forEach((e) => {
      if (!e.paused) e.angle += e.speed * dt;
      const bob = Math.sin(t * 0.4 + e.orbit) * 0.8;
      e.group.position.set(Math.cos(e.angle) * e.orbit, e.height + bob, Math.sin(e.angle) * e.orbit);
      e.body.rotation.y += e.spin * dt;
      if (e.cloudMesh) e.cloudMesh.rotation.y += e.spin * 1.4 * dt;
      e.moons.forEach((m) => {
        const a = m.phase + t * m.speed;
        m.moon.position.set(Math.cos(a) * m.dist, Math.sin(a) * m.dist * Math.sin(m.tilt), Math.sin(a) * m.dist * Math.cos(m.tilt));
        m.moon.rotation.y += dt * 0.5;
      });
      if (e.holo) e.holo.rotation.z += dt * 0.35;
      // hover feedback
      e.hover += ((e.hovered ? 1 : 0) - e.hover) * Math.min(1, dt * 8);
      const s = 1 + e.hover * 0.07;
      e.body.scale.setScalar(s);
      e.atmo.material.uniforms.uIntensity.value = (e.kind === 'project' ? 1.9 : 1.5) + e.hover * 1.6;
      e.label.material.opacity = 0.72 + e.hover * 0.28;
    });
  });

  onProgress(1, 'Systems online');
  return { skillPlanets, projectPlanets, all, belt };
}
