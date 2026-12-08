// "Top 3 picks of the day" for the public page (web/today.html).
// Rule-based, no AI: fresh open jobs, one per company, remote first, then senior roles, then newest.
// Pure functions so they can be tested; run.mjs saves the result once a day.

const MODE_RANK = { remote: 3, hybrid: 2, onsite: 1 };
const SKIP = /\b(intern(ship)?|working student|werkstudent|apprentice(ship)?|trainee|praktikum|graduate program)\b/i;
const SENIOR = /\b(senior|sr\.?|lead|principal|staff|head|director)\b/i;

// Amman calendar date (YYYY-MM-DD) and hour for a moment.
export function ammanDay(d = new Date()) { return d.toLocaleDateString("en-CA", { timeZone: "Asia/Amman" }); }
export function ammanHour(d = new Date()) { return Number(d.toLocaleString("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", hourCycle: "h23" })); }

// Small stable hash so ties break differently each day but the same way within a day.
function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

export function whyLine(j) {
  const bits = [];
  if (j.mode === "remote") bits.push("Remote"); else if (j.mode === "hybrid") bits.push("Hybrid"); else if (j.mode === "onsite") bits.push("On-site");
  if (SENIOR.test(j.title)) bits.push("senior role");
  bits.push("posted in the last day");
  const s = bits.join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function pickOfTheDay(jobs, { day, now = new Date(), count = 3 } = {}) {
  const age = j => (now - new Date(j.first_seen)) / 864e5;
  const usable = jobs.filter(j => j.open !== false && j.title && j.company && j.url && !SKIP.test(j.title) && j.title.length <= 120);
  // Prefer jobs first seen in the last day; widen if there aren't enough companies.
  for (const days of [1, 3, 7]) {
    const fresh = usable.filter(j => age(j) <= days);
    const byCompany = new Map();
    for (const j of fresh.sort((a, b) =>
      (MODE_RANK[b.mode] || 0) - (MODE_RANK[a.mode] || 0) ||
      Number(SENIOR.test(b.title)) - Number(SENIOR.test(a.title)) ||
      hash(day + a.url) - hash(day + b.url))) {
      if (!byCompany.has(j.company)) byCompany.set(j.company, j);
    }
    const picks = [...byCompany.values()].slice(0, count);
    if (picks.length >= count || days === 7) return picks.map(j => ({
      url: j.url, title: j.title, company: j.company, location: j.location || "", mode: j.mode || "unknown",
      first_seen: j.first_seen, why: age(j) <= 1 ? whyLine(j) : whyLine(j).replace("posted in the last day", "posted this week") }));
  }
  return [];
}

export function dayStats(jobs, now = new Date()) {
  const open = jobs.filter(j => j.open !== false);
  return { open_jobs: open.length, companies: new Set(open.map(j => j.company)).size,
    new_today: open.filter(j => (now - new Date(j.first_seen)) / 864e5 <= 1).length };
}

// Niches shown on the page, in this order. Companies carry their niche in companies.industry.
export const NICHES = ["Mobile games", "App growth & marketing", "AI", "SaaS & tools"];

// Three picks per niche. industryOf maps a company name to its niche; jobs from companies without one are left out.
export function picksByNiche(jobs, industryOf, { day, now = new Date(), count = 3 } = {}) {
  return NICHES.flatMap(niche => pickOfTheDay(jobs.filter(j => industryOf[j.company] === niche), { day, now, count })
    .map(p => ({ ...p, niche })));
}
