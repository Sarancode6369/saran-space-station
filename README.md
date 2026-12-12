# SARAN SPACE STATION

An interactive 3D orbital developer portfolio for **Saran V**, Junior Full Stack Developer, built with **Three.js**, **Vite**, WebGL and vanilla JavaScript ES modules.

Visitors explore a circular orbital station with modular cylinders, solar arrays, docking platform and a parked spacecraft, floating in a blue-and-purple nebula above a cloudy home world. Skill planets and project mission planets orbit around it.

## Features

- Procedural station: command hub with spire, rotating ring deck, eight clickable modules, solar wings and masts, dish antennas, docking ports, docking platform with a parked spacecraft, patrolling ships
- Procedural galaxy: shader nebula, twinkling stars, cosmic dust, asteroid belt, atmospheric planets, bloom, shadows and environment reflections
- Eight clickable **skill planets** (plus the Soft Skills habitat) and three **project mission planets**
- Modules: Education, Internship, Certificates, Interests and Languages, GitHub Data Core, Contact
- Glassmorphism command center HUD, animated info panels, tooltips, loading screen
- Drag to rotate, scroll or pinch to zoom, auto-rotate, smooth camera transitions, Reset Camera, Explore Space, Return to Station, collision-aware camera, touch controls
- Live GitHub dashboard (profile, repositories, statistics, languages, contribution graph) with honest fallbacks if a request fails
- Graceful WebGL error screen

## Project structure

```text
saran-space-station/
├── index.html
├── package.json
├── vite.config.js
├── vercel.json
├── README.md
├── .github/workflows/deploy.yml   # GitHub Pages deployment
├── src/
│   ├── main.js        # boot, loading screen, render loop
│   ├── scene.js       # renderer, nebula, stars, lights, bloom
│   ├── station.js     # space station geometry and modules
│   ├── spacecraft.js  # parked and patrolling ships
│   ├── planets.js     # skill planets, project planets, home world, asteroid belt
│   ├── controls.js    # OrbitControls, picking, camera moves, collision
│   ├── animations.js  # update registry and tweens
│   ├── interface.js   # HUD, panels, navigation
│   ├── github.js      # GitHub data loader
│   ├── data.js        # all portfolio content (single source of truth)
│   └── utils.js       # procedural textures and helpers
├── styles/style.css
└── assets/            # models, textures, planets, station (everything is procedural, so these are empty placeholders for optional custom assets)
```

## Install and run

Requires Node.js 18 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
```

Production build and local preview:

```bash
npm run build
npm run preview    # http://localhost:4173
```

## Editing content

All text, skills, projects, internship, certificates and links live in `src/data.js`. The **Contact Me** button opens `CONTACT_DESTINATION` in that file (currently the LinkedIn profile). Change it to a `mailto:` link or another channel if you prefer.

## Deploy to Vercel

1. Push the project to a GitHub repository.
2. On vercel.com choose **Add New, Project**, and import the repository.
3. Vercel detects Vite automatically (the included `vercel.json` sets `npm run build` and `dist`). Click **Deploy**.

Or from the terminal: `npm i -g vercel && vercel --prod`.

## Deploy to GitHub Pages

1. Push the project to GitHub (default branch `main`).
2. In the repository open **Settings, Pages** and set **Source** to **GitHub Actions**.
3. Push to `main`. The included workflow in `.github/workflows/deploy.yml` builds and publishes the site.

`vite.config.js` uses `base: './'`, so the build works on a project page such as `https://<user>.github.io/<repo>/` without further changes.

## Performance notes

- Pixel ratio is capped (2 on desktop, 1.5 on mobile); mobile also uses fewer stars, smaller shadow maps and smaller textures
- Planet textures are generated procedurally at load, so there are no heavy image downloads
- Deck detail uses instanced meshes; the render loop pauses when the tab is hidden

## Data accuracy

Only information supplied by Saran V is shown. Education shows the college name only. Project links appear only where they exist (CIVICPATH). Certificates show titles only. The GitHub dashboard shows live public data or a fallback message, never placeholder numbers.


## Commander SARAN V (playable character)

A rigged, animated 3D hero lives on the docking platform (`src/character/`).

| File | Role |
|---|---|
| `characterLoader.js` | Builds the procedural hero (bone hierarchy + armored segments, curly hair, mask, cape anchors) or loads `public/models/commander.glb` if present |
| `characterAnimations.js` | `AnimationMixer` clips (idle, walk, run, fly, hover, land, hero landing, jump, greet, point, activate, victory, stance) with weight blending |
| `capeAnimation.js` | Lightweight verlet cloth cape (idle sway, run trail, flight wind, settle after landing) |
| `characterEffects.js` | PBR circuit glow, purple rim light, blue energy particles, flight trail, landing shockwave |
| `characterController.js` | Movement, acceleration, jump, flight, autopilot to planets, landing, third-person follow |
| `characterInput.js` | Keyboard + mobile joystick/buttons |
| `characterInteraction.js` | Holograms (Skills, Projects, About Me, Contact), intro sequence, click-to-About |
| `colliders.js` | Keep-out volumes for planets, hub and modules (camera and hero) |

**Controls** - Desktop: W/A/S/D or arrows move, Shift run, Space jump (double-tap to take off), F fly/land, E interact with the nearest hologram. Mobile: on-screen joystick plus Jump, Fly and Interact buttons.
Click the Commander for About Me. Selecting a skill or project planet sends him flying there; "Return to Station" brings him home.

### Commander's jet (SV-01 "Nightfall") — `src/jet/`

| File | Role |
|---|---|
| `jetModel.js` | Procedural jet: black-blue hull, hinged glass canopy, wings, twin fins, thrusters with flame, landing gear, cockpit with flight stick / throttle / dash, "COMMANDER SARAN V" decals |
| `jetStation.js` | Jet hangar, glowing runway, charging pylon with cable |
| `jetSystem.js` | Boarding sequence, seated pilot, VTOL take-off, manual + autopilot flight, planet visits, landing, exit, camera modes, console UI |

The Commander is always inside the jet while it flies (seated pose with hands on the stick and throttle, full-face mask visible through the glass). Sequence: jet arrives and parks → Commander walks over → cockpit opens → he climbs in → cockpit closes → engines light, jet lifts off → flies / explores → returns, lands → cockpit opens, he steps out and strikes a hero pose.

**Jet console** (`✈ Jet Console` button or the JET NAV hologram): Launch Jet, Enter Cockpit, Take Off, Fly Around, Explore Planets, Return to Station, Land Jet, Exit Cockpit. Buttons are enabled only when valid; Take Off / Fly Around / Explore chain the earlier steps automatically. Selecting a skill or project planet also sends the jet there.

**Flight keys:** W/↑ accelerate · S/↓ slow · A/D (←/→) turn · Space boost · R climb · C dive · V or F cycle camera · E land (or exit when parked) · mouse drag = camera (wheel zooms the chase camera). Touch: joystick + buttons (✈ = cycle camera, ⤒ = boost, ✋ = land/exit).

**Cameras:** Chase (follows the jet), Cockpit (pilot's eyes, drag to look around), Cinematic (orbits the Commander and jet). All transitions are blended.

**Notes / honesty**
- The model is built from rigid articulated armor segments on a bone hierarchy (not a skinned mesh), so it needs no external assets.
- Optional GLB: put `commander.glb` in `public/models/`. It is only used if its bone names match `BONE_NAMES` in `characterLoader.js`; otherwise the procedural hero is used. This path is untested.
- Dev-only debug hook: `window.__station`.
- The jet is procedural geometry (no external model); the cockpit canopy glass is a simple transparent material.
- All testing was done in headless Chrome with software rendering, so frame rates on real GPUs are untested.
