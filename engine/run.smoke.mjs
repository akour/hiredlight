// End-to-end dry run of engine/run.mjs with an in-memory fake Supabase, fake Greenhouse and fake Resend.
// Usage: node engine/run.smoke.mjs   (no accounts needed)
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://fake.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.RESEND_API_KEY = "re_test";
process.env.UNSUBSCRIBE_SECRET = "s3cret";
process.env.SITE_URL = "https://hiredlight.example";

const hourNow = new Date().getUTCHours();
const T = {
  daily: [],
  settings: Object.entries({ free_tier_enabled: true, free_tier_daily_matches: 3, trial_enabled: true, trial_days: 7, trial_card_required: false,
    email_job_cap: 10, freshness_days: 30, min_score: 55, email_daily_limit: 95,
    sources_enabled: { greenhouse: true }, synonyms: "machine learning engineer = applied scientist, ml engineer" }).map(([key, value]) => ({ key, value })),
  runs: [], companies: [{ id: 1, name: "Acme AI", source_type: "greenhouse", source_url: "https://boards.greenhouse.io/acmeai", active: true, industry: "AI" }],
  jobs: [{ url: "https://old/closed", title: "ML Engineer (old)", company: "Acme AI", location: "London", mode: "onsite", content: "", first_seen: new Date().toISOString(), last_seen: "2026-01-01T00:00:00Z", open: true }],
  profiles: [
    { user_id: "11111111-1111-1111-1111-111111111111", email: "trial@x.com", name: "Tia Trial", titles: ["machine learning engineer"], locations: [], remote_only: false, seniority: "", include_words: [], exclude_words: [], alert_channel: "both", email_hour: hourNow, timezone: "UTC", emails_paused: false, created_at: new Date().toISOString() },
    { user_id: "33333333-3333-3333-3333-333333333333", email: "admin@x.com", name: "Ada Admin", titles: ["machine learning engineer"], locations: [], remote_only: false, seniority: "", include_words: [], exclude_words: [], alert_channel: "both", email_hour: hourNow, timezone: "UTC", emails_paused: false, created_at: "2026-01-01T00:00:00Z" },
    { user_id: "44444444-4444-4444-4444-444444444444", email: "none@x.com", name: "Nora None", titles: ["astronaut"], locations: [], remote_only: false, seniority: "", include_words: [], exclude_words: [], alert_channel: "both", email_hour: hourNow, timezone: "UTC", emails_paused: false, created_at: new Date().toISOString() },
    { user_id: "22222222-2222-2222-2222-222222222222", email: "free@x.com", name: "Fred Free", titles: ["machine learning engineer"], locations: [], remote_only: false, seniority: "", include_words: [], exclude_words: [], alert_channel: "both", email_hour: hourNow, timezone: "UTC", emails_paused: false, created_at: "2026-01-01T00:00:00Z" }
  ],
  subscriptions: [], tracking: [], matches: [], email_log: [], admins: [{ user_id: "33333333-3333-3333-3333-333333333333" }]
};
const emails = [];

const greenhouse = { jobs: Array.from({ length: 14 }, (_, i) => ({ id: i, title: i % 2 ? `Senior Machine Learning Engineer ${i}` : `Applied Scientist ${i}`, absolute_url: `https://acme/jobs/${i}`, location: { name: i === 3 ? "Remote" : "London" }, content: "" }))
  .concat([{ id: 99, title: "Accountant", absolute_url: "https://acme/jobs/99", location: { name: "London" }, content: "" }]) };

function filterRows(rows, params) {
  return rows.filter(r => [...params].every(([k, v]) => {
    if (["select", "order", "limit", "on_conflict"].includes(k)) return true;
    const [op, ...rest] = v.split("."); const val = rest.join(".");
    if (op === "eq") return String(r[k]) === val;
    if (op === "lt") return String(r[k]) < val;
    if (op === "gte") return r[k] != null && String(r[k]) >= val;
    if (op === "is") return val === "null" ? r[k] == null : true;
    if (op === "not" && val === "is.null") return r[k] != null;
    throw new Error("unsupported filter " + v);
  }));
}

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const method = init.method || "GET";
  const ok = (data, status = 200) => new Response(status === 204 ? null : data === undefined ? "" : JSON.stringify(data), { status });
  if (url.hostname === "boards-api.greenhouse.io") return ok(greenhouse);
  if (url.hostname === "api.resend.com") { emails.push(JSON.parse(init.body)); return ok({ id: "e" + emails.length }); }
  if (url.hostname !== "fake.supabase.co") throw new Error("unexpected host " + url.hostname);
  const table = url.pathname.replace("/rest/v1/", "");
  const rows = T[table];
  const body = init.body ? JSON.parse(init.body) : null;
  if (method === "GET") {
    let out = filterRows(rows, url.searchParams);
    const order = url.searchParams.get("order");
    if (order) { const [f, d] = order.split("."); out.sort((a, b) => (a[f] > b[f] ? 1 : -1) * (d === "desc" ? -1 : 1)); }
    if (url.searchParams.get("limit")) out = out.slice(0, Number(url.searchParams.get("limit")));
    const range = init.headers?.range; if (range) { const [a, b] = range.split("-").map(Number); out = out.slice(a, b + 1); }
    if ((url.searchParams.get("select") || "").includes("jobs(")) out = out.map(m => ({ ...m, jobs: T.jobs.find(j => j.url === m.job_url) }));
    return ok(out);
  }
  if (method === "POST") {
    const list = Array.isArray(body) ? body : [body];
    const conflict = url.searchParams.get("on_conflict")?.split(",");
    const pref = init.headers?.prefer || "";
    const added = [];
    for (const row of list) {
      const existing = conflict && rows.find(r => conflict.every(c => r[c] === row[c]));
      if (existing) { if (pref.includes("merge-duplicates")) Object.assign(existing, row); continue; }
      if (table === "email_log") row.sent_at = new Date().toISOString();
      const full = { ...(table === "runs" ? { id: rows.length + 1, started_at: new Date().toISOString() } : {}), ...(table === "jobs" ? { first_seen: new Date().toISOString() } : {}), ...(table === "matches" ? { emailed_at: null } : {}), ...row };
      rows.push(full); added.push(full);
    }
    return ok(pref.includes("representation") ? added : undefined, 201);
  }
  if (method === "DELETE") { const gone = filterRows(rows, url.searchParams); T[table] = rows.filter(r => !gone.includes(r)); return ok(undefined, 204); }
  if (method === "PATCH") { filterRows(rows, url.searchParams).forEach(r => Object.assign(r, body)); return ok(undefined, 204); }
  throw new Error("unsupported " + method);
};

await import("./run.mjs");

const trial = T.matches.filter(m => m.user_id.startsWith("1")), free = T.matches.filter(m => m.user_id.startsWith("2")), admin = T.matches.filter(m => m.user_id.startsWith("3"));
assert.equal(T.jobs.find(j => j.url === "https://old/closed").open, false, "vanished job is closed");
assert.equal(T.jobs.filter(j => j.open).length, 15, "15 jobs collected");
assert.equal(trial.length, 14, "trial user matched all 14 ML jobs (7 direct + 7 via synonym), not the accountant");
assert.equal(free.length, 3, "free user capped at 3 a day");
assert.equal(admin.length, 14, "admin account with no plan gets every match, not the free 3");
assert.equal(emails.length, 4, "all four users emailed at their hour");
const none = emails.find(e => e.to[0] === "none@x.com");
assert.equal(none.subject, "No new jobs for you today", "no matches still gets a short email");
assert.ok(none.text.includes("No new jobs matched your picks today"), "the no-jobs email says so");
assert.equal(T.email_log.length, 4, "every email logged with the local day");
assert.equal(T.email_log.find(r => r.user_id.startsWith("4")).kind, "none");
const trialMail = emails.find(e => e.to[0] === "trial@x.com");
assert.equal((trialMail.html.match(/\d+%<\/span>/g) || []).length, 10, "email shows the top 10");
assert.ok(/See all 14 matches/.test(trialMail.html), "email links to the rest");
assert.ok(trialMail.text && trialMail.text.includes("See all 14 matches"), "email has a plain-text part");
{ const h = Number(new Date().toLocaleString("en-GB", { timeZone: "Asia/Amman", hour: "2-digit", hourCycle: "h23" }));
  if (h >= 6) assert.ok(T.daily.length === 1 && T.daily[0].picks.length > 0 && T.daily[0].stats.open_jobs > 0, "picks of the day saved");
  else assert.equal(T.daily.length, 0, "no picks before 6am Amman"); }
assert.ok(trialMail.html.includes("21156 Sareeh, Irbid, Jordan") && trialMail.text.includes("21156 Sareeh, Irbid, Jordan"), "email has the postal address");
assert.ok(trialMail.headers["List-Unsubscribe"].includes("/functions/v1/unsubscribe?u="), "one-click unsubscribe header");
assert.ok(T.matches.every(m => m.emailed_at), "matches marked emailed");
assert.equal(T.companies[0].last_ok, true);
console.log("SMOKE TEST PASSED", { jobs: T.jobs.length, trialMatches: trial.length, freeMatches: free.length, adminMatches: admin.length, emails: emails.length });

// A second run the same day (a late or extra run) sends nothing more.
await import("./run.mjs?second-run");
assert.equal(emails.length, 4, "never two emails in one day");
console.log("Second run sent no more emails.");
