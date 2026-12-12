// Called from https://sort3d.space (main) and https://hiredlight.sort3d.space.
// Match now: right after someone saves their picks, score today's open jobs for them, so their
// first matches show up at once instead of with the next hourly run. Same rules as engine/run.mjs.
// POST /match/preview (anyone), body { picks } -> { total, sample: [{ title, company, location }] }
//   Before sign-up: how many open jobs match these picks right now, with the top three as examples.
// POST /match (signed-in user), body { replace?: true } -> { matched, total }
//   replace: the picks changed, so first drop matches that were never emailed (they were for the old picks).
// matching.mjs is copied here from engine/matching.mjs at deploy time (see .github/workflows/setup.yml).
import { scoreJob, entitlement, parseSynonyms, dedupeKey } from "./matching.mjs";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SITE_URL = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey", "access-control-allow-methods": "POST, OPTIONS" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "content-type": "application/json" } });

function serviceKey() {
  const v = Deno.env.get("SUPABASE_SECRET_KEYS");
  return v ? JSON.parse(v).default as string : (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
}
async function db(path: string, init: RequestInit = {}) {
  const key = serviceKey();
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json", ...((init.headers as Record<string, string>) ?? {}) };
  if (!key.startsWith("sb_secret_")) headers.authorization = `Bearer ${key}`;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
  if (!r.ok) throw new Error(`db ${r.status}: ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
async function allRows(path: string, page = 1000) {
  const out: any[] = [];
  for (let from = 0; ; from += page) {
    const rows = await db(path, { headers: { range: `${from}-${from + page - 1}` } });
    out.push(...rows);
    if (rows.length < page) return out;
  }
}
async function currentUser(req: Request) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", authorization: req.headers.get("authorization") ?? "" } });
  return r.ok ? r.json() : null;
}

// Jobs come from public career pages, so showing a few titles before sign-up reveals nothing private.
let jobsCache: { at: number; jobs: any[]; settings: any } | null = null;
async function preview(raw: any) {
  const clip = (v: unknown, n: number) => (Array.isArray(v) ? v : []).map(String).map(x => x.slice(0, 80)).filter(Boolean).slice(0, n);
  const picks = { titles: clip(raw?.titles, 10), locations: clip(raw?.locations, 10), remote_only: !!raw?.remote_only,
    country: /^[A-Z]{2}$/.test(String(raw?.country ?? "")) ? String(raw.country) : null,
    seniority: ["entry", "mid", "senior", "lead", "director"].includes(raw?.seniority) ? raw.seniority : "", include_words: [], exclude_words: clip(raw?.exclude_words, 20) };
  if (!picks.titles.length) return { total: 0, sample: [] };
  const now = new Date();
  if (!jobsCache || Date.now() - jobsCache.at > 10 * 60 * 1000) {
    const settings = Object.fromEntries((await db("settings?select=key,value")).map((r: { key: string; value: unknown }) => [r.key, r.value]));
    const since = new Date(now.getTime() - Number(settings.freshness_days ?? 30) * 86400000).toISOString();
    jobsCache = { at: Date.now(), settings, jobs: await allRows(`jobs?open=eq.true&first_seen=gte.${encodeURIComponent(since)}&select=url,title,company,location,mode,content,first_seen`) };
  }
  const s = jobsCache.settings;
  const scoring = { min_score: s.min_score, freshness_days: s.freshness_days, synonyms: parseSynonyms(s.synonyms) };
  const hits = [], seen = new Set();
  for (const job of jobsCache.jobs) {
    const key = dedupeKey(job); if (seen.has(key)) continue; seen.add(key); const m = scoreJob(job, picks, scoring, now); if (m) hits.push({ score: m.score, outside: !!m.outside, title: job.title, company: job.company, location: job.location }); }
  hits.sort((a, b) => Number(a.outside) - Number(b.outside) || b.score - a.score);
  return { total: hits.length, sample: hits.slice(0, 3).map(({ title, company, location }) => ({ title, company, location })) };
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "not found" }, 404);
  try {
    const body = await req.json().catch(() => ({}));
    if (new URL(req.url).pathname.endsWith("/preview")) return json(await preview(body?.picks));
    const user = await currentUser(req);
    if (!user?.id) return json({ error: "Please sign in again." }, 401);
    const now = new Date();
    const settings = Object.fromEntries((await db("settings?select=key,value")).map((r: { key: string; value: unknown }) => [r.key, r.value]));
    const profile = (await db(`profiles?user_id=eq.${user.id}&select=*`))?.[0];
    if (!profile?.titles?.length) return json({ matched: 0, total: 0, reason: "no picks" });
    const sub = (await db(`subscriptions?user_id=eq.${user.id}&select=status,trial_ends_at`))?.[0];
    const live = sub && (sub.status !== "on_trial" || !sub.trial_ends_at || new Date(sub.trial_ends_at) > now) ? sub : null;
    // Admin accounts (admins table, not writable from the website) get full access with no plan.
    const admin = (await db(`admins?user_id=eq.${user.id}&select=user_id`))?.length > 0;
    const access = entitlement(profile, live, settings, now, { admin });
    if (access.level === "none") return json({ matched: 0, total: 0, reason: "no access" });

    if (body?.replace) await db(`matches?user_id=eq.${user.id}&emailed_at=is.null`, { method: "DELETE", headers: { prefer: "return=minimal" } });

    const scoring = { min_score: settings.min_score, freshness_days: settings.freshness_days, synonyms: parseSynonyms(settings.synonyms) };
    const since = new Date(now.getTime() - Number(settings.freshness_days ?? 30) * 86400000).toISOString();
    const jobs = await allRows(`jobs?open=eq.true&first_seen=gte.${encodeURIComponent(since)}&select=url,title,company,location,mode,content,first_seen`);
    const hidden = new Set((await db(`tracking?user_id=eq.${user.id}&status=eq.not_relevant&select=job_url`)).map((t: { job_url: string }) => t.job_url));

    let rows: { user_id: string; job_url: string; score: number; why: string; outside: boolean }[] = [];
    const seen = new Set();
    for (const job of jobs) {
      if (hidden.has(job.url)) continue;
      const key = dedupeKey(job); if (seen.has(key)) continue;
      const m = scoreJob(job, profile, scoring, now);
      if (m) seen.add(key);
      if (m) rows.push({ user_id: user.id, job_url: job.url, score: m.score, why: m.why, outside: !!m.outside });
    }
    rows.sort((a, b) => Number(a.outside) - Number(b.outside) || b.score - a.score);
    const total = rows.length;
    if (access.level === "free") {
      // Free plan: the day's small batch. Count what is already there today so a re-save can't top it up.
      const today = now.toISOString().slice(0, 10);
      const have = (await db(`matches?user_id=eq.${user.id}&created_at=gte.${today}T00:00:00Z&select=job_url`)).length;
      rows = rows.slice(0, Math.max(0, Number(access.cap ?? 3) - have));
    }
    for (let k = 0; k < rows.length; k += 500) {
      await db("matches?on_conflict=user_id,job_url", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows.slice(k, k + 500)) });
    }
    return json({ matched: rows.length, total, scanned: jobs.length });
  } catch (e) {
    console.error(e);
    return json({ error: "Couldn't look for matches right now." }, 500);
  }
});
