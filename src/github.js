// GitHub dashboard data. Uses only public, CORS-enabled endpoints. Nothing is faked:
// any request that fails is reported as null so the UI can show a fallback.

const API = 'https://api.github.com';
const CONTRIB_API = 'https://github-contributions-api.jogruber.de/v4';

function cached(key) {
  try { const v = sessionStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; }
}
function store(key, val) {
  try { sessionStorage.setItem(key, JSON.stringify(val)); } catch { /* storage unavailable */ }
}

async function getJSON(url, key, timeout = 9000) {
  const hit = cached(key);
  if (hit) return hit;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(String(res.status));
    const json = await res.json();
    store(key, json);
    return json;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadGithub(user) {
  const [profile, repos, contrib] = await Promise.allSettled([
    getJSON(`${API}/users/${user}`, `gh:profile:${user}`),
    getJSON(`${API}/users/${user}/repos?per_page=100&sort=updated`, `gh:repos:${user}`),
    getJSON(`${CONTRIB_API}/${user}?y=last`, `gh:contrib:${user}`)
  ]);
  const ok = (r) => (r.status === 'fulfilled' ? r.value : null);
  const repoList = Array.isArray(ok(repos)) ? ok(repos).filter((r) => !r.fork) : null;

  let languages = null, stars = null;
  if (repoList) {
    const counts = {};
    repoList.forEach((r) => { if (r.language) counts[r.language] = (counts[r.language] || 0) + 1; });
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    languages = total ? Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, count: n, pct: (n / total) * 100 })) : [];
    stars = repoList.reduce((s, r) => s + (r.stargazers_count || 0), 0);
  }
  return { profile: ok(profile), repos: repoList, languages, stars, contrib: ok(contrib) };
}

const LANG_COLORS = {
  JavaScript: '#f1e05a', Python: '#3572A5', Java: '#b07219', HTML: '#e34c26', CSS: '#7f5af0', TypeScript: '#3178c6',
  Shell: '#89e051', 'C++': '#f34b7d', C: '#9aa0b4', Go: '#00ADD8', PHP: '#8892bf', Jupyter: '#DA5B0B', 'Jupyter Notebook': '#DA5B0B'
};
export const langColor = (n, i) => LANG_COLORS[n] || ['#5b8cff', '#a96bff', '#67e8f9', '#f0abfc', '#7dffb0'][i % 5];

/** Contribution heat-map rendered as inline SVG (no images, no tracking). */
export function contribSVG(contrib) {
  const days = contrib && contrib.contributions;
  if (!days || !days.length) return null;
  const cell = 11, gap = 3, step = cell + gap;
  const first = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const weeks = Math.ceil((days.length + first) / 7);
  const palette = ['rgba(120,130,200,.14)', '#2e4fd6', '#4f7bff', '#8a6bff', '#d08bff'];
  let rects = '';
  days.forEach((d, i) => {
    const idx = i + first;
    const x = Math.floor(idx / 7) * step, y = (idx % 7) * step;
    rects += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2.5" fill="${palette[Math.min(4, d.level || 0)]}"><title>${d.count} contributions on ${d.date}</title></rect>`;
  });
  const w = weeks * step, h = 7 * step;
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="GitHub contribution graph" style="width:100%;height:auto;display:block">${rects}</svg>`;
}
