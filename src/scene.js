import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mulberry32, glowSprite, isMobile } from './utils.js';
import { addUpdater } from './animations.js';

export const SUN_DIR = new THREE.Vector3(0.75, 0.38, 0.55).normalize();

/* ---------- Nebula sky dome (procedural, blue + purple) ---------- */
const nebulaVert = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const nebulaFrag = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform float uTime;
  float hash(vec3 p) { p = fract(p * 0.3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float a = .5, s = 0.;
    for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= .5; }
    return s;
  }
  void main() {
    vec3 d = normalize(vDir);
    vec3 p = d * 2.2 + vec3(uTime * 0.004, 0.0, uTime * 0.003);
    float warp = fbm(p * 1.4 + 3.0);
    float cloud = fbm(p + warp * 1.6);
    float cloud2 = fbm(p * 2.1 - warp * 1.1 + 9.0);

    vec3 navy = vec3(0.008, 0.012, 0.05);
    vec3 blue = vec3(0.08, 0.22, 0.95);
    vec3 cyan = vec3(0.12, 0.55, 1.0);
    vec3 purple = vec3(0.48, 0.12, 0.95);
    vec3 magenta = vec3(0.85, 0.2, 0.9);

    float mBlue = smoothstep(0.5, 0.9, cloud);
    float mPurple = smoothstep(0.52, 0.92, cloud2 * 0.9 + (1.0 - cloud) * 0.2);
    // two large-scale bands so colour regions feel intentional
    float region = smoothstep(-0.6, 0.7, d.x * 0.8 + d.y * 0.4);
    vec3 col = navy;
    col += blue * mBlue * (0.55 * (1.0 - region) + 0.18);
    col += cyan * pow(mBlue, 3.0) * 0.35 * (1.0 - region);
    col += purple * mPurple * (0.65 * region + 0.2);
    col += magenta * pow(mPurple, 3.5) * 0.4 * region;
    // dust lanes
    float lane = smoothstep(0.5, 0.72, fbm(p * 3.0 + 40.0));
    col *= 1.0 - lane * 0.55;
    // bright galactic haze band
    float band = exp(-pow(d.y + 0.15 * sin(d.x * 3.0), 2.0) * 14.0);
    col += vec3(0.12, 0.14, 0.4) * band * (0.25 + cloud * 0.6);
    col *= 0.42;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function createNebula() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: nebulaVert,
    fragmentShader: nebulaFrag,
    uniforms: { uTime: { value: 0 } },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 32), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

/* ---------- Stars ---------- */
const starVert = /* glsl */ `
  attribute float aSize; attribute float aPhase; attribute vec3 aColor;
  varying vec3 vColor; varying float vTw;
  uniform float uTime; uniform float uPx;
  void main() {
    vColor = aColor;
    vTw = 0.75 + 0.25 * sin(uTime * (0.6 + aPhase) + aPhase * 40.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPx * vTw;
    gl_Position = projectionMatrix * mv;
  }
`;
const starFrag = /* glsl */ `
  varying vec3 vColor; varying float vTw;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float core = smoothstep(0.5, 0.0, d);
    float a = pow(core, 2.2) * vTw;
    gl_FragColor = vec4(vColor * (1.0 + core), a);
  }
`;

function createStars(count, rMin, rMax, sizeRange, seed, uPx) {
  const rand = mulberry32(seed);
  const pos = new Float32Array(count * 3), size = new Float32Array(count), phase = new Float32Array(count), color = new Float32Array(count * 3);
  const palette = [new THREE.Color('#ffffff'), new THREE.Color('#bcd2ff'), new THREE.Color('#d6c4ff'), new THREE.Color('#fff1d8'), new THREE.Color('#8fb4ff')];
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1, th = rand() * Math.PI * 2, r = rMin + rand() * (rMax - rMin);
    const s = Math.sqrt(1 - u * u);
    pos.set([r * s * Math.cos(th), r * u, r * s * Math.sin(th)], i * 3);
    size[i] = sizeRange[0] + Math.pow(rand(), 4) * (sizeRange[1] - sizeRange[0]);
    phase[i] = rand();
    const c = palette[Math.floor(rand() * palette.length)];
    color.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  g.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const m = new THREE.ShaderMaterial({
    vertexShader: starVert, fragmentShader: starFrag, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, uniforms: { uTime: { value: 0 }, uPx: { value: uPx } }
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}

/* ---------- Cosmic dust (parallax depth near the station) ---------- */
function createDust(count, radius) {
  const rand = mulberry32(99);
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 18 + Math.pow(rand(), 0.7) * radius;
    const th = rand() * Math.PI * 2, y = (rand() - 0.5) * radius * 0.6;
    pos.set([Math.cos(th) * r, y, Math.sin(th) * r], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({
    size: 0.35, color: '#a9b8ff', transparent: true, opacity: 0.55, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true, map: null
  });
  return new THREE.Points(g, m);
}

/* ---------- Main factory ---------- */
export function createScene(canvas) {
  const mobile = isMobile();
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' });
  } catch (e) {
    return { error: e };
  }
  const pixelRatio = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#02030f');

  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 4000);
  camera.position.set(34, 18, 58);

  /* Sky */
  const nebula = createNebula();
  scene.add(nebula);

  // Environment map from the nebula for realistic metal reflections.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(createNebula());
  const envLight = glowSprite('#ffffff', 300, 1); // bright "sun" spot in reflections
  envLight.position.copy(SUN_DIR).multiplyScalar(900);
  envScene.add(envLight);
  scene.environment = pmrem.fromScene(envScene, 0.02, 1, 3000).texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();

  /* Stars and dust */
  const stars = [
    createStars(mobile ? 2500 : 5500, 900, 1400, [1.2 * pixelRatio, 4.2 * pixelRatio], 11, 1),
    createStars(mobile ? 120 : 260, 800, 1300, [5 * pixelRatio, 12 * pixelRatio], 23, 1)
  ];
  stars.forEach((s) => scene.add(s));
  const dust = createDust(mobile ? 700 : 1800, 150);
  scene.add(dust);

  /* Lighting: warm sun key + blue/purple neon fill */
  const sun = new THREE.DirectionalLight('#fff4e4', 3.1);
  sun.position.copy(SUN_DIR).multiplyScalar(120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 2048 : 4096, mobile ? 2048 : 4096);
  const sc = sun.shadow.camera;
  sc.left = -66; sc.right = 66; sc.top = 66; sc.bottom = -66; sc.near = 20; sc.far = 300;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  scene.add(sun);

  scene.add(new THREE.HemisphereLight('#6b8cff', '#4b1a8a', 0.55));
  // soft viewer-side fill so planets stay readable when the camera orbits to their shadow side
  scene.add(camera);
  const viewFill = new THREE.DirectionalLight('#a9c1ff', 0.85);
  viewFill.position.set(-2, 2, 3);
  viewFill.target.position.set(0, 0, -1);
  camera.add(viewFill, viewFill.target);
  const fillBlue = new THREE.PointLight('#4d7cff', 90, 90, 1.6); fillBlue.position.set(-22, -6, 18); scene.add(fillBlue);
  const fillPurple = new THREE.PointLight('#a35cff', 90, 90, 1.6); fillPurple.position.set(22, 10, -22); scene.add(fillPurple);

  // Distant sun disk + flare
  const sunGlow = glowSprite('#ffe9c4', 140, 0.9);
  sunGlow.position.copy(SUN_DIR).multiplyScalar(1100);
  scene.add(sunGlow);
  const sunCore = glowSprite('#ffffff', 40, 1);
  sunCore.position.copy(sunGlow.position);
  scene.add(sunCore);

  /* Post-processing: bloom for neon + glow */
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), mobile ? 0.4 : 0.55, 0.6, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  addUpdater((dt, t) => {
    nebula.material.uniforms.uTime.value = t;
    stars.forEach((s) => (s.material.uniforms.uTime.value = t));
    dust.rotation.y += dt * 0.004;
  });

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  return { renderer, scene, camera, composer, sun, mobile, resize };
}
