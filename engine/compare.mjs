// Before/after counts for a matching change, on the real profiles and today's open jobs. Read-only: it changes nothing
// and prints only counts, never names, emails or job details.
// Usage: node engine/compare.mjs engine/matching.before.mjs   (needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)
// WHAT_IF_COUNTRY (say JO) adds a row per profile with that country set and "Remote only" off, for comparison.
import { pathToFileURL } from "node:url";
import * as after from "./matching.mjs";
import { allRows, loadSettings, configured } from "./db.mjs";

if (!configured()) { console.log("Supabase secrets missing: nothing to compare."); process.exit(0); }
const before = await import(pathToFileURL(process.argv[2] || "engine/matching.before.mjs").href);
const now = new Date();
const settings = await loadSettings();
const scoring = { min_score: settings.min_score, freshness_days: settings.freshness_days, synonyms: after.parseSynonyms(settings.synonyms) };
const since = new Date(now.getTime() - Number(settings.freshness_days ?? 30) * 86400000).toISOString();
const jobs = await allRows(`jobs?open=eq.true&first_seen=gte.${encodeURIComponent(since)}&select=url,title,company,location,mode,content,first_seen`);
const profiles = (await allRows("profiles?select=user_id,titles,locations,remote_only,seniority,include_words,exclude_words,country,created_at&order=created_at.asc"))
  .filter(p => p.titles?.length);

function count(lib, picks) {
  const seen = new Set(); let all = 0, week = 0, outside = 0;
  for (const job of jobs) {
    const key = lib.dedupeKey(job); if (seen.has(key)) continue;
    const m = lib.scoreJob(job, picks, scoring, now); if (!m) continue;
    seen.add(key); all++; if (m.outside) outside++;
    if (now - new Date(job.first_seen) <= 7 * 86400000) week++;
  }
  return `${all} (${week} new this week${outside ? `, ${outside} further away` : ""})`;
}

console.log(`Open jobs in the last ${settings.freshness_days ?? 30} days: ${jobs.length}\n`);
const rows = [];
profiles.forEach((p, i) => {
  const label = `Profile ${i + 1}: ${p.titles.join(", ")}; ${p.remote_only ? "remote only" : p.locations?.length ? `places ${p.locations.length}` : "anywhere"}; country ${p.country || "not set"}`;
  rows.push([label, count(before, p), count(after, p)]);
  const c = process.env.WHAT_IF_COUNTRY;
  if (c && (p.country !== c || p.remote_only)) {
    const w = { ...p, country: c, remote_only: false };
    rows.push([`  same picks with country ${c}, remote only off`, count(before, w), count(after, w)]);
  }
});
for (const [label, b, a] of rows) console.log(`${label}\n    before: ${b}\n    after:  ${a}`);
