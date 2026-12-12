import * as THREE from 'three';
import { glowTexture, mulberry32 } from '../utils.js';

const trailVert = /* glsl */ `
  attribute float aAge; attribute float aSize;
  varying float vLife;
  uniform float uLife; uniform float uPx;
  void main() {
    vLife = clamp(aAge / uLife, 0.0, 1.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float alive = step(aAge, uLife) * step(0.0, aAge);
    gl_PointSize = aSize * (1.0 - vLife * 0.7) * uPx * (260.0 / -mv.z) * alive;
    gl_Position = projectionMatrix * mv;
  }
`;
const trailFrag = /* glsl */ `
  varying float vLife;
  void main() {
    vec2 c = gl_PointCoord - 0.5; float d = length(c);
    float a = smoothstep(0.5, 0.0, d); a *= a;
    vec3 col = mix(vec3(0.35, 0.65, 1.0), vec3(0.62, 0.34, 1.0), vLife);
    gl_FragColor = vec4(col * 1.6, a * (1.0 - vLife) * 0.85);
  }
`;

export function createEffects({ scene, hero, mats, palms, scale, mobile }) {
  const px = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
  const rand = mulberry32(31);
  const glowMap = glowTexture();

  /* --- aura energy particles orbiting the body (child of hero, local space) --- */
  const AURA = mobile ? 28 : 56;
  const auraGeo = new THREE.BufferGeometry();
  const auraPos = new Float32Array(AURA * 3);
  const aura = [];
  for (let i = 0; i < AURA; i++) aura.push({ a: rand() * 6.28, r: (0.28 + rand() * 0.22) * scale, y: rand() * 1.9 * scale, v: (0.25 + rand() * 0.4) * scale, w: (rand() > 0.5 ? 1 : -1) * (0.6 + rand()) });
  auraGeo.setAttribute('position', new THREE.BufferAttribute(auraPos, 3));
  const auraMat = new THREE.PointsMaterial({ color: '#6fb4ff', size: 0.16 * scale / 1.9, map: glowMap, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const auraPts = new THREE.Points(auraGeo, auraMat); auraPts.frustumCulled = false;
  hero.add(auraPts);

  /* --- hand energy --- */
  const handGlows = ['L', 'R'].map((s) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#59a6ff', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    sp.scale.setScalar(0.22);
    palms[s].add(sp);
    return sp;
  });

  /* --- flight trail (world-space particle pool) --- */
  const TRAIL = mobile ? 90 : 190;
  const tGeo = new THREE.BufferGeometry();
  const tPos = new Float32Array(TRAIL * 3), tAge = new Float32Array(TRAIL).fill(99), tSize = new Float32Array(TRAIL);
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3));
  tGeo.setAttribute('aAge', new THREE.BufferAttribute(tAge, 1));
  tGeo.setAttribute('aSize', new THREE.BufferAttribute(tSize, 1));
  const tMat = new THREE.ShaderMaterial({ vertexShader: trailVert, fragmentShader: trailFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uLife: { value: 1.25 }, uPx: { value: px } } });
  const trail = new THREE.Points(tGeo, tMat); trail.frustumCulled = false; scene.add(trail);
  let tHead = 0, emitAcc = 0;
  const emit = (x, y, z, size) => {
    const i = tHead; tHead = (tHead + 1) % TRAIL;
    tPos[i * 3] = x; tPos[i * 3 + 1] = y; tPos[i * 3 + 2] = z; tAge[i] = 0; tSize[i] = size;
  };

  /* --- shockwave rings --- */
  const rings = [];
  const ringGeo = new THREE.RingGeometry(0.82, 1, 64).rotateX(-Math.PI / 2);
  function shockwave(worldPos, strength = 1) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#6fb4ff').multiplyScalar(2), transparent: true, opacity: 0.9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.position.copy(worldPos); m.position.y += 0.08;
    scene.add(m);
    rings.push({ m, t: 0, max: 7 * strength });
    // debris sparks
    for (let i = 0; i < 26; i++) {
      const a = rand() * 6.28, sp = (1.5 + rand() * 4) * strength;
      sparks.push({ p: worldPos.clone().add(new THREE.Vector3(0, 0.15, 0)), v: new THREE.Vector3(Math.cos(a) * sp, 1.5 + rand() * 3, Math.sin(a) * sp), t: 0 });
    }
  }
  const sparks = [];
  const SPK = 80;
  const sGeo = new THREE.BufferGeometry(); const sPos = new Float32Array(SPK * 3).fill(-9999);
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const sMat = new THREE.PointsMaterial({ color: '#9fd0ff', size: 0.16, map: glowMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sPts = new THREE.Points(sGeo, sMat); sPts.frustumCulled = false; scene.add(sPts);

  /* --- lights: soft purple rim + blue key bounce, attached to the hero --- */
  const rim = new THREE.PointLight('#a45cff', 22, 11, 1.6); rim.position.set(0.7 * scale, 2.6 * scale * 0.7, -1.4 * scale); hero.add(rim);
  const bounce = new THREE.PointLight('#4d8dff', 9, 8, 1.8); bounce.position.set(0, 0.5 * scale, 1.2 * scale); hero.add(bounce);

  const tmp = new THREE.Vector3();
  function update(dt, t, s) {
    // circuit energy flowing through the armour (scrolling emissive map + pulse)
    const flow = 0.18 + s.fly01 * 0.5 + s.speed01 * 0.15;
    mats.circuit.offset.y = (mats.circuit.offset.y - dt * flow) % 1;
    mats.circuit.offset.x = (mats.circuit.offset.x + dt * flow * 0.35) % 1;
    mats.suit.emissiveIntensity = 0.28 + 0.1 * Math.sin(t * 2.4) + s.power * 0.4;
    mats.glow.emissiveIntensity = 3.0 + 0.45 * Math.sin(t * 3.1) + s.power * 1.2;
    mats.glowSoft.emissiveIntensity = 2.2 + 0.4 * Math.sin(t * 2.2 + 1);

    // aura
    for (let i = 0; i < AURA; i++) {
      const p = aura[i];
      p.y += p.v * dt * (0.5 + s.power); p.a += p.w * dt;
      if (p.y > 2.0 * scale) { p.y = 0; p.a = rand() * 6.28; }
      const rr = p.r * (1 - 0.35 * Math.sin((p.y / (2 * scale)) * Math.PI));
      auraPos[i * 3] = Math.cos(p.a) * rr; auraPos[i * 3 + 1] = p.y; auraPos[i * 3 + 2] = Math.sin(p.a) * rr;
    }
    auraGeo.attributes.position.needsUpdate = true;
    auraMat.opacity = 0.35 + 0.4 * (s.power + s.fly01 * 0.5);

    // hands
    handGlows.forEach((h, i) => { const k = 0.14 + s.power * 0.3 + 0.03 * Math.sin(t * 5 + i * 2); h.scale.setScalar(k * (1 + s.fly01 * 0.5)); h.material.opacity = 0.35 + s.power * 0.55; });

    // trail emission
    const flying = s.fly01 > 0.3 && s.speed > 3;
    if (flying) {
      emitAcc += dt * (40 + Math.min(80, s.speed * 3));
      while (emitAcc >= 1) {
        emitAcc -= 1;
        const j = () => (rand() - 0.5) * 0.5 * scale;
        tmp.set(j() * 0.6, 0.35 * scale + j() * 0.4, -0.2 * scale).applyMatrix4(hero.matrixWorld);
        emit(tmp.x + j() * 0.4, tmp.y + j() * 0.4, tmp.z + j() * 0.4, 0.5 + rand() * 0.6);
        tmp.set((rand() > 0.5 ? 1 : -1) * 0.07 * scale, 1.0 * scale, 0).applyMatrix4(hero.matrixWorld);
        if (rand() > 0.6) emit(tmp.x, tmp.y, tmp.z, 0.35 + rand() * 0.4);
      }
    } else emitAcc = 0;
    for (let i = 0; i < TRAIL; i++) if (tAge[i] < 90) tAge[i] += dt;
    tGeo.attributes.aAge.needsUpdate = true; tGeo.attributes.position.needsUpdate = true; tGeo.attributes.aSize.needsUpdate = true;

    // shockwaves + sparks
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.t += dt; const k = r.t / 0.9;
      const e = 1 - Math.pow(1 - Math.min(1, k), 3);
      r.m.scale.setScalar(0.4 + e * r.max); r.m.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); }
    }
    let si = 0;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i]; sp.t += dt; sp.v.y -= 9 * dt; sp.p.addScaledVector(sp.v, dt);
      if (sp.t > 1.0) sparks.splice(i, 1);
    }
    for (let i = 0; i < SPK; i++) {
      if (i < sparks.length) { sPos[i * 3] = sparks[i].p.x; sPos[i * 3 + 1] = sparks[i].p.y; sPos[i * 3 + 2] = sparks[i].p.z; }
      else { sPos[i * 3 + 1] = -9999; }
    }
    sGeo.attributes.position.needsUpdate = true;
    sMat.opacity = sparks.length ? 0.9 : 0;

    rim.intensity = 7 + 3 * s.power; bounce.intensity = 3 + 2 * s.power;
  }
  return { update, shockwave };
}
