import {
  PROFILE, CONTACT_DESTINATION, EDUCATION, SKILL_PLANETS, SOFT_SKILLS, PROJECT_PLANETS,
  INTERNSHIP, CERTIFICATES, INTERESTS, HOBBIES, LANGUAGES
} from './data.js';
import { loadGithub, contribSVG, langColor } from './github.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chips = (arr) => `<div class="chips">${arr.map((t, i) => `<span class="chip" style="animation-delay:${i * 70}ms">${esc(t)}</span>`).join('')}</div>`;
const delay = (i) => `style="animation-delay:${i * 60}ms"`;

export function createInterface({ controls, station, planets, hero, interaction }) {
  const panel = $('#panel'), body = $('#panel-body'), nav = $('#nav');
  const tooltip = $('#tooltip'), hint = $('#hint');
  const btnExplore = $('#btn-explore'), btnReturn = $('#btn-return'), btnReset = $('#btn-reset'), btnRotate = $('#btn-rotate');

  let current = null;
  let ghLoaded = null;

  /* ---------- navigation helpers ---------- */
  const moduleFor = (panelId, index = 0) => station.interactive.filter((m) => m.userData.panel === panelId)[index];
  const setActive = (id) => nav.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.panel === id));

  function go(id, opts = {}) {
    setActive(id);
    switch (id) {
      case 'skills': case 'projects':
        if (controls.mode() !== 'explore') controls.explore();
        break;
      case 'mission': controls.focusModule(moduleFor('mission')); break;
      case 'education': controls.focusModule(moduleFor('education')); break;
      case 'internship': controls.focusModule(moduleFor('internship')); break;
      case 'certificates': controls.focusModule(moduleFor('certificates')); break;
      case 'github': controls.focusModule(moduleFor('github')); break;
      case 'contact': controls.focusModule(moduleFor('contact')); break;
      case 'personal': controls.focusModule(moduleFor('personal', opts.alt ? 1 : 0)); break;
      case 'softskills': controls.focusModule(moduleFor('softskills')); break;
      default: break;
    }
    open(id, opts);
    if (window.innerWidth <= 860) nav.classList.add('collapsed');
  }

  /* ---------- panel renderers ---------- */
  const R = {};

  R.mission = () => `
    <div class="eyebrow">Mission Control</div>
    <h3>Commander ${esc(PROFILE.name)}</h3>
    <p class="sub">${esc(PROFILE.title)} · ${esc(PROFILE.role)}</p>
    <p class="body">Welcome aboard the personal developer space station of ${esc(PROFILE.name)}. Fly around the station to visit each module, or explore space to discover the skill planets and project missions.</p>
    <h4>Station Directory</h4>
    <div class="card-list">
      ${[
        ['skills', 'Skill Exploration', `${SKILL_PLANETS.length} skill planets + soft skills habitat`],
        ['projects', 'Project Missions', `${PROJECT_PLANETS.length} mission planets`],
        ['education', 'Education Module', 'Where I studied'],
        ['internship', 'Internship Bay', `${INTERNSHIP.company}`],
        ['certificates', 'Certificates Vault', `${CERTIFICATES.length} certificates`],
        ['github', 'GitHub Data Core', 'Live public activity'],
        ['contact', 'Contact Array', 'Get in touch']
      ].map(([id, t, s], i) => `<button class="card" data-go="${id}" ${delay(i)}><b>${t}</b><span>${esc(s)}</span></button>`).join('')}
    </div>`;

  R.skills = () => `
    <div class="eyebrow">Skill Exploration</div>
    <h3>Skill Planets</h3>
    <p class="sub">Each planet is a technology domain. Click a planet in space, or choose one below.</p>
    <div class="card-list" style="margin-top:16px">
      ${SKILL_PLANETS.map((p, i) => `<button class="card" data-skill="${p.id}" ${delay(i)}><b>${esc(p.name)}</b><span>${esc(p.items.join(' · '))}</span></button>`).join('')}
      <button class="card" data-go="softskills" ${delay(SKILL_PLANETS.length)}><b>Soft Skills Module</b><span>${esc(SOFT_SKILLS.join(' · '))}</span></button>
    </div>`;

  R.skill = (id) => {
    const p = SKILL_PLANETS.find((x) => x.id === id);
    return `
      <div class="eyebrow">Skill Planet</div>
      <h3>${esc(p.name)}</h3>
      <p class="sub">${p.items.length} ${p.items.length === 1 ? 'technology' : 'technologies'} orbit this world.</p>
      <h4>Technologies</h4>
      ${chips(p.items)}
      <div class="btn-row"><button class="btn" data-go="skills">← All Skills</button></div>`;
  };

  R.about = () => `
    <div class="eyebrow">About Me</div>
    <h3>Commander ${esc(PROFILE.name)}</h3>
    <p class="sub">${esc(PROFILE.title)} · ${esc(PROFILE.role)}</p>
    <h4>Interests</h4>${chips(INTERESTS)}
    <h4>Hobbies</h4>${chips(HOBBIES)}
    <h4>Soft Skills</h4>${chips(SOFT_SKILLS)}
    <h4>Languages</h4>${chips(LANGUAGES)}
    <div class="btn-row"><button class="btn" data-go="skills">Skill Planets</button><button class="btn" data-go="projects">Project Missions</button></div>`;

  R.softskills = () => `
    <div class="eyebrow">Soft Skills Module</div>
    <h3>Soft Skills Habitat</h3>
    <h4>Skills</h4>
    ${chips(SOFT_SKILLS)}
    <div class="btn-row"><button class="btn" data-go="skills">← Skill Planets</button></div>`;

  R.projects = () => `
    <div class="eyebrow">Project Missions</div>
    <h3>Mission Planets</h3>
    <p class="sub">Three projects, each on its own planet. Click a planet or choose a mission.</p>
    <div class="card-list" style="margin-top:16px">
      ${PROJECT_PLANETS.map((p, i) => `<button class="card" data-project="${p.id}" ${delay(i)}><b>${esc(p.mission)} — ${esc(p.name)}</b><span>${esc(p.subtitle)}</span></button>`).join('')}
    </div>`;

  R.project = (id) => {
    const p = PROJECT_PLANETS.find((x) => x.id === id);
    const links = [
      p.github ? `<a class="btn primary" href="${esc(p.github)}" target="_blank" rel="noopener">GitHub ↗</a>` : '',
      p.demo ? `<a class="btn primary" href="${esc(p.demo)}" target="_blank" rel="noopener">Live Demo ↗</a>` : ''
    ].join('');
    return `
      <div class="eyebrow">${esc(p.mission)}</div>
      <h3>${esc(p.name)}</h3>
      <p class="sub">${esc(p.subtitle)}</p>
      <p class="body">${esc(p.description)}</p>
      <h4>Technologies Used</h4>
      ${chips(p.tech)}
      <div class="btn-row">${links}<button class="btn" data-go="projects">← All Missions</button></div>`;
  };

  R.education = () => `
    <div class="eyebrow">Education Module</div>
    <h3>${esc(EDUCATION.college)}</h3>`;

  R.internship = () => `
    <div class="eyebrow">Internship Bay</div>
    <h3>${esc(INTERNSHIP.role)}</h3>
    <p class="sub">${esc(INTERNSHIP.company)}</p>
    <p style="margin-top:12px"><span class="badge">${esc(INTERNSHIP.status)}</span></p>
    <p class="sub" style="margin-top:10px">Duration: ${esc(INTERNSHIP.duration)}</p>
    <h4>Mission Timeline</h4>
    <div class="timeline">
      ${INTERNSHIP.timeline.map((t, i) => `<div class="tl-item" ${delay(i)}><small>${esc(t.label)}</small><p>${esc(t.text)}</p></div>`).join('')}
    </div>`;

  R.certificates = () => `
    <div class="eyebrow">Certificates Vault</div>
    <h3>Certificate Gallery</h3>
    <p class="sub">Select a certificate to view its details.</p>
    <div class="card-list" style="margin-top:16px">
      ${CERTIFICATES.map((c, i) => `<button class="card" data-cert="${c.id}" ${delay(i)}><b>❖ ${esc(c.title)}</b><span>Tap to open</span></button>`).join('')}
    </div>`;

  R.cert = (id) => {
    const c = CERTIFICATES.find((x) => x.id === id);
    return `
      <div class="eyebrow">Certificate</div>
      <h3>${esc(c.title)}</h3>
      <p class="sub">Awarded to ${esc(PROFILE.name)}</p>
      <div class="btn-row"><button class="btn" data-go="certificates">← All Certificates</button></div>`;
  };

  R.personal = () => `
    <div class="eyebrow">Personal Exploration</div>
    <h3>Interests, Hobbies &amp; Languages</h3>
    <h4>Interests</h4>${chips(INTERESTS)}
    <h4>Hobbies</h4>${chips(HOBBIES)}
    <h4>Languages</h4>${chips(LANGUAGES)}`;

  R.contact = () => `
    <div class="eyebrow">Contact Array</div>
    <h3>Open a Channel</h3>
    <p class="sub">Reach ${esc(PROFILE.name)} through any of these links.</p>
    <div class="card-list" style="margin-top:16px">
      <a class="card clickable" href="${esc(PROFILE.github)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><b>GitHub</b><span>${esc(PROFILE.github)}</span></a>
      <a class="card clickable" href="${esc(PROFILE.linkedin)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><b>LinkedIn</b><span>${esc(PROFILE.linkedin)}</span></a>
      <a class="card clickable" href="${esc(PROFILE.portfolio)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><b>Portfolio</b><span>${esc(PROFILE.portfolio)}</span></a>
    </div>
    <div class="btn-row"><a class="btn primary" href="${esc(CONTACT_DESTINATION)}" target="_blank" rel="noopener">✉ Contact Me</a></div>`;

  R.github = () => `
    <div class="eyebrow">GitHub Data Core</div>
    <h3>GitHub Dashboard</h3>
    <div class="btn-row" style="margin-top:10px"><a class="btn primary" href="${esc(PROFILE.github)}" target="_blank" rel="noopener">View Profile ↗</a></div>
    <div id="gh-content"><p class="loading-line" style="margin-top:18px">Establishing uplink to GitHub…</p></div>`;

  async function fillGithub() {
    const el = $('#gh-content');
    if (!el) return;
    if (!ghLoaded) ghLoaded = loadGithub(PROFILE.githubUser);
    const d = await ghLoaded;
    const still = $('#gh-content');
    if (!still) return; // panel changed while loading
    const fallback = (what) => `<div class="fallback">${what} could not be loaded right now. Open the <a href="${esc(PROFILE.github)}" target="_blank" rel="noopener">GitHub profile</a> for live data.</div>`;
    let html = '';

    html += '<h4>Statistics</h4>';
    if (d.profile || d.repos) {
      const stat = (v, l) => `<div class="stat"><b>${v ?? '—'}</b><span>${l}</span></div>`;
      html += `<div class="stats">${stat(d.profile ? d.profile.public_repos : (d.repos ? d.repos.length : null), 'Repos')}${stat(d.stars, 'Stars')}${stat(d.profile ? d.profile.followers : null, 'Followers')}</div>`;
    } else html += fallback('Statistics');

    html += '<h4>Contribution Graph</h4>';
    const svg = contribSVG(d.contrib);
    if (svg) {
      const total = d.contrib.total && (d.contrib.total.lastYear ?? Object.values(d.contrib.total)[0]);
      html += `<div style="padding:8px;border:1px solid var(--border);border-radius:10px;background:rgba(10,12,40,.5)">${svg}</div>${total != null ? `<p class="sub" style="margin-top:6px">${total} contributions in the last year</p>` : ''}`;
    } else html += fallback('The contribution graph');

    html += '<h4>Most-Used Languages</h4>';
    if (d.languages && d.languages.length) {
      html += `<div class="langbar">${d.languages.map((l, i) => `<i style="width:${l.pct}%;background:${langColor(l.name, i)}" title="${esc(l.name)}"></i>`).join('')}</div>
      <div class="lang-legend">${d.languages.map((l, i) => `<span><em style="background:${langColor(l.name, i)}"></em>${esc(l.name)} ${l.pct.toFixed(0)}%</span>`).join('')}</div>
      <p class="note">Based on the primary language of each public repository.</p>`;
    } else if (d.languages) html += '<p class="sub">No language data available yet.</p>';
    else html += fallback('Language data');

    html += '<h4>Public Repositories</h4>';
    if (d.repos && d.repos.length) {
      html += `<div class="card-list">${d.repos.slice(0, 8).map((r) => `<a class="repo" href="${esc(r.html_url)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b>${r.description ? `<p>${esc(r.description)}</p>` : ''}<small>${r.language ? esc(r.language) : ''}${r.stargazers_count ? ` · ★ ${r.stargazers_count}` : ''}</small></a>`).join('')}</div>`;
    } else if (d.repos) html += '<p class="sub">No public repositories found.</p>';
    else html += fallback('Repositories');

    still.innerHTML = html;
  }

  /* ---------- panel open/close ---------- */
  function open(id, opts = {}) {
    current = id;
    const fn = R[id];
    if (!fn) return;
    body.innerHTML = fn(opts.arg);
    panel.hidden = false;
    panel.scrollTop = 0;
    // restart the entrance animation
    panel.style.animation = 'none'; void panel.offsetWidth; panel.style.animation = '';
    if (id === 'github') fillGithub();
  }

  function close() {
    panel.hidden = true;
    current = null;
    controls.release();
  }
  $('#panel-close').addEventListener('click', close);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  /* ---------- in-panel clicks (event delegation) ---------- */
  body.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-skill],[data-project],[data-cert]');
    if (!t) return;
    if (t.dataset.go) go(t.dataset.go);
    else if (t.dataset.skill) selectSkill(t.dataset.skill);
    else if (t.dataset.project) selectProject(t.dataset.project);
    else if (t.dataset.cert) open('cert', { arg: t.dataset.cert });
  });

  function selectSkill(id) {
    const entry = planets.skillPlanets.find((p) => p.data.id === id);
    if (!entry) return;
    setActive('skills');
    controls.focusPlanet(entry);
    hero.visitPlanet(entry);
    open('skill', { arg: id });
  }
  function selectProject(id) {
    const entry = planets.projectPlanets.find((p) => p.data.id === id);
    if (!entry) return;
    setActive('projects');
    controls.focusPlanet(entry);
    hero.visitPlanet(entry);
    open('project', { arg: id });
  }

  nav.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-panel]');
    if (b) go(b.dataset.panel);
  });
  $('#menu-toggle').addEventListener('click', () => nav.classList.toggle('collapsed'));
  if (window.innerWidth <= 860) nav.classList.add('collapsed');

  /* ---------- 3D selection + hover ---------- */
  controls.on('select', (root) => {
    if (interaction.onSelect(root)) { hint.classList.add('hide'); return; }
    const u = root.userData;
    if (u.type === 'skill') selectSkill(u.id);
    else if (u.type === 'project') selectProject(u.id);
    else if (u.type === 'module') {
      const alt = u.panel === 'personal' && u.label === 'Recreation Deck';
      go(u.panel, { alt });
    }
    hint.classList.add('hide');
  });

  controls.on('hover', (root, ev) => {
    if (!root || !ev) { tooltip.hidden = true; return; }
    const u = root.userData;
    const text = (u.type === 'hero' || u.type === 'hologram') ? u.label : u.type === 'skill' ? u.entry.data.name : u.type === 'project' ? `${u.entry.data.mission} · ${u.entry.data.name}` : u.label;
    tooltip.textContent = text;
    tooltip.style.left = ev.clientX + 'px';
    tooltip.style.top = ev.clientY + 'px';
    tooltip.hidden = false;
  });

  /* ---------- bottom buttons ---------- */
  btnExplore.addEventListener('click', () => { setActive('skills'); controls.explore(); open('skills'); });
  btnReturn.addEventListener('click', () => { hero.setControl(false, { keepCamera: true }); hero.returnToPad(); controls.returnToStation(); close(); setActive('mission'); });
  btnReset.addEventListener('click', () => { hero.setControl(false, { keepCamera: true }); hero.returnToPad(); controls.reset(); close(); setActive('mission'); });
  $('#btn-control').addEventListener('click', () => hero.setControl(!hero.isControlling()));
  btnRotate.addEventListener('click', () => {
    const on = !controls.isAutoRotate();
    controls.setAutoRotate(on);
    btnRotate.textContent = `⟳ Auto-Rotate: ${on ? 'On' : 'Off'}`;
    btnRotate.setAttribute('aria-pressed', String(on));
  });
  controls.on('mode', (m) => {
    if (m !== 'control' && hero.isControlling()) hero.setControl(false, { keepCamera: true });
    btnExplore.hidden = m !== 'station';
    btnReturn.hidden = m === 'station';
  });
  window.addEventListener('pointerdown', () => hint.classList.add('hide'), { once: true });
  setTimeout(() => hint.classList.add('hide'), 12000);

  return { open, close, go };
}
