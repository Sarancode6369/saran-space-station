import * as THREE from 'three';

/* ------------------------------------------------------------------
 * Lightweight cloth: a 9 x 13 verlet particle grid pinned to the shoulders,
 * with structural + shear constraints, aerodynamic drag against the
 * relative wind (so it streams backward when running / flying), gravity,
 * simple body capsule collisions and a floor plane. ~117 particles, so it
 * stays cheap on mobile.
 * ------------------------------------------------------------------ */
const COLS = 9, ROWS = 13;

function edgeGlowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128);
  const side = (x0, x1, y0, y1, vertical) => {
    const gr = vertical ? g.createLinearGradient(x0, 0, x1, 0) : g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, 'rgba(70,150,255,0)'); gr.addColorStop(1, 'rgba(70,150,255,1)');
    g.fillStyle = gr;
  };
  side(0, 0, 100, 128, false); g.fillRect(0, 100, 128, 28);       // hem
  side(0, 14, 0, 0, true); g.fillRect(0, 0, 14, 128);             // left edge
  g.save(); g.translate(128, 0); g.scale(-1, 1); side(0, 14, 0, 0, true); g.fillRect(0, 0, 14, 128); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createCape({ scene, chest, hips, thighs, scale = 1.9 }) {
  const N = COLS * ROWS;
  const pos = new Float32Array(N * 3), prev = new Float32Array(N * 3), pin = new Uint8Array(N);
  const idx = (r, c) => r * COLS + c;
  const S = scale;

  // local (chest-space) anchor points for the top row: slightly curved collar line
  const anchors = [];
  for (let c = 0; c < COLS; c++) {
    const k = c / (COLS - 1) * 2 - 1; // -1..1
    anchors.push(new THREE.Vector3(k * 0.2, 0.3 - 0.025 * (1 - k * k) * -1 - 0.03 * Math.abs(k), -0.152 - 0.03 * (1 - k * k)));
  }
  for (let c = 0; c < COLS; c++) pin[idx(0, c)] = 1;

  // constraints
  const cons = [];
  const rowW = (r) => THREE.MathUtils.lerp(0.4, 1.0, Math.pow(r / (ROWS - 1), 0.9)) * S;
  const dy = 0.095 * S;
  const addC = (a, b, rest, k = 1) => cons.push({ a, b, rest, k });
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c < COLS - 1) addC(idx(r, c), idx(r, c + 1), rowW(r) / (COLS - 1));
      if (r < ROWS - 1) {
        const wTop = rowW(r) / (COLS - 1), wBot = rowW(r + 1) / (COLS - 1);
        const hx = (c - (COLS - 1) / 2);
        const rest = Math.hypot(dy, hx * (wBot - wTop));
        addC(idx(r, c), idx(r + 1, c), rest);
        if (c < COLS - 1) {
          addC(idx(r, c), idx(r + 1, c + 1), Math.hypot(dy, (hx + 1) * wBot - hx * wTop), 0.8);
          addC(idx(r, c + 1), idx(r + 1, c), Math.hypot(dy, (hx) * wBot - (hx + 1) * wTop), 0.8);
        }
      }
      if (r < ROWS - 2) addC(idx(r, c), idx(r + 2, c), dy * 2 * 0.98, 0.25); // bend resistance
    }
  }

  // mesh
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const uv = new Float32Array(N * 2);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { uv[idx(r, c) * 2] = c / (COLS - 1); uv[idx(r, c) * 2 + 1] = 1 - r / (ROWS - 1); }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const index = [];
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) {
    const a = idx(r, c), b = idx(r, c + 1), d = idx(r + 1, c), e = idx(r + 1, c + 1);
    index.push(a, d, b, b, d, e);
  }
  geo.setIndex(index);
  const glowTex = edgeGlowTexture();
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#0a2bd1', roughness: 0.42, metalness: 0.12, sheen: 1, sheenColor: new THREE.Color('#5aa4ff'), sheenRoughness: 0.45,
    clearcoat: 0.25, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: glowTex, emissiveIntensity: 1.1, envMapIntensity: 1.2
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  scene.add(mesh);

  const v = new THREE.Vector3(), w = new THREE.Vector3(), n = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), rw = new THREE.Vector3();
  const anchorWorld = anchors.map(() => new THREE.Vector3());
  const P = (i, out) => out.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const setP = (i, x, y, z) => { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; };

  function updateAnchors() {
    chest.updateWorldMatrix(true, false);
    anchors.forEach((a, i) => anchorWorld[i].copy(a).multiplyScalar(1).applyMatrix4(chest.matrixWorld));
  }

  function reset() {
    updateAnchors();
    const back = new THREE.Vector3(0, 0, -1).transformDirection(chest.matrixWorld);
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const a = anchorWorld[c];
      const k = c / (COLS - 1) * 2 - 1;
      const x = a.x, y = a.y - r * dy, z = a.z;
      v.copy(a).addScaledVector(back, r * 0.012 * S);
      v.y = y; v.x += k * (rowW(r) - rowW(0)) * 0.5;
      setP(idx(r, c), v.x, v.y, v.z);
      prev.set([v.x, v.y, v.z], idx(r, c) * 3);
    }
    writeGeometry();
  }

  function writeGeometry() {
    const attr = geo.attributes.position;
    attr.array.set(pos);
    attr.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  // body colliders in world space
  const hipsW = new THREE.Vector3(), chestW = new THREE.Vector3(), kneeW = [new THREE.Vector3(), new THREE.Vector3()];
  function pushOutCapsule(p, a, b, r) {
    tmpA.copy(b).sub(a); const len2 = tmpA.lengthSq();
    let t = len2 > 0 ? Math.max(0, Math.min(1, tmpB.copy(p).sub(a).dot(tmpA) / len2)) : 0;
    tmpB.copy(a).addScaledVector(tmpA, t);
    w.copy(p).sub(tmpB); const d = w.length();
    if (d < r) { if (d < 1e-5) w.set(0, 0, -1); else w.multiplyScalar(1 / d); p.copy(tmpB).addScaledVector(w, r); return true; }
    return false;
  }

  let time = 0;
  function update(dt, { shift, velocity, floorY = -1e9, wind = 1 } = {}) {
    if (!(dt > 1e-4)) return;
    dt = Math.min(dt, 1 / 30);
    time += dt;
    if (!Number.isFinite(pos[N * 3 - 1])) reset();
    updateAnchors();
    // moving frame of reference (e.g. rotating dock): translate free particles with it
    if (shift) for (let i = 0; i < N; i++) { if (pin[i]) continue; pos[i * 3] += shift.x; pos[i * 3 + 1] += shift.y; pos[i * 3 + 2] += shift.z; prev[i * 3] += shift.x; prev[i * 3 + 1] += shift.y; prev[i * 3 + 2] += shift.z; }

    // colliders
    hips.getWorldPosition(hipsW);
    chest.localToWorld(chestW.set(0, 0.22, -0.02));
    thighs.forEach((t, i) => t.getWorldPosition(kneeW[i]));
    const R_TORSO = 0.2 * S, R_LEG = 0.1 * S;

    // wind: ambient breeze + relative wind from motion
    const speed = velocity ? velocity.length() : 0;
    for (let i = 0; i < N; i++) {
      if (pin[i]) continue;
      const r = Math.floor(i / COLS), c = i % COLS;
      P(i, v);
      // normal from neighbours
      const r0 = Math.max(0, r - 1), r1 = Math.min(ROWS - 1, r + 1), c0 = Math.max(0, c - 1), c1 = Math.min(COLS - 1, c + 1);
      P(idx(r, c1), tmpA).sub(P(idx(r, c0), tmpB));
      P(idx(r1, c), w).sub(P(idx(r0, c), n));
      n.copy(tmpA).cross(w);
      if (n.lengthSq() < 1e-10) continue;
      n.normalize();
      // velocity of particle
      const vx = (pos[i * 3] - prev[i * 3]) / dt, vy = (pos[i * 3 + 1] - prev[i * 3 + 1]) / dt, vz = (pos[i * 3 + 2] - prev[i * 3 + 2]) / dt;
      const breeze = wind * (0.9 + 0.5 * Math.sin(time * 1.3 + r * 0.45 + c * 0.3)) ;
      rw.set(
        (velocity ? -velocity.x : 0) + 0.35 * breeze * Math.sin(time * 0.7 + r * 0.3) - vx,
        (velocity ? -velocity.y : 0) + 0.18 * Math.sin(time * 1.1 + c) - vy,
        (velocity ? -velocity.z : 0) - 0.5 * breeze * (0.6 + 0.4 * Math.sin(time * 0.9 + r * 0.5)) - vz
      );
      const f = n.dot(rw) * 0.9;
      const k = dt * dt * (r / (ROWS - 1) * 0.6 + 0.4);
      pos[i * 3] += n.x * f * k * 1.0; pos[i * 3 + 1] += n.y * f * k; pos[i * 3 + 2] += n.z * f * k;
    }

    // verlet integration
    const g = -9.8 * 0.65 * dt * dt * (speed > 6 ? 0.55 : 1);
    const damp = 0.985;
    for (let i = 0; i < N; i++) {
      if (pin[i]) continue;
      for (let a = 0; a < 3; a++) {
        const cur = pos[i * 3 + a];
        pos[i * 3 + a] += (cur - prev[i * 3 + a]) * damp + (a === 1 ? g : 0);
        prev[i * 3 + a] = cur;
      }
    }
    // pin the top row to the shoulders
    for (let c = 0; c < COLS; c++) { const i = idx(0, c); setP(i, anchorWorld[c].x, anchorWorld[c].y, anchorWorld[c].z); prev.set([anchorWorld[c].x, anchorWorld[c].y, anchorWorld[c].z], i * 3); }

    // constraints + collisions
    for (let it = 0; it < 5; it++) {
      for (let k = 0; k < cons.length; k++) {
        const { a, b, rest, k: stiff } = cons[k];
        const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2];
        let dx = bx - ax, dy2 = by - ay, dz = bz - az;
        const d = Math.hypot(dx, dy2, dz) || 1e-6;
        const diff = ((d - rest) / d) * 0.5 * stiff;
        dx *= diff; dy2 *= diff; dz *= diff;
        const pa = pin[a], pb = pin[b];
        if (!pa && !pb) { pos[a * 3] += dx; pos[a * 3 + 1] += dy2; pos[a * 3 + 2] += dz; pos[b * 3] -= dx; pos[b * 3 + 1] -= dy2; pos[b * 3 + 2] -= dz; }
        else if (pa && !pb) { pos[b * 3] -= dx * 2; pos[b * 3 + 1] -= dy2 * 2; pos[b * 3 + 2] -= dz * 2; }
        else if (!pa && pb) { pos[a * 3] += dx * 2; pos[a * 3 + 1] += dy2 * 2; pos[a * 3 + 2] += dz * 2; }
      }
      if (it % 2 === 0) {
        for (let i = COLS; i < N; i++) {
          P(i, v);
          let hit = pushOutCapsule(v, hipsW, chestW, R_TORSO);
          hit = pushOutCapsule(v, hipsW, kneeW[0], R_LEG) || hit;
          hit = pushOutCapsule(v, hipsW, kneeW[1], R_LEG) || hit;
          if (v.y < floorY + 0.03) { v.y = floorY + 0.03; hit = true; }
          if (hit) setP(i, v.x, v.y, v.z);
        }
      }
    }
    writeGeometry();
  }

  reset();
  return { mesh, update, reset, material: mat, dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); } };
}
