// Role pages (web/jobs/*.html): one public page per job type, listing the open jobs Sorted found for it.
// Built as plain HTML by engine/roles.run.mjs each morning, so search engines and AI tools can read the
// listings without running scripts. Pure functions here so they can be tested; nothing is invented:
// every listing, count and date comes from the jobs table.
import { normalize } from "./matching.mjs";

export const SITE = "https://sort3d.space";
export const MAX_LISTED = 60;

// Title rules. Case-sensitive patterns are for acronyms ("ASO", "UA", "AI") so ordinary words don't match.
const AI_ACRONYMS = /\b(AI|ML|LLMs?|GenAI)\b/;
const AI_PHRASES = /\b(machine learning|artificial intelligence|generative ai|gen ai|deep learning|agentic|ai agents?)\b/i;
const hasAI = t => AI_ACRONYMS.test(t) || AI_PHRASES.test(t);
const BUILDER = /\b(engineer|engineering|developer|scientist|architect|programmer|designer)\b/i;
const MARKETING = /\b(marketing|marketer|growth|user acquisition|demand gen(eration)?|brand manager|brand marketing|lifecycle|crm|seo|sem|ppc|aso|app store optimi[sz]ation|content marketing|content strategist|performance marketing|paid (social|media|search)|product marketing)\b|\bUA\b/i;
// Jobs that mention growth or marketing but are another kind of work: hiring, finance, sales, product management, building.
const NOT_MARKETING = /\b(talent acquisition|recruit(er|ing)?|sourcer|compensation|finance|legal|counsel|account (manager|executive)|sales|product manag(er|ement))\b/i;
// Art, animation and video makers who work for a marketing team ("2D Marketing Artist", "Animator (Marketing)"):
// creative production, not marketing. Left off every marketing page (Product Lead review, Dec 12).
const MAKER = /\b(artist|animator|animation|illustrator|video editor|videographer|motion graphics)\b/i;
const isMarketing = t => MARKETING.test(t) && !NOT_MARKETING.test(t) && !BUILDER.test(t) && !MAKER.test(t);
const PRODUCT_MANAGER = /\b(product manager|product management|product lead|head of product|director of product|vp,? product|product owner|group product|principal product|senior product manager)\b|\bPM\b/i;
const NOT_PRODUCT_MANAGER = /\b(product marketing|product designer|product design|product engineer|product analyst|product operations|product support)\b/i;
// Mobile in the title: mobile, app, user acquisition, ASO. Not "apps", which also names web and business software ("Agentic Apps").
const MOBILE = /\b(mobile|in[- ]app|app|user acquisition|app store optimi[sz]ation)\b/i;
const MOBILE_ACRONYMS = /\b(UA|ASO)\b/;
// Studios in the "Mobile games" niche whose main games are on PC and console, so their marketing jobs
// (VALORANT brand, NBA 2K, Fortnite influencers) aren't mobile marketing unless the title says mobile.
const NOT_MOBILE_FIRST = new Set(["Riot Games", "Epic Games", "2K", "Take-Two Interactive", "Nexon", "NetEase Games", "Unity"]);
const ANALYST = /\b(analyst|analytics)\b/i;

// The launch roles (Sorted product plan, Dec 11). slug -> page at /jobs/<slug>.
// `startTitle` prefills the first step of Get started. `about` says exactly which jobs the page lists.
export const ROLES = [
  {
    slug: "aso", name: "ASO", h1: "ASO jobs",
    title: "ASO jobs (App Store Optimization) · Sorted job alerts",
    description: "Open App Store Optimization (ASO) jobs from employers' own career sites, checked every morning by Sorted job alerts.",
    startTitle: "ASO manager",
    about: "jobs with ASO or App Store Optimization in the title",
    related: "mobile-marketing",
    match: (j) => (/\bASO\b/.test(j.title) || /\bapp store optimi[sz]ation\b/i.test(j.title)) ? 0 : false
  },
  {
    slug: "mobile-marketing", name: "Mobile marketing", h1: "Mobile marketing jobs",
    title: "Mobile marketing and user acquisition jobs · Sorted job alerts",
    description: "Open mobile marketing, user acquisition and app growth jobs at app companies and mobile game studios, checked every morning by Sorted job alerts.",
    startTitle: "Mobile marketing manager",
    about: "marketing jobs with mobile, app, user acquisition or ASO in the title, growth jobs at mobile game and app growth companies, and marketing jobs at mobile-first game studios",
    // Product Lead rule (Dec 12): mobile, app, UA, user acquisition or ASO in the title; or growth in the title at a
    // mobile game or app growth company; or a marketing job at a mobile-first studio (not an analyst job, unless the title says UA or mobile).
    match: (j, niche) => {
      if (!isMarketing(j.title)) return false;
      if (MOBILE.test(j.title) || MOBILE_ACRONYMS.test(j.title)) return 0;
      const mobileFirst = niche === "Mobile games" && !NOT_MOBILE_FIRST.has(j.company);
      if (/\bgrowth\b/i.test(j.title) && (mobileFirst || niche === "App growth & marketing")) return 1;
      if (mobileFirst && !ANALYST.test(j.title)) return 1;
      return false;
    }
  },
  {
    slug: "ai-product-manager", name: "AI product manager", h1: "AI product manager jobs",
    title: "AI product manager jobs · Sorted job alerts",
    description: "Open AI product manager jobs from AI companies' and tech employers' own career sites, checked every morning by Sorted job alerts.",
    startTitle: "AI product manager",
    about: "product manager jobs at AI companies, plus product manager jobs with AI, ML or LLM in the title",
    match: (j, niche) => !PRODUCT_MANAGER.test(j.title) || NOT_PRODUCT_MANAGER.test(j.title) ? false : hasAI(j.title) ? 0 : niche === "AI" ? 1 : false
  },
  {
    slug: "machine-learning-engineer", name: "Machine learning engineer", h1: "Machine learning engineer jobs",
    title: "Machine learning engineer jobs · Sorted job alerts",
    description: "Open machine learning and AI engineer jobs from employers' own career sites, checked every morning by Sorted job alerts.",
    startTitle: "Machine learning engineer",
    about: "engineer jobs with machine learning, ML, AI, LLM or deep learning in the title",
    match: (j) => !/\b(engineer|engineering)\b/i.test(j.title) || /\b(sales|solutions|support|recruit(er|ing)?|account|customer|manager)\b/i.test(j.title) ? false
      : /\b(machine learning|deep learning|applied ai|ai engineer)\b/i.test(j.title) || /\b(ML|MLE|MLOps|LLMOps)\b/.test(j.title) ? 0 : hasAI(j.title) ? 1 : false
  },
  {
    slug: "ai-marketing-growth", name: "AI marketing and growth", h1: "AI marketing and growth jobs",
    title: "AI marketing and growth jobs · Sorted job alerts",
    description: "Open marketing and growth jobs at AI companies, and AI marketing roles elsewhere, checked every morning by Sorted job alerts.",
    startTitle: "Growth marketing manager",
    about: "marketing and growth jobs at AI companies, plus marketing jobs with AI in the title",
    match: (j, niche) => !isMarketing(j.title) ? false : hasAI(j.title) ? 0 : niche === "AI" ? 1 : false
  }
];

const MODE = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Inside <script type="application/ld+json">: keep "</script>" and friends from closing the tag.
const ldJson = obj => JSON.stringify(obj, null, 1).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
// A role name inside a sentence: "Mobile marketing" -> "mobile marketing", while "ASO" and "AI ..." keep their capitals.
const inSentence = n => /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n;
const pageUrl = slug => `${SITE}/jobs/${slug}`;
const safeUrl = u => /^https?:\/\//i.test(String(u || "")) ? String(u) : null;
export const niceDate = (d, opts = { day: "numeric", month: "long", year: "numeric" }) =>
  new Date(d).toLocaleDateString("en-GB", { ...opts, timeZone: "Asia/Amman" });

// Open jobs for one role. match() gives a tier: 0 for the closest fit (the role in the title), higher for looser
// fits (a related title at a company in the right niche), false for no fit. Closest fits first, then newest.
// One per title and company: employers often post the same job once per city.
export function roleJobs(jobs, role, industryOf = {}) {
  const seen = new Set();
  return jobs
    .filter(j => j.open !== false && j.title && j.company && safeUrl(j.url) && String(j.title).length <= 160)
    .map(j => ({ j, tier: role.match(j, industryOf[j.company] || "") }))
    .filter(x => x.tier !== false && x.tier != null)
    .sort((a, b) => a.tier - b.tier || new Date(b.j.first_seen) - new Date(a.j.first_seen) || String(a.j.title).localeCompare(String(b.j.title)))
    .map(x => x.j)
    .filter(j => { const k = `${normalize(j.title)}|${normalize(j.company)}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

const where = j => {
  const mode = MODE[j.mode];
  const loc = String(j.location || "").trim();
  if (mode && loc && !new RegExp(`\\b${mode}\\b`, "i").test(loc)) return `${mode} · ${loc}`;
  return loc || mode || "";
};

function head({ title, description, url, ld, noindex = false }) {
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
<link rel="canonical" href="${esc(url)}">${noindex ? '\n<meta name="robots" content="noindex, follow">' : ""}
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
  const related = ROLES.find(r => r.slug === role.related);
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
    : `<p class="tnote" id="tEmpty">There are no open ${esc(inSentence(role.name))} jobs${checked} right now. New ones are listed here the morning they're posted, and Sorted can email them to you.${related ? ` Meanwhile, see <a href="/jobs/${related.slug}">${esc(inSentence(related.h1))}</a>.` : ""}</p>`;

  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${url}#page`, url, name: role.h1, description: role.description, dateModified: now.toISOString(),
        isPartOf: { "@id": `${SITE}/#website` }, breadcrumb: { "@id": `${url}#breadcrumb` }, mainEntity: { "@id": `${url}#jobs` } },
      { "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: [
        { "@type": "ListItem", position: 1, name: "Sorted job alerts", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Jobs by role", item: `${SITE}/jobs/` },
        { "@type": "ListItem", position: 3, name: role.h1, item: url }] },
      { "@type": "ItemList", "@id": `${url}#jobs`, name: `Open ${inSentence(role.name)} jobs`, numberOfItems: shown.length,
        itemListElement: shown.map((j, i) => ({ "@type": "ListItem", position: i + 1, name: `${j.title} at ${j.company}`, url: j.url })) }
    ]
  };

  return head({ title: role.title, description: role.description, url, ld, noindex: !jobs.length }) + `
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
      <h2>Get new ${esc(inSentence(role.name))} jobs by email</h2>
      <p>Tell Sorted the job titles, places and level you're after. Every morning it sends you only the new openings that match, each with the reason it fits.</p>
    </div>
    <a class="btn primary" id="tStart" href="${esc(startHref)}">Get ${esc(inSentence(role.name))} job alerts</a>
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

// The role-page block of sitemap.xml, between its markers: the hub plus every role with open jobs.
// An empty role page is marked noindex, so it stays out of the sitemap until it has jobs again.
export function sitemapWithRoles(xml, counts) {
  const start = "  <!-- role pages: built by engine/roles.run.mjs -->\n", end = "  <!-- /role pages -->\n";
  const block = start + [`${SITE}/jobs/`, ...ROLES.filter(r => counts[r.slug] > 0).map(r => pageUrl(r.slug))]
    .map(u => `  <url><loc>${u}</loc><changefreq>daily</changefreq></url>\n`).join("") + end;
  const a = xml.indexOf(start), b = xml.indexOf(end);
  if (a >= 0 && b > a) return xml.slice(0, a) + block + xml.slice(b + end.length);
  return xml.replace("</urlset>", block + "</urlset>");
}

// Two builds of a page say the same thing when they differ only in the date they were built ("Updated 12 December 2026",
// dateModified). The daily run keeps the old file then, so it commits only real changes (Product Lead review, Dec 12).
const undated = html => String(html ?? "").replace(/Updated \d{1,2} [A-Z][a-z]+ \d{4}\./g, "Updated.").replace(/"dateModified": "[^"]*"/g, '"dateModified": ""');
export const sameContent = (a, b) => undated(a) === undated(b);
export const isNoindex = html => /<meta name="robots" content="noindex/.test(String(html ?? ""));
