// Keyboard + on-screen touch controls for the Commander.
// x: +1 = right, z: +1 = forward (both relative to the camera).
export function createInput({ onAnyMoveKey = () => {} } = {}) {
  const held = new Set();
  const edge = { jump: false, fly: false, interact: false, exit: false, cam: false };
  const joy = { x: 0, z: 0, mag: 0 };
  const touchHeld = { jump: false };
  let enabled = false;

  const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyF', 'KeyE', 'ShiftLeft', 'ShiftRight', 'KeyV']);

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.metaKey || e.altKey) return;
    if (MOVE.has(e.code)) {
      if (!enabled) { if (e.code !== 'ShiftLeft' && e.code !== 'ShiftRight') onAnyMoveKey(e.code); }
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    }
    if (e.repeat) return;
    held.add(e.code);
    if (e.code === 'Space') edge.jump = true;
    else if (e.code === 'KeyF') edge.fly = true;
    else if (e.code === 'KeyE') edge.interact = true;
    else if (e.code === 'KeyV') edge.cam = true;
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  /* ---- touch UI ---- */
  const ui = document.getElementById('touch-ui');
  const base = document.getElementById('joy'), knob = document.getElementById('joy-knob');
  if (base) {
    let id = null; const R = 48;
    const move = (e) => {
      const r = base.getBoundingClientRect();
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(dx, dy); if (m > R) { dx = (dx / m) * R; dy = (dy / m) * R; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const mag = Math.min(1, m / R);
      if (mag < 0.14) { joy.x = joy.z = joy.mag = 0; return; }
      joy.x = dx / R; joy.z = -dy / R; joy.mag = mag;
    };
    base.addEventListener('pointerdown', (e) => { id = e.pointerId; base.setPointerCapture(id); move(e); e.preventDefault(); });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const end = (e) => { if (e.pointerId !== id) return; id = null; joy.x = joy.z = joy.mag = 0; knob.style.transform = ''; };
    base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
  }
  const btn = (id, down, up) => {
    const el = document.getElementById(id); if (!el) return;
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.classList.add('on'); down(); });
    const rel = () => { el.classList.remove('on'); if (up) up(); };
    el.addEventListener('pointerup', rel); el.addEventListener('pointercancel', rel); el.addEventListener('pointerleave', rel);
  };
  btn('tb-jump', () => { edge.jump = true; touchHeld.jump = true; }, () => { touchHeld.jump = false; });
  btn('tb-fly', () => { edge.fly = true; });
  btn('tb-act', () => { edge.interact = true; });

  return {
    setEnabled(v) { enabled = v; if (ui) ui.classList.toggle('show', v); if (!v) { held.clear(); joy.x = joy.z = joy.mag = 0; } },
    isEnabled: () => enabled,
    poll() {
      let x = 0, z = 0;
      if (held.has('KeyW') || held.has('ArrowUp')) z += 1;
      if (held.has('KeyS') || held.has('ArrowDown')) z -= 1;
      if (held.has('KeyD') || held.has('ArrowRight')) x += 1;
      if (held.has('KeyA') || held.has('ArrowLeft')) x -= 1;
      let mag = Math.min(1, Math.hypot(x, z));
      if (x || z) { const l = Math.hypot(x, z); x /= l; z /= l; } else { x = joy.x; z = joy.z; mag = joy.mag; }
      const out = {
        x, z, mag,
        run: held.has('ShiftLeft') || held.has('ShiftRight') || joy.mag > 0.88,
        up: held.has('Space') || touchHeld.jump,
        down: held.has('ControlLeft') || held.has('KeyC'),
        climb: held.has('KeyR'),
        jump: edge.jump, fly: edge.fly, interact: edge.interact, cam: edge.cam
      };
      edge.jump = edge.fly = edge.interact = edge.cam = false;
      return out;
    }
  };
}
