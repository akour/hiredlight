// Role pages (web/jobs/*.html): one public page per job type, listing the open jobs Sorted found for it.
// Built as plain HTML by engine/roles.run.mjs each morning, so search engines and AI tools can read the
// listings without running scripts. Pure functions here so they can be tested; nothing is invented:
// every listing, count and date comes from the jobs table.
import { dedupeKey } from "./matching.mjs";

export const SITE = "https://sort3d.space";
export const MAX_LISTED = 60;

// Title rules. Case-sensitive patterns are for acronyms ("ASO", "UA", "AI") so ordinary words don't match.
const AI_ACRONYMS = /\b(AI|ML|LLMs?|GenAI)\b/;
const AI_PHRASES = /\b(machine learning|artificial intelligence|generative ai|gen ai|deep learning|agentic|ai agents?)\b/i;
const hasAI = t => AI_ACRONYMS.test(t) || AI_PHRASES.test(t);
const BUILDER = /\b(engineer|engineering|developer|scientist|architect|programmer|designer)\b/i;
const MARKETING = /\b(marketing|marketer|growth|user acquisition|demand gen(eration)?|brand manager|brand marketing|lifecycle|crm|seo|sem|ppc|aso|app store optimi[sz]ation|content marketing|content strategist|performance marketing|paid (social|media|search)|go[- ]to[- ]market|gtm|product marketing)\b|\bUA\b/i;
const NOT_MARKETING = /\btalent acquisition\b|\bgrowth (engineer|engineering)\b/i;
const isMarketing = t => MARKETING.test(t) && !NOT_MARKETING.test(t) && (!BUILDER.test(t) || /\bmarketing\b/i.test(t));
const PRODUCT_MANAGER = /\b(product manager|product management|product lead|head of product|director of product|vp,? product|product owner|group product|principal product|senior product manager)\b|\bPM\b/i;
const NOT_PRODUCT_MANAGER = /\b(product marketing|product designer|product design|product engineer|product analyst|product operations|product support)\b/i;
const MOBILE = /\b(mobile|app|apps|in[- ]app|game|games|gaming)\b/i;

// The launch roles (Sorted product plan, Dec 11). slug -> page at /jobs/<slug>.
// `startTitle` prefills the first step of Get started. `about` says exactly which jobs the page lists.
export const ROLES = [
  {
    slug: "aso", name: "ASO", h1: "ASO jobs",
    title: "ASO jobs (App Store Optimization) · Sorted job alerts",
    description: "Open App Store Optimization (ASO) jobs from employers' own career sites, checked every morning by Sorted job alerts.",
    startTitle: "ASO manager",
    about: "jobs with ASO or App Store Optimization in the title",
    match: (j) => /\bASO\b/.test(j.title) || /\bapp store optimi[sz]ation\b/i.test(j.title)
  },
  {
    slug: "mobile-marketing", name: "Mobile marketing", h1: "Mobile marketing jobs",
    title: "Mobile marketing and user acquisition jobs · Sorted job alerts",
    description: "Open mobile marketing, user acquisition and app growth jobs at app companies and mobile game studios, checked every morning by Sorted job alerts.",
    startTitle: "Mobile marketing manager",
    about: "marketing, growth and user acquisition jobs at mobile game studios and app growth companies, plus any job with mobile or app marketing in the title",
    match: (j, niche) => isMarketing(j.title) && (MOBILE.test(j.title) || /\b(user acquisition|UA)\b/.test(j.title) || ["Mobile games", "App growth & marketing"].includes(niche))
  },
  {
    slug: "ai-product-manager", name: "AI product manager", h1: "AI product manager jobs",
    title: "AI product manager jobs · Sorted job alerts",
    description: "Open AI product manager jobs from AI companies' and tech employers' own career sites, checked every morning by Sorted job alerts.",
    startTitle: "AI product manager",
    about: "product manager jobs at AI companies, plus product manager jobs with AI, ML or LLM in the title",
    match: (j, niche) => PRODUCT_MANAGER.test(j.title) && !NOT_PRODUCT_MANAGER.test(j.title) && (hasAI(j.title) || niche === "AI")
  },
  {
    slug: "machine-learning-engineer", name: "Machine learning engineer", h1: "Machine learning engineer jobs",
    title: "Machine learning engineer jobs · Sorted job alerts",
    description: "Open machine learning and AI engineer jobs from employers' own career sites, checked every morning by Sorted job alerts.",
    startTitle: "Machine learning engineer",
    about: "engineer jobs with machine learning, ML, AI, LLM or deep learning in the title",
    match: (j) => /\b(engineer|engineering)\b/i.test(j.title) && (hasAI(j.title) || /\b(MLE|MLOps|LLMOps)\b/.test(j.title))
      && !/\b(sales|solutions|support|recruit(er|ing)?|account|customer)\b/i.test(j.title) && !/\bmanager\b/i.test(j.title)
  },
  {
    slug: "ai-marketing-growth", name: "AI marketing and growth", h1: "AI marketing and growth jobs",
    title: "AI marketing and growth jobs · Sorted job alerts",
    description: "Open marketing and growth jobs at AI companies, and AI marketing roles elsewhere, checked every morning by Sorted job alerts.",
    startTitle: "Growth marketing manager",
    about: "marketing and growth jobs at AI companies, plus marketing jobs with AI in the title",
    match: (j, niche) => isMarketing(j.title) && (hasAI(j.title) || niche === "AI")
  }
];

const MODE = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Inside <script type="application/ld+json">: keep "</script>" and friends from closing the tag.
const ldJson = obj => JSON.stringify(obj, null, 1).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
const pageUrl = slug => `${SITE}/jobs/${slug}`;
const safeUrl = u => /^https?:\/\//i.test(String(u || "")) ? String(u) : null;
export const niceDate = (d, opts = { day: "numeric", month: "long", year: "numeric" }) =>
  new Date(d).toLocaleDateString("en-GB", { ...opts, timeZone: "Asia/Amman" });

// Open jobs for one role, one per title+company+place, newest first.
export function roleJobs(jobs, role, industryOf = {}) {
  const seen = new Set();
  return jobs
    .filter(j => j.open !== false && j.title && j.company && safeUrl(j.url) && String(j.title).length <= 160 && role.match(j, industryOf[j.company] || ""))
    .sort((a, b) => new Date(b.first_seen) - new Date(a.first_seen) || String(a.title).localeCompare(String(b.title)))
    .filter(j => { const k = dedupeKey(j); if (seen.has(k)) return false; seen.add(k); return true; });
}

const where = j => {
  const mode = MODE[j.mode];
  const loc = String(j.location || "").trim();
  if (mode && loc && !new RegExp(`\\b${mode}\\b`, "i").test(loc)) return `${mode} · ${loc}`;
  return loc || mode || "";
};

function head({ title, description, url, ld }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Sorted job alerts">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${esc(url)}">
<link rel="stylesheet" href="/style.css?v=22"><script src="/theme.js?v=1"></script>
<script type="application/ld+json" id="ld">
${ldJson(ld)}
</script>
</head>
<body>
<div class="topbar"><header>
  <a class="logo" href="/"><i></i>Sorted</a>
  <nav class="toplinks" aria-label="Sections"><a href="/jobs/">Jobs by role</a><a href="/today.html">Picks of the day</a></nav>
  <nav aria-label="Account"><a class="navlink" href="/app.html">Sign in</a><a class="btn primary" href="/start.html">Get started</a></nav>
</header></div>
`;
}

function foot() {
  return `<footer><div class="fin" style="grid-template-columns:1fr auto">
  <div><a class="logo" href="/"><i></i>Sorted</a><p>Sorted job alerts: new jobs you picked, straight from employers' career sites, every morning.</p></div>
  <div><ul style="display:flex;gap:18px;list-style:none;padding:0;margin:0;flex-wrap:wrap"><li><a href="/">Home</a></li><li><a href="/jobs/">Jobs by role</a></li><li><a href="/today.html">Picks of the day</a></li><li><a href="/terms.html">Terms</a></li><li><a href="/privacy.html">Privacy</a></li></ul></div>
</div></footer>
</body>
</html>
`;
}

const otherRoles = (current) => `<nav class="troles" aria-label="Other roles"><h2>Other roles</h2><ul>${ROLES.filter(r => r.slug !== current)
  .map(r => `<li><a href="/jobs/${r.slug}">${esc(r.h1)}</a></li>`).join("")}</ul></nav>`;

/** One role page. jobs = roleJobs() output. now = when the page was built. stats = { companies } checked overall. */
export function buildRolePage(role, jobs, { now = new Date(), stats = {} } = {}) {
  const url = pageUrl(role.slug);
  const shown = jobs.slice(0, MAX_LISTED);
  const companies = new Set(jobs.map(j => j.company)).size;
  const fresh = jobs.filter(j => (now - new Date(j.first_seen)) / 864e5 <= 1).length;
  const updated = niceDate(now);
  const startHref = `/start.html?title=${encodeURIComponent(role.startTitle)}`;
  const checked = stats.companies ? ` at the ${Number(stats.companies).toLocaleString("en-US")} companies Sorted checks` : " at the companies Sorted checks";

  const summary = jobs.length
    ? `${jobs.length.toLocaleString("en-US")} open ${jobs.length === 1 ? "job" : "jobs"} at ${companies.toLocaleString("en-US")} ${companies === 1 ? "company" : "companies"}${fresh ? `, ${fresh.toLocaleString("en-US")} of them new in the last day` : ""}. Updated ${updated}.`
    : `Updated ${updated}.`;
  const item = j => {
    const isNew = (now - new Date(j.first_seen)) / 864e5 <= 1;
    const place = where(j);
    return `<li class="tpick">
    <div class="tbody">
      <h3><a href="${esc(j.url)}" rel="noopener nofollow" target="_blank">${esc(j.title)}</a></h3>
      <p class="twhere"><strong>${esc(j.company)}</strong>${place ? `<span>${esc(place)}</span>` : ""}</p>
      <p class="twhy">${isNew ? `<span class="tag">New</span> ` : ""}First seen by Sorted on ${esc(niceDate(j.first_seen, { day: "numeric", month: "long" }))}</p>
    </div>
    <a class="btn" href="${esc(j.url)}" rel="noopener nofollow" target="_blank" aria-label="View ${esc(j.title)} at ${esc(j.company)} on the employer's site">View job</a>
  </li>`;
  };
  const list = shown.length
    ? `<ol class="tpicks">${shown.map(item).join("\n")}</ol>${jobs.length > shown.length ? `\n  <p class="tsub">Showing the ${shown.length} newest of ${jobs.length.toLocaleString("en-US")}. Sorted can send you every one that fits your picks.</p>` : ""}`
    : `<p class="tnote" id="tEmpty">There are no open ${esc(role.name)} jobs${checked} right now. New ones are listed here the morning they're posted, and Sorted can email them to you.</p>`;

  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${url}#page`, url, name: role.h1, description: role.description, dateModified: now.toISOString(),
        isPartOf: { "@id": `${SITE}/#website` }, breadcrumb: { "@id": `${url}#breadcrumb` }, mainEntity: { "@id": `${url}#jobs` } },
      { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: [
        { "@type": "ListItem", position: 1, name: "Sorted job alerts", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Jobs by role", item: `${SITE}/jobs/` },
        { "@type": "ListItem", position: 3, name: role.h1, item: url }] },
      { "@type": "ItemList", "@id": `${url}#jobs`, name: `Open ${role.name} jobs`, numberOfItems: shown.length,
        itemListElement: shown.map((j, i) => ({ "@type": "ListItem", position: i + 1, name: `${j.title} at ${j.company}`, url: j.url })) }
    ]
  };

  return head({ title: role.title, description: role.description, url, ld }) + `
<div class="wrap">
<main class="today role" id="main">
  <nav class="tcrumbs" aria-label="Breadcrumb"><a href="/">Sorted</a> <span aria-hidden="true">/</span> <a href="/jobs/">Jobs by role</a> <span aria-hidden="true">/</span> <span aria-current="page">${esc(role.h1)}</span></nav>
  <section class="thead">
    <div>
      <p class="tkicker">Sorted job alerts</p>
      <h1>${esc(role.h1)}</h1>
      <p class="tsub" id="tSub">${esc(summary)}</p>
    </div>
  </section>
  <p class="tintro">This page lists ${esc(role.about)}, from employers' own career sites and the hiring systems they use. Sorted checks them every morning and updates this list. Each job links to the posting on the employer's site, where you apply.</p>

  ${list}

  <section class="tcta">
    <div>
      <h2>Get new ${esc(role.name)} jobs by email</h2>
      <p>Tell Sorted the job titles, places and level you're after. Every morning it sends you only the new openings that match, each with the reason it fits.</p>
    </div>
    <a class="btn primary" id="tStart" href="${esc(startHref)}">Get ${esc(role.name)} job alerts</a>
  </section>

  ${otherRoles(role.slug)}
</main>
</div>

` + foot();
}

/** /jobs/ hub: links to every role page with its count. counts = { slug: number }. */
export function buildHubPage(counts, { now = new Date() } = {}) {
  const url = `${SITE}/jobs/`;
  const title = "Jobs by role · Sorted job alerts";
  const description = "Open jobs by role, from employers' own career sites, checked every morning by Sorted job alerts: ASO, mobile marketing, AI product manager, machine learning engineer and AI marketing.";
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${url}#page`, url, name: "Jobs by role", description, dateModified: now.toISOString(), isPartOf: { "@id": `${SITE}/#website` } },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Sorted job alerts", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Jobs by role", item: url }] },
      { "@type": "ItemList", name: "Role pages", numberOfItems: ROLES.length,
        itemListElement: ROLES.map((r, i) => ({ "@type": "ListItem", position: i + 1, name: r.h1, url: pageUrl(r.slug) })) }
    ]
  };
  const n = s => Number(counts[s] || 0);
  return head({ title, description, url, ld }) + `
<div class="wrap">
<main class="today role" id="main">
  <section class="thead">
    <div>
      <p class="tkicker">Sorted job alerts</p>
      <h1>Jobs by role</h1>
      <p class="tsub">Open jobs from employers' own career sites, checked every morning. Updated ${esc(niceDate(now))}.</p>
    </div>
  </section>
  <ol class="tpicks">
${ROLES.map(r => `  <li class="tpick"><div class="tbody"><h3><a href="/jobs/${r.slug}">${esc(r.h1)}</a></h3><p class="twhere"><span>${n(r.slug) ? `${n(r.slug).toLocaleString("en-US")} open ${n(r.slug) === 1 ? "job" : "jobs"}` : "No open jobs right now"}</span></p></div><a class="btn" href="/jobs/${r.slug}" aria-label="See ${esc(r.h1)}">See jobs</a></li>`).join("\n")}
  </ol>

  <section class="tcta">
    <div>
      <h2>Looking for a different job?</h2>
      <p>Sorted works for any job title. Tell it what you're after and it emails you the new openings that match, every morning.</p>
    </div>
    <a class="btn primary" href="/start.html">Get started</a>
  </section>
</main>
</div>

` + foot();
}
