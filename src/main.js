import * as THREE from 'three';
import { createScene } from './scene.js';
import { createStation } from './station.js';
import { createSpacecraft } from './spacecraft.js';
import { createPlanets } from './planets.js';
import { createControls } from './controls.js';
import { createInterface } from './interface.js';
import { updateAnimations } from './animations.js';
import { loadCharacter, HERO_SCALE } from './character/characterLoader.js';
import { createAnimator } from './character/characterAnimations.js';
import { createCape } from './character/capeAnimation.js';
import { createEffects } from './character/characterEffects.js';
import { createColliders } from './character/colliders.js';
import { createInput } from './character/characterInput.js';
import { createCharacterController } from './character/characterController.js';
import { createInteraction } from './character/characterInteraction.js';
import { createJetSystem } from './jet/jetSystem.js';

const loader = document.getElementById('loader');
const loaderFill = document.getElementById('loader-fill');
const loaderText = document.getElementById('loader-text');
const progress = (p, text) => {
  loaderFill.style.width = `${Math.round(p * 100)}%`;
  if (text) loaderText.textContent = text;
};
const tick = () => new Promise((r) => setTimeout(r, 0));

function showWebGLError() {
  loader.classList.add('done');
  document.getElementById('webgl-error').hidden = false;
}

async function boot() {
  progress(0.05, 'Starting render engine…');
  const canvas = document.getElementById('scene');
  const ctx = createScene(canvas);
  if (ctx.error) { console.error(ctx.error); return showWebGLError(); }
  const { renderer, scene, camera, composer, mobile } = ctx;

  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); showWebGLError(); });

  progress(0.12, 'Assembling station hull…');
  await tick();
  const station = createStation(scene);

  progress(0.2, 'Preparing spacecraft…');
  await tick();
  createSpacecraft(scene, station);

  const planets = await createPlanets(scene, mobile, (p, label) => progress(0.2 + p * 0.7, label));

  progress(0.94, 'Calibrating command center…');
  await tick();
  progress(0.95, 'Summoning Commander…');
  const character = await loadCharacter({ onStatus: (t) => progress(0.95, t) });
  const colliders = createColliders({ scene, station, planets });
  const controls = createControls({ camera, renderer, scene, station, planets, isMobile: mobile, colliders });
  const animator = createAnimator(character.rig);
  const B = character.bones;
  const cape = createCape({ scene, chest: B.chest, hips: B.hips, thighs: [B.shinL, B.shinR], scale: HERO_SCALE });
  cape.mesh.visible = false;
  let fx = null;
  const fxProxy = { update: (...a) => fx && fx.update(...a), shockwave: (...a) => fx && fx.shockwave(...a) };
  let hero = null;
  const input = createInput({ onAnyMoveKey: () => { if (hero && !hero.isBusy() && !hero.isControlling()) hero.setControl(true); } });
  hero = createCharacterController({ scene, camera, cameraApi: controls, station, planets, colliders, character, animator, cape, fx: fxProxy, input });
  fx = createEffects({ scene, hero: hero.hero, mats: character.mats, palms: character.palms, scale: HERO_SCALE, mobile });
  let ui = null;
  // the Commander's jet: hangar, runway, charger, boarding + flight
  const jetSys = createJetSystem({ scene, camera, cameraApi: controls, station, planets, colliders, hero, input, fx: fxProxy, mobile });
  const walkReturn = hero.returnToPad;
  hero.visitPlanet = (entry) => jetSys.visitPlanet(entry);
  hero.returnToPad = () => (jetSys.isActive() ? jetSys.returnAndLand() : walkReturn());
  const interaction = createInteraction({
    scene, station, controller: hero, cameraApi: controls, mobile,
    openPanel: (id) => (id === 'jet' ? jetSys.toggleConsole(true) : ui.go(id)),
    onInteractExtra: () => jetSys.tryInteract()
  });
  ui = createInterface({ controls, station, planets, hero, interaction });
  document.getElementById('hud').hidden = false;

  // Compile shaders once while the loader is still up to avoid a first-frame hitch.
  try { renderer.compileAsync ? await renderer.compileAsync(scene, camera) : renderer.compile(scene, camera); } catch (e) { /* non-fatal */ }
  progress(1, 'Systems online');
  setTimeout(() => loader.classList.add('done'), 350);

  // cinematic introduction: Commander dives in, performs a hero landing and greets visitors
  hero.update(0.016, 0);
  cape.reset();
  cape.mesh.visible = true;
  interaction.runIntro({ onDone: () => { if (window.innerWidth > 860) ui.open('mission'); } }).then(() => jetSys.arrive());

  /* ---------- main loop ---------- */
  const clock = new THREE.Clock();
  let running = true;
  document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) clock.getDelta(); });

  function frame() {
    requestAnimationFrame(frame);
    if (!running) return;
    const raw = clock.getDelta();
    const dt = Math.min(raw, 0.05);
    const t = clock.elapsedTime;
    updateAnimations(dt, t, Math.min(raw, 0.25));
    jetSys.update(dt, t);
    hero.update(dt, t);
    controls.update(dt);
    composer.render();
  }
  frame();

  // Debug / test hook
  window.__station = { scene, camera, controls, planets, station, ui, hero, animator, cape, interaction, jet: jetSys };
}

boot().catch((err) => {
  console.error(err);
  showWebGLError();
});
