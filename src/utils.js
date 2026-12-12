import * as THREE from 'three';

/* ---------- Deterministic random + seamless value noise ---------- */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y, s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

const smooth = (t) => t * t * (3 - 2 * t);

// Value noise that wraps horizontally with period `px` (seamless on a sphere).
function noise2(x, y, px, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = smooth(x - xi), fy = smooth(y - yi);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
  const a = hash2(x0, yi, seed), b = hash2(x1, yi, seed);
  const c = hash2(x0, yi + 1, seed), d = hash2(x1, yi + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function fbm(u, v, octaves, baseFreq, seed) {
  let amp = 0.5, sum = 0, norm = 0, f = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(u * f, v * f * 0.5, f, seed + o * 17);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

const hex = (c) => new THREE.Color(c);
function ramp(t, c0, c1, c2, out) {
  t = Math.min(1, Math.max(0, t));
  if (t < 0.5) out.copy(c0).lerp(c1, t * 2);
  else out.copy(c1).lerp(c2, (t - 0.5) * 2);
  return out;
}

/* ---------- Procedural planet textures ---------- */
export function makePlanetTextures(type, colors, seed = 1, w = 512, h = 256) {
  const [c0, c1, c2] = colors.map(hex);
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  };
  const colorCanvas = mk(), bumpCanvas = mk(), emisCanvas = type === 'lava' || type === 'crystal' ? mk() : null;
  const cctx = colorCanvas.getContext('2d'), bctx = bumpCanvas.getContext('2d');
  const ectx = emisCanvas ? emisCanvas.getContext('2d') : null;
  const cImg = cctx.createImageData(w, h), bImg = bctx.createImageData(w, h);
  const eImg = ectx ? ectx.createImageData(w, h) : null;
  const col = new THREE.Color();
  const land = new THREE.Color('#3f8f4e'), sand = new THREE.Color('#b09a5c'), snow = new THREE.Color('#f4f8ff');
  const deep = c0.clone(), shallow = c1.clone();

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = Math.abs(v - 0.5) * 2; // 0 equator .. 1 pole
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const i = (y * w + x) * 4;
      let height = fbm(u, v, 6, 4, seed);
      let r, g, b, bump = height, er = 0, eg = 0, eb = 0;

      switch (type) {
        case 'ocean': {
          if (height > 0.54) {
            const t = (height - 0.54) / 0.4;
            col.copy(land).lerp(sand, t * 0.8);
            if (t > 0.7) col.lerp(snow, (t - 0.7) * 2.5);
            bump = height;
          } else {
            col.copy(deep).lerp(shallow, Math.pow(height / 0.54, 2.2));
            bump = 0.4;
          }
          if (lat > 0.86) col.lerp(snow, (lat - 0.86) * 7);
          break;
        }
        case 'ice': {
          const streak = fbm(u + height * 0.15, v * 1.5, 5, 6, seed + 9);
          ramp(streak, c0, c1, c2, col);
          if (lat > 0.8) col.lerp(c2, (lat - 0.8) * 4);
          const crack = Math.abs(fbm(u, v, 4, 10, seed + 4) - 0.5) < 0.012 ? 1 : 0;
          if (crack) col.lerp(c2, 0.8);
          break;
        }
        case 'gas': {
          const warp = fbm(u, v, 5, 3, seed + 3) * 0.35;
          const band = 0.5 + 0.5 * Math.sin((v + warp) * 34 + fbm(u, v, 4, 6, seed) * 5);
          ramp(band * 0.8 + height * 0.2, c0, c1, c2, col);
          bump = 0.5 + band * 0.1;
          break;
        }
        case 'cloud': {
          const swirl = fbm(u + fbm(u, v, 4, 5, seed + 1) * 0.12, v, 6, 3, seed + 2);
          ramp(swirl, c0, c1, c2, col);
          bump = swirl * 0.4;
          break;
        }
        case 'lava': {
          const ridge = 1 - Math.abs(fbm(u, v, 5, 5, seed + 8) - 0.5) * 2;
          const crack = Math.pow(ridge, 9);
          col.copy(c0).multiplyScalar(0.55 + height * 0.7);
          const glow = Math.min(1, crack * 1.5);
          er = (c1.r * glow + c2.r * glow * glow) * 255;
          eg = (c1.g * glow + c2.g * glow * glow) * 255;
          eb = (c1.b * glow + c2.b * glow * glow) * 255;
          bump = height * (1 - crack * 0.6);
          break;
        }
        case 'crystal': {
          const cell = fbm(u, v, 3, 9, seed + 5);
          const ridge = 1 - Math.abs(fbm(u, v, 4, 8, seed + 6) - 0.5) * 2;
          ramp(cell, c0, c1, c2, col);
          const edge = Math.pow(ridge, 14);
          col.lerp(c2, edge * 0.55);
          er = c2.r * edge * 255 * 0.8; eg = c2.g * edge * 255 * 0.8; eb = c2.b * edge * 255 * 0.8;
          bump = 0.35 + ridge * 0.4;
          break;
        }
        default: { // rocky
          const crater = fbm(u, v, 5, 12, seed + 11);
          ramp(height * 0.75 + crater * 0.25, c0, c1, c2, col);
          if (crater > 0.62) col.multiplyScalar(0.75);
          bump = height * 0.7 + crater * 0.3;
        }
      }
      r = col.r * 255; g = col.g * 255; b = col.b * 255;
      cImg.data[i] = r; cImg.data[i + 1] = g; cImg.data[i + 2] = b; cImg.data[i + 3] = 255;
      const bv = Math.min(255, Math.max(0, bump * 255));
      bImg.data[i] = bImg.data[i + 1] = bImg.data[i + 2] = bv; bImg.data[i + 3] = 255;
      if (eImg) { eImg.data[i] = er; eImg.data[i + 1] = eg; eImg.data[i + 2] = eb; eImg.data[i + 3] = 255; }
    }
  }
  cctx.putImageData(cImg, 0, 0);
  bctx.putImageData(bImg, 0, 0);
  if (ectx) ectx.putImageData(eImg, 0, 0);

  const toTex = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: toTex(colorCanvas, true), bump: toTex(bumpCanvas, false), emissive: emisCanvas ? toTex(emisCanvas, true) : null };
}

// Transparent cloud layer texture (white noise alpha) for Earth-like planets.
export function makeCloudTexture(seed = 5, w = 512, h = 256, coverage = 0.5) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = fbm(x / w, y / h, 6, 4, seed);
      const a = Math.min(1, Math.max(0, (n - coverage) * 3.2));
      const i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- Soft radial glow sprite texture ---------- */
let _glow;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c);
  _glow.colorSpace = THREE.SRGBColorSpace;
  return _glow;
}

export function glowSprite(color, scale, opacity = 1) {
  const m = new THREE.SpriteMaterial({
    map: glowTexture(), color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(scale);
  return s;
}

/* ---------- Canvas texture: lit window panels for hull plating ---------- */
export function makeHullTexture(seed = 3) {
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const rand = mulberry32(seed);
  g.fillStyle = '#9aa3b8';
  g.fillRect(0, 0, w, h);
  // panel grid
  for (let y = 0; y < h; y += 64) {
    for (let x = 0; x < w; x += 64) {
      const shade = 150 + rand() * 50;
      g.fillStyle = `rgb(${shade},${shade + 6},${shade + 22})`;
      g.fillRect(x + 2, y + 2, 60, 60);
      if (rand() > 0.6) {
        g.fillStyle = 'rgba(20,24,50,0.35)';
        g.fillRect(x + 8, y + 10, 24 + rand() * 20, 6);
      }
    }
  }
  g.strokeStyle = 'rgba(20,24,50,0.55)';
  g.lineWidth = 2;
  for (let i = 0; i <= w; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
  }
  // grime
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = `rgba(10,12,30,${rand() * 0.08})`;
    g.fillRect(rand() * w, rand() * h, 2 + rand() * 18, 1 + rand() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Window-strip emissive texture (rows of lit windows).
export function makeWindowTexture(seed = 7, tint = ['#7fb0ff', '#c4a0ff', '#ffe9b0']) {
  const w = 512, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const rand = mulberry32(seed);
  g.fillStyle = '#05071a';
  g.fillRect(0, 0, w, h);
  for (let row = 0; row < 3; row++) {
    for (let x = 4; x < w - 12; x += 16) {
      if (rand() > 0.22) {
        g.fillStyle = tint[Math.floor(rand() * tint.length)];
        g.globalAlpha = 0.55 + rand() * 0.45;
        g.fillRect(x, 14 + row * 38, 11, 20);
      }
    }
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Portrait variant (windows run along the V axis) for cylinder modules.
export function makeWindowTextureV(seed = 9, tint) {
  const src = makeWindowTexture(seed, tint).image;
  const c = document.createElement('canvas');
  c.width = src.height; c.height = src.width;
  const g = c.getContext('2d');
  g.translate(c.width, 0);
  g.rotate(Math.PI / 2);
  g.drawImage(src, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Solar cell texture: dark blue photovoltaic grid with gold frame.
export function makeSolarTexture() {
  const w = 256, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, w, h);
  grd.addColorStop(0, '#0b1a5c'); grd.addColorStop(0.5, '#1c3fae'); grd.addColorStop(1, '#101c66');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(160,190,255,0.55)'; g.lineWidth = 1.5;
  for (let x = 0; x <= w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1;
  for (let x = 16; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  g.strokeStyle = '#c9a227'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* ---------- Misc helpers ---------- */
export const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 760;

export function disposeObject(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
  });
}

export const damp = (a, b, lambda, dt) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-lambda * dt));
