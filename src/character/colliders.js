import * as THREE from 'three';

/**
 * Shared keep-out volumes used by both the hero (free flight) and the follow camera:
 * planets (+ moons), the home world, the station hub cylinder and each station module (capsules).
 */
export function createColliders({ scene, station, planets }) {
  const home = scene.userData.home;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), c = new THREE.Vector3();
  const HUB = { radius: 19, yMin: -10, yMax: 24 };

  function push(p, r, { ignore = null } = {}) {
    let moved = false;
    for (const e of planets.all) {
      if (e === ignore) continue;
      const R = e.radius * 1.9 + 2 + r;
      d.copy(p).sub(e.group.position);
      const len = d.length();
      if (len < R) { p.copy(e.group.position).addScaledVector(d.normalize(), R); moved = true; }
    }
    if (home) {
      d.copy(p).sub(home.center);
      const len = d.length(), R = home.radius + 3 + r;
      if (len < R) { p.copy(home.center).addScaledVector(d.normalize(), R); moved = true; }
    }
    // hub + ring cylinder
    const rho = Math.hypot(p.x, p.z), rr = HUB.radius + r;
    if (rho < rr && p.y > HUB.yMin - r && p.y < HUB.yMax + r) {
      const pr = rr - rho, pu = HUB.yMax + r - p.y, pd = p.y - (HUB.yMin - r);
      const m = Math.min(pr, pu, pd);
      if (m === pu) p.y = HUB.yMax + r; else if (m === pd) p.y = HUB.yMin - r;
      else { const k = rho > 1e-3 ? rr / rho : 0; if (k) { p.x *= k; p.z *= k; } else p.x = rr; }
      moved = true;
    }
    // modules as capsules
    station.modules.forEach((m) => {
      const u = m.userData;
      a.set(-1.2, 0, 0).applyMatrix4(m.matrixWorld);
      b.set(u.length + 2.2, 0, 0).applyMatrix4(m.matrixWorld);
      const rad = u.radius + 1.2 + r;
      d.copy(b).sub(a);
      const t = Math.max(0, Math.min(1, c.copy(p).sub(a).dot(d) / d.lengthSq()));
      c.copy(a).addScaledVector(d, t);
      const off = d.copy(p).sub(c), len = off.length();
      if (len < rad) { if (len < 1e-4) off.set(0, 1, 0); else off.multiplyScalar(1 / len); p.copy(c).addScaledVector(off, rad); moved = true; }
    });
    return moved;
  }
  return { push };
}
