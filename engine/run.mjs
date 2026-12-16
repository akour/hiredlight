// Sorted daily engine. Runs hourly from GitHub Actions (free).
//  1. Once a day: collect jobs from every active company source, mark vanished jobs closed.
//  2. Every run: match open jobs to every person's picks (rule-based, no AI).
//  3. Every run: email people whose chosen local hour has come and who have had no email today: top N matches,
//     rest on the website, or a short "no new jobs today" email when nothing new matched.
import { createHmac } from "node:crypto";
import { discoverCompanyJobs } from "./sources.mjs";
import { scoreJob, detectMode, entitlement, parseSynonyms, dedupeKey } from "./matching.mjs";
import { db, upsert, allRows, loadSettings, configured } from "./db.mjs";
import { buildEmail } from "./email.mjs";
import { picksByNiche, dayStats, ammanDay, ammanHour } from "./daily.mjs";

const { RESEND_API_KEY, EMAIL_FROM = "Sorted <jobs@example.com>", SITE_URL = "http://localhost:8080", UNSUBSCRIBE_SECRET = "", FORCE_REFRESH } = process.env;
const now = new Date();
const today = now.toISOString().slice(0, 10);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

if (!configured()) {
  console.log("Supabase secrets missing: nothing to do. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(0);
}

const settings = await loadSettings();
const report = { refreshed: false };

// ---------- 1. Collect jobs (once a day) ----------
const lastRefresh = (await db("runs?kind=eq.refresh&select=started_at&order=id.desc&limit=1"))[0];
if (FORCE_REFRESH === "true" || !lastRefresh || lastRefresh.started_at.slice(0, 10) !== today) {
  const run = (await db("runs", { method: "POST", headers: { prefer: "return=representation" }, body: JSON.stringify({ kind: "refresh" }) }))[0];
  const enabled = settings.sources_enabled || {};
  const companies = (await db("companies?active=eq.true&select=id,name,source_type,source_url"))
    .filter(c => enabled[c.source_type] !== false)
    .map(c => ({ id: c.id, name: c.name, sourceType: c.source_type, sourceUrl: c.source_url }));
  const { jobs, metrics } = await discoverCompanyJobs(companies);

  const stamp = now.toISOString();
  await upsert("jobs", jobs.map(j => ({
    url: j.url, title: j.title.slice(0, 300), company: j.company, location: j.location.slice(0, 300),
    mode: detectMode(j), source_type: j.sourceType, content: (j.content || "").slice(0, 4000), last_seen: stamp, open: true
  })), "url");

  // A job that a working source no longer lists has closed.
  const okCompanies = metrics.results.filter(r => r.ok).map(r => r.company);
  for (const name of okCompanies) {
    await db(`jobs?company=eq.${encodeURIComponent(name)}&open=eq.true&last_seen=lt.${encodeURIComponent(stamp)}`, {
      method: "PATCH", headers: { prefer: "return=minimal" }, body: JSON.stringify({ open: false })
    });
  }
  for (const r of metrics.results) {
    const c = companies.find(x => x.name === r.company);
    if (c) await db(`companies?id=eq.${c.id}`, { method: "PATCH", headers: { prefer: "return=minimal" },
      body: JSON.stringify({ last_run_at: stamp, last_ok: r.ok, last_jobs: r.jobs, last_error: r.error || null }) });
  }
  Object.assign(report, { refreshed: true, companies: metrics.companiesScanned, sources_ok: metrics.sourcesSucceeded, jobs_found: metrics.jobsDiscovered });
  await db(`runs?id=eq.${run.id}`, { method: "PATCH", headers: { prefer: "return=minimal" }, body: JSON.stringify({ finished_at: new Date().toISOString(), report }) });
  console.log("Refresh:", report);
}

// ---------- 1b. Top 3 picks of the day (public page web/today.html) ----------
// Once per Amman day, on the first run from 6am (after the night's job collection).
const pickDay = ammanDay(now);
if (ammanHour(now) >= 6) {
  try {
    const have = await db(`daily?day=eq.${pickDay}&select=day`);
    if (!have.length) {
      const all = await allRows("jobs?open=eq.true&select=url,title,company,location,mode,first_seen");
      const industryOf = Object.fromEntries((await allRows("companies?select=name,industry")).map(c => [c.name, c.industry]));
      const picks = picksByNiche(all, industryOf, { day: pickDay, now });
      if (picks.length) {
        await db("daily", { method: "POST", headers: { prefer: "return=minimal" }, body: JSON.stringify({ day: pickDay, picks, stats: dayStats(all, now) }) });
        report.daily_picks = picks.length;
      }
    }
  } catch (e) { console.log("Picks of the day skipped:", e.message); }
}

// ---------- 2. Match everyone ----------
const scoring = { min_score: settings.min_score, freshness_days: settings.freshness_days, synonyms: parseSynonyms(settings.synonyms) };
const since = new Date(now.getTime() - Number(settings.freshness_days ?? 30) * 86400000).toISOString();
const openJobs = await allRows(`jobs?open=eq.true&first_seen=gte.${encodeURIComponent(since)}&select=url,title,company,location,mode,content,first_seen`);
const profiles = await allRows("profiles?select=*");
const subs = Object.fromEntries((await allRows("subscriptions?select=user_id,status,trial_ends_at")).map(s => [s.user_id, s]));
// Admin accounts get full access with no plan. The list comes from the admins table, which only the database owner can change.
const admins = new Set((await allRows("admins?select=user_id")).map(a => a.user_id));
const hidden = new Set((await allRows("tracking?status=eq.not_relevant&select=user_id,job_url")).map(t => `${t.user_id}|${t.job_url}`));

let matched = 0;
const fresh = {};
for (const p of profiles) {
  const sub = subs[p.user_id];
  const access = entitlement(p, sub && (sub.status !== "on_trial" || !sub.trial_ends_at || new Date(sub.trial_ends_at) > now) ? sub : null, settings, now, { admin: admins.has(p.user_id) });
  if (access.level === "none" || !p.titles?.length) continue;
  // Free users get their small daily batch once, on the day's collection run.
  if (access.level === "free" && !report.refreshed) { fresh[p.user_id] = access; continue; }
  let rows = [];
  const seen = new Set();
  for (const job of openJobs) {
    if (hidden.has(`${p.user_id}|${job.url}`)) continue;
    const key = dedupeKey(job); if (seen.has(key)) continue;
    const m = scoreJob(job, p, scoring, now);
    if (m) { seen.add(key); rows.push({ user_id: p.user_id, job_url: job.url, score: m.score, why: m.why, outside: m.outside }); }
  }
  rows.sort((a, b) => a.outside - b.outside || b.score - a.score);
  if (access.level === "free") rows = rows.slice(0, access.cap);
  if (rows.length) await db("matches?on_conflict=user_id,job_url", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
  matched += rows.length;
  fresh[p.user_id] = access;
}
report.matches_checked = matched;

// ---------- 3. Email people whose hour it is ----------
// Scheduled runs can be late or skipped, so an email goes out on the first run at or after the person's
// chosen hour, once per day in their own time zone (not only on a run that lands exactly on that hour).
const localHour = tz => { try { return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(now)); } catch { return now.getUTCHours(); } };
const localDay = (tz, d = now) => { try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d); } catch { return d.toISOString().slice(0, 10); } };
const recent = await db(`matches?emailed_at=gte.${new Date(now.getTime() - 48 * 3600e3).toISOString()}&select=user_id,emailed_at`);
const lastEmail = {};
for (const r of recent) if (!lastEmail[r.user_id] || r.emailed_at > lastEmail[r.user_id]) lastEmail[r.user_id] = r.emailed_at;
// Every email is logged in email_log with the person's local date (Dec 16), so each person gets one a day, even
// "no new jobs today". Until migration 016 has run the table is missing: then only job emails go, as before.
let log = null;
try { log = await db(`email_log?sent_at=gte.${new Date(now.getTime() - 48 * 3600e3).toISOString()}&select=user_id,day,sent_at`); }
catch (e) { console.log("Email log not available yet, so no 'no new jobs' emails this run:", e.message); }
const sentToday = recent.filter(r => r.emailed_at >= `${today}T00:00:00`).map(r => r.user_id)
  .concat((log || []).filter(r => r.sent_at >= `${today}T00:00:00`).map(r => r.user_id));
const emailedTodayLocal = p => (!!lastEmail[p.user_id] && localDay(p.timezone, new Date(lastEmail[p.user_id])) === localDay(p.timezone))
  || (log || []).some(r => r.user_id === p.user_id && r.day === localDay(p.timezone));
let budget = Number(settings.email_daily_limit ?? 95) - new Set(sentToday).size;
let emailed = 0;
const cap = Number(settings.email_job_cap ?? 10);
// Unsubscribe links are signed with UNSUBSCRIBE_SECRET, or with the database service key when that is not set.
const sign = id => createHmac("sha256", UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY).update(id).digest("hex");
// Feedback links sign user, job link and vote together (same secret as above); the feedback function checks the same string.
const signFeedback = (id, jobUrl, vote) => createHmac("sha256", UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY).update(`${id}|${jobUrl}|${vote}`).digest("hex");

for (const p of profiles) {
  if (!RESEND_API_KEY || budget <= 0) break;
  if (!fresh[p.user_id] || p.emails_paused || p.alert_channel === "web") continue;
  if (localHour(p.timezone) < Number(p.email_hour ?? 8) || emailedTodayLocal(p)) continue;
  const pending = await db(`matches?user_id=eq.${p.user_id}&emailed_at=is.null&select=job_url,score,why,outside,jobs(title,company,location)&order=outside.asc,score.desc`);
  const explained = pending.filter(m => String(m.why ?? "").trim()); // a match we can't explain is never shown (Fix 2)
  if (!explained.length && !log) continue; // no email log yet: send nothing, so a "no new jobs" email can't repeat
  // Claim today in the log before sending. If the row is already there, this person has had today's email.
  const day = localDay(p.timezone);
  if (log) {
    const claimed = await db("email_log?on_conflict=user_id,day", { method: "POST", headers: { prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ user_id: p.user_id, day, kind: explained.length ? "jobs" : "none" }) });
    if (!claimed?.length) continue;
  }
  const unsub = `${SITE_URL.replace(/\/$/, "")}/unsubscribe.html?u=${p.user_id}&t=${sign(p.user_id)}`;
  const first = !(await db(`matches?user_id=eq.${p.user_id}&emailed_at=not.is.null&select=job_url&limit=1`)).length;
  // One-click thumbs on each match: the feedback function checks this signature before it saves the vote.
  const feedbackLink = (jobUrl, vote) => `${process.env.SUPABASE_URL}/functions/v1/feedback?u=${p.user_id}&j=${encodeURIComponent(jobUrl)}&v=${vote}&t=${signFeedback(p.user_id, jobUrl, vote)}`;
  const { subject, html, text } = buildEmail({ profile: p, pending, cap, siteUrl: SITE_URL, unsubUrl: unsub, first, sendHour: localHour(p.timezone), feedbackLink });
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: EMAIL_FROM, to: [p.email], subject, html, text,
      headers: { "List-Unsubscribe": `<${process.env.SUPABASE_URL}/functions/v1/unsubscribe?u=${p.user_id}&t=${sign(p.user_id)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } })
  });
  if (!res.ok) {
    console.warn(`Email failed for ${p.user_id}: ${res.status} ${await res.text()}`);
    if (log) await db(`email_log?user_id=eq.${p.user_id}&day=eq.${day}`, { method: "DELETE", headers: { prefer: "return=minimal" } }); // try again next run
    continue;
  }
  if (explained.length) await db(`matches?user_id=eq.${p.user_id}&emailed_at=is.null`, { method: "PATCH", headers: { prefer: "return=minimal" }, body: JSON.stringify({ emailed_at: now.toISOString() }) });
  budget -= 1; emailed += 1;
}
report.emails_sent = emailed;
if (!RESEND_API_KEY) report.note = "RESEND_API_KEY missing: emails skipped";
await db("runs", { method: "POST", headers: { prefer: "return=minimal" }, body: JSON.stringify({ kind: "hourly", finished_at: new Date().toISOString(), report }) });
console.log("Done:", report);
