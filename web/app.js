{
const STATUSES = [["", "Track…"], ["saved", "Saved"], ["applied", "Applied"], ["interviewing", "Interviewing"], ["offer", "Offer"], ["hired", "Hired"], ["rejected", "Rejected"], ["not_relevant", "Not relevant"]];
let user = null, settings = {}, profile = {}, tracking = {}, tab = "new";
// tracked: when each tracked job was last moved and marked applied. notes: the person's private note per job.
let tracked = {}, notes = {}, trackedJobs = {}, feedback = {}; // feedback: job_url -> 1 (good match) or -1 (not a match)
const APPLIED_UP = ["applied", "interviewing", "offer", "hired"];
// Picks were just set (Get started, first sign-in, or an edit): find matches right away.
let freshPicks = (() => { try { const v = sessionStorage.getItem("hl_fresh"); sessionStorage.removeItem("hl_fresh"); return v === "1"; } catch { return false; } })();
// An invite link signs the person in without a password: ask them to choose one first.
const fromInvite = /type=invite/.test(location.hash);
const LEVELS = { entry: "entry", mid: "mid", senior: "senior", lead: "lead", director: "director" };
const say = (el, text, bad) => { el = typeof el === "string" ? $(el) : el; el.textContent = text || ""; el.classList.toggle("err", !!bad); };


// Sign in, create account, forgot password and "check your email" are four screens of one card, picked by the URL hash.
const MODES = ["signin", "forgot", "sent"];
const modeFromHash = () => { const h = location.hash.replace("#", ""); return MODES.includes(h) ? h : "signin"; };
function friendly(error) {
  const m = String(error?.message || error || "");
  if (/invalid login credentials/i.test(m)) return "That email and password don't match. Try again, or reset your password.";
  if (/email not confirmed/i.test(m)) return "Confirm your email first: open the link we sent you, then sign in.";
  if (/already registered|already been registered/i.test(m)) return "There's already an account with this email. Sign in instead.";
  if (/password should be at least/i.test(m)) return "Use a password with at least 8 characters.";
  if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a minute, then try again.";
  return m || "Something went wrong. Try again.";
}
function showAuth() {
  if (user) return;
  if (location.hash === "#signup") { location.replace("start.html"); return; } // creating an account starts with the picks
  const mode = modeFromHash();
  $("auth").hidden = false; $("appView").hidden = true; $("topnav").innerHTML = "";
  document.querySelectorAll("#auth [data-mode]").forEach(el => el.hidden = el.dataset.mode !== mode);
  document.querySelectorAll("#auth .switch").forEach(el => el.hidden = !el.dataset.for.split(" ").includes(mode));
  const carried = takePicksFromSignup();
  document.querySelectorAll("[data-carry]").forEach(el => {
    el.hidden = !carried;
    if (carried) el.innerHTML = `Your picks are ready: ${picksSentence(carried)} Sign in and we'll add them to your account.`;
  });
  document.title = { signin: "Sign in", forgot: "Reset your password", sent: "Check your email" }[mode] + " · Sorted";
  const first = document.querySelector(`#auth [data-mode="${mode}"] input`);
  if (first && !first.value) setTimeout(() => first.focus(), 0);
}
window.addEventListener("hashchange", () => { if (!user) { document.querySelectorAll("#auth .msg").forEach(m => say(m, "")); showAuth(); } });
document.querySelectorAll("#auth .show").forEach(b => b.onclick = () => {
  const i = b.previousElementSibling, hidden = i.type === "password";
  i.type = hidden ? "text" : "password"; b.textContent = hidden ? "Hide" : "Show"; b.setAttribute("aria-label", hidden ? "Hide password" : "Show password");
});
const busy = (form, on, label) => { const b = form.querySelector(".primary"); b.disabled = on; if (label) b.textContent = label; };
const formMsg = form => form.querySelector(".msg");
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

$("signinForm").onsubmit = async e => {
  e.preventDefault(); const f = e.target;
  const email = $("si_email").value.trim(), password = $("si_pw").value;
  if (!validEmail(email)) return say(formMsg(f), "Enter the email you signed up with.", true);
  if (!password) return say(formMsg(f), "Enter your password.", true);
  busy(f, true, "Signing in…");
  const { error } = await sb.auth.signInWithPassword({ email, password });
  busy(f, false, "Sign in");
  say(formMsg(f), error ? friendly(error) : "", !!error);
};
$("forgotForm").onsubmit = async e => {
  e.preventDefault(); const f = e.target;
  const email = $("fp_email").value.trim();
  if (!validEmail(email)) return say(formMsg(f), "Enter the email you signed up with.", true);
  busy(f, true, "Sending…");
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  busy(f, false, "Send reset link");
  if (error) return say(formMsg(f), friendly(error), true);
  $("sentText").innerHTML = `If there's an account for <b>${esc(email)}</b>, we sent it a link to choose a new password.`;
  location.hash = "sent";
};
// Carry the typed email between screens so nobody types it twice.
["si_email", "fp_email"].forEach(id => $(id).addEventListener("input", e => ["si_email", "fp_email"].forEach(o => { if (o !== id) $(o).value = e.target.value; })));

// ---------- Fast first paint ----------
// The last list this browser saw shows instantly; fresh data replaces it a moment later.
// Before anything is saved, placeholder rows hold the shape of the list instead of a blank page.
const cacheKey = () => "sorted-cache:" + user.id;
function readCache() { try { return JSON.parse(localStorage.getItem(cacheKey()) || "null"); } catch { return null; } }
function writeCache() { try { localStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), settings, profile, tracking, tracked, notes, feedback, matches: lastMatches })); } catch {} }
function clearCaches() { try { Object.keys(localStorage).filter(k => k.startsWith("sorted-cache:")).forEach(k => localStorage.removeItem(k)); } catch {} }
let lastMatches = null;
const fetchMatches = () => sb.from("matches").select("job_url,score,why,outside,created_at,jobs(title,company,location,mode,open,first_seen)")
  .eq("user_id", user.id).order("score", { ascending: false }).limit(1000).then(r => r.error ? null : r.data || [], () => null);
function setMatchRows() { rows = (lastMatches || []).filter(r => r.jobs?.open && tracking[r.job_url] !== "not_relevant").map(enrich); }
function placeholders() {
  $("n").textContent = "…"; $("nsub").textContent = tab === "new" ? "loading your matches" : "loading your tracked jobs";
  $("list").innerHTML = `<div class="jobs skel" role="status" aria-label="Loading your matches">${Array.from({ length: 6 }, () =>
    `<div class="job"><div class="sc none"></div><div class="jmain"><i></i><i></i></div></div>`).join("")}</div>`;
}

async function loadAll() {
  // Everything below is asked for at once, not one after another.
  const cached = !freshPicks && readCache();
  const matchesQ = !freshPicks && tab === "new" ? fetchMatches() : null;
  if (cached?.profile?.titles?.length) {
    settings = cached.settings || {}; profile = cached.profile; tracking = cached.tracking || {}; tracked = cached.tracked || {}; notes = cached.notes || {}; feedback = cached.feedback || {};
    fillPicks();
    if (tab === "new" && cached.matches) { lastMatches = cached.matches; setMatchRows(); drawList(); } else placeholders();
  } else placeholders();
  const [s, prof, subQ, tr0, nq, fbq] = await Promise.all([
    loadSettings(),
    sb.from("profiles").select("*").eq("user_id", user.id).single(),
    sb.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle(),
    sb.from("tracking").select("job_url,status,updated_at,applied_at").eq("user_id", user.id),
    sb.from("notes").select("job_url,body").eq("user_id", user.id),
    sb.from("match_feedback").select("job_url,vote").eq("user_id", user.id)]);
  settings = s; profile = prof.data || {}; const sub = subQ.data;
  // Before the database change is in, the applied date isn't there yet: read the rest without it.
  const tr = tr0.error ? await sb.from("tracking").select("job_url,status,updated_at").eq("user_id", user.id) : tr0;
  tracking = Object.fromEntries((tr.data || []).map(t => [t.job_url, t.status]));
  tracked = Object.fromEntries((tr.data || []).map(t => [t.job_url, { updated_at: t.updated_at, applied_at: t.applied_at || (APPLIED_UP.includes(t.status) ? t.updated_at : null) }]));
  notes = nq.error ? {} : Object.fromEntries((nq.data || []).filter(n => n.body).map(n => [n.job_url, n.body]));
  feedback = fbq.error ? {} : Object.fromEntries((fbq.data || []).map(f => [f.job_url, f.vote]));
  drawWeek(); loadTrackedJobs().then(drawNudge);
  await applyCarriedPicks();
  if (!(profile.titles || []).length && $("reset").hidden) { location.replace("start.html"); return; } // no picks yet: set them up first
  fillPicks(); renderAccess(sub);
  if (freshPicks) { freshPicks = false; await findNow(true); return; }
  await renderList(matchesQ, !!cached);
  // An account with picks but no matches yet (say, set up before this existed): look once now.
  if (tab === "new" && !$("list").querySelector(".job") && !once("hl_looked")) await findNow(false);
}
function once(key) { try { if (sessionStorage.getItem(key)) return true; sessionStorage.setItem(key, "1"); } catch {} return false; }

async function findNow(replace) {
  tab = "new";
  document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("primary", b.dataset.tab === "new"));
  $("n").textContent = "…"; $("nsub").textContent = "checking today's open jobs";
  $("list").innerHTML = `<div class="jobs empty searching" role="status"><span class="dot" data-mood="search" data-size="72"></span><b>Finding your matches</b>Checking every open job we collected against your picks. This takes a few seconds.</div>`;
  let note = "";
  try {
    const r = await matchNow(replace);
    note = r.total > r.matched && r.matched >= 0 && settings.free_tier_enabled && r.total
      ? `Found ${r.total} matching jobs. The free plan shows your top ${r.matched || settings.free_tier_daily_matches} today.` : "";
  } catch (e) { note = e.message; }
  await renderList();
  if (note) $("list").insertAdjacentHTML("afterbegin", `<p class="muted" style="margin:0 0 10px">${esc(note)}</p>`);
}

// First sign-in: picks chosen in Get started come from this browser, or from the account itself (saved at sign-up),
// so they apply even when the confirmation link is opened on another device.
async function applyCarriedPicks() {
  const local = takePicksFromSignup(), meta = normalizePicks(user.user_metadata?.picks);
  const p = local || meta;
  if (local) clearPicksFromSignup();
  if (!p || (profile.titles?.length && !local)) return;
  const patch = { titles: p.titles, locations: p.locations, remote_only: p.remote_only, seniority: p.seniority, exclude_words: p.exclude_words,
    alert_channel: p.alert_channel, email_hour: p.email_hour, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", updated_at: new Date().toISOString() };
  const { error } = await sb.from("profiles").update(patch).eq("user_id", user.id);
  if (!error) { Object.assign(profile, patch); freshPicks = true; }
  if (meta) sb.auth.updateUser({ data: { picks: null } });
}

function sentence() {
  const t = profile.titles || [];
  if (!t.length) return "Add the jobs you want and we'll start checking tomorrow morning.";
  // Each pick is a button that opens the editor at its own field, so it's clear they can be changed.
  const PEN = `<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/></svg>`;
  const chip = field => v => `<button type="button" class="pick" data-field="${field}" title="Change this">${esc(v)}${PEN}</button>`;
  const b = chip("titles"), pl = chip("locations");
  const where = profile.remote_only ? "in " + pl("remote") + (profile.locations?.length ? " or " + profile.locations.map(pl).join(", ") : "")
    : profile.locations?.length ? "in " + profile.locations.map(pl).join(", ") : pl("anywhere");
  const level = ` at ${chip("seniority")(profile.seniority || "any")} level`;
  const by = { both: "by email and here", email: "by email", web: "here on the site" }[profile.alert_channel || "both"];
  return `New ${t.map(b).join(", ")} jobs ${where}${level}, ${profile.emails_paused && by !== "here on the site" ? "here on the site (emails paused)" : by}.`;
}

function fillPicks() {
  $("sentence").innerHTML = sentence();

  $("titles").value = (profile.titles || []).join(", ");
  $("locations").value = (profile.locations || []).join(", ");
  $("remote_only").checked = !!profile.remote_only;
  $("seniority").value = profile.seniority || "";
  $("include_words").value = (profile.include_words || []).join(", ");
  $("exclude_words").value = (profile.exclude_words || []).join(", ");
}

function renderAccess(sub) {
  const plan = planStatus(profile, sub, settings);
  appNav("matches", plan);
  $("access").innerHTML = plan.key === "free"
    ? `Free plan: you see your top ${esc(settings.free_tier_daily_matches)} matches a day. <a href="account.html#plan">Get every match</a>.`
    : "New jobs are collected every morning.";
}

function togglePicks(open) {
  $("picks").hidden = !open; $("editPicks").setAttribute("aria-expanded", String(open)); $("editPicks").querySelector("span").textContent = open ? "Close" : "Edit picks";
  if (open) { fillPicks(); $("picks").scrollIntoView({ block: "nearest", behavior: "smooth" }); $("titles").focus({ preventScroll: true }); }
}
$("editPicks").onclick = () => togglePicks($("picks").hidden);
$("sentence").addEventListener("click", e => {
  const p = e.target.closest(".pick"); if (!p) return;
  togglePicks(true);
  const f = $(p.dataset.field); f.focus({ preventScroll: true }); if (f.select) f.select();
});
$("picksCancel").onclick = () => togglePicks(false);
addEventListener("scroll", () => { $("totop").hidden = scrollY < 900; }, { passive: true });
$("totop").onclick = () => { scrollTo({ top: $("toolbar").offsetTop - 8, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };

$("picks").onsubmit = async e => {
  e.preventDefault();
  const titles = list($("titles").value);
  if (!titles.length) { say("picksMsg", "Add at least one job title.", true); return; }
  const patch = { titles, locations: list($("locations").value), remote_only: $("remote_only").checked, seniority: $("seniority").value,
    include_words: list($("include_words").value), exclude_words: list($("exclude_words").value),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", updated_at: new Date().toISOString() };
  const { error } = await sb.from("profiles").update(patch).eq("user_id", user.id);
  say("picksMsg", error ? error.message : "Saved. New matches arrive with the next morning check.", !!error);
  if (!error) { Object.assign(profile, patch); $("sentence").innerHTML = sentence(); togglePicks(false); await findNow(true); say("picksMsg", ""); }
};


// ---------- Matches list + filters ----------
// All matches load once; filters, search and sort then work instantly in the page.
let rows = [];
const MODE_LABEL = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
const LEVEL_WORDS = [["director", "Director and above", ["director", "vp", "vice president", "chief"]], ["lead", "Lead or manager", ["lead", "head", "principal", "manager"]],
  ["senior", "Senior", ["senior", "sr", "staff"]], ["mid", "Mid level", ["mid", "intermediate", "associate"]], ["entry", "Entry level", ["intern", "internship", "junior", "entry", "graduate", "trainee"]]];
const STATUS_LABEL = Object.fromEntries(STATUSES.map(([v, l]) => [v, v ? l : "Not tracked yet"]));
const FILTER_KEYS = ["company", "place", "mode", "level", "pick", "status"];
const blankFilters = () => ({ q: "", posted: "", min: "", sort: "score", company: [], place: [], mode: [], level: [], pick: [], status: [] });
let filters = (() => { try { return Object.assign(blankFilters(), JSON.parse(localStorage.getItem("hl_filters") || "{}")); } catch { return blankFilters(); } })();
const keepFilters = () => { try { localStorage.setItem("hl_filters", JSON.stringify(filters)); } catch {} };
const words = t => " " + String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ") + " ";

function levelOf(title) {
  const t = words(title);
  // "Product manager" is a job, not a level: only count "manager" when the title has no other level word.
  for (const [key, label, ws] of LEVEL_WORDS) if (ws.some(w => w !== "manager" && t.includes(` ${w} `))) return label;
  return "Not stated";
}
function placesOf(loc) {
  return [...new Set(String(loc || "").split(/[,;|/()·]+|\s[-–]\s/).map(x => x.trim().replace(/^remote[:\s-]*/i, "").trim())
    .filter(x => x.length > 1 && !/^(any|anywhere|remote|n\/?a|location not stated|multiple locations)$/i.test(x)))];
}
function enrich(r) {
  const j = r.jobs || {};
  const pick = (/(?:[Pp]artly matches|[Tt]itle matches|Matches) "([^"]+)"/.exec(r.why || "") || [])[1];
  return { ...r, f: {
    company: j.company || "Unknown", mode: MODE_LABEL[j.mode] || "Not stated", level: levelOf(j.title), pick: pick ? pick.charAt(0).toUpperCase() + pick.slice(1) : "Other",
    place: placesOf(j.location), status: STATUS_LABEL[tracking[r.job_url] || ""] || "Not tracked yet",
    age: j.first_seen ? (Date.now() - new Date(j.first_seen)) / 864e5 : 999, text: words(`${j.title} ${j.company} ${j.location}`) } };
}
function passes(r, skip) {
  const f = r.f;
  if (filters.q && !words(filters.q).trim().split(" ").every(w => f.text.includes(w))) return false;
  if (filters.posted && f.age > Number(filters.posted)) return false;
  if (filters.min && (r.score ?? 0) < Number(filters.min)) return false;
  for (const k of FILTER_KEYS) {
    if (k === skip || !filters[k].length) continue;
    const v = f[k];
    if (Array.isArray(v) ? !v.some(x => filters[k].includes(x)) : !filters[k].includes(v)) return false;
  }
  return true;
}

// prefetched: a matches request already on its way. keep: a refresh of a list already on screen, so keep how far it was expanded.
async function renderList(prefetched, keep) {
  document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("primary", b.dataset.tab === tab));
  if (tab === "new") {
    if (!prefetched && !keep && lastMatches) { setMatchRows(); drawList(); keep = true; } // back to this tab: show what we have, then refresh
    const data = await (prefetched || fetchMatches());
    if (tab !== "new") return; // switched tabs while this was loading
    if (data) { lastMatches = data; writeCache(); }
    setMatchRows();
  } else {
    if (!keep) placeholders();
    const data = await loadTrackedJobs();
    if (tab === "new") return;
    rows = data.map(j => enrich({ job_url: j.url, jobs: j, why: j.open ? "" : "This posting has closed." }));
  }
  drawList(keep);
}

// Each dropdown lists what's in the matches, with how many each would show given the other filters.
function drawFilters() {
  $("filters").hidden = rows.length < 2;
  $("f_q").value = filters.q; $("f_posted").value = filters.posted; $("f_min").value = filters.min; $("f_sort").value = filters.sort;
  $("f_min").hidden = tab !== "new";
  const order = { mode: ["Remote", "Hybrid", "On-site", "Not stated"], level: LEVEL_WORDS.map(x => x[1]).concat("Not stated"), status: Object.values(STATUS_LABEL) };
  document.querySelectorAll(".fdrop").forEach(d => {
    const k = d.dataset.key, counts = new Map();
    rows.filter(r => passes(r, k)).forEach(r => [].concat(r.f[k]).forEach(v => counts.set(v, (counts.get(v) || 0) + 1)));
    filters[k].forEach(v => counts.has(v) || counts.set(v, 0)); // keep ticked options visible
    let opts = [...counts.entries()];
    opts.sort(order[k] ? (a, b) => order[k].indexOf(a[0]) - order[k].indexOf(b[0]) : (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (k === "place") opts = opts.slice(0, 60);
    const n = filters[k].length;
    d.querySelector("summary").innerHTML = `${esc(d.querySelector("summary").dataset.label ||= d.querySelector("summary").textContent)}${n ? ` <span class="fn">${n}</span>` : ""}`;
    d.classList.toggle("on", n > 0);
    // A filter shows whenever the matches differ on it, so buttons don't jump around as you narrow.
    d.hidden = new Set(rows.flatMap(r => [].concat(r.f[k]))).size < 2 && !n;
    const panel = d.querySelector(".fpanel"), find = panel.querySelector(".ffind")?.value || "";
    panel.innerHTML = (opts.length > 8 ? `<input type="search" class="ffind" placeholder="Find…" aria-label="Find in list" value="${esc(find)}">` : "") +
      `<div class="fopts">${opts.map(([v, c]) => `<label class="chk fopt" data-v="${esc(v.toLowerCase())}"><input type="checkbox" value="${esc(v)}" ${filters[k].includes(v) ? "checked" : ""}><span>${esc(v)}</span><em>${c}</em></label>`).join("")}</div>` +
      (n ? `<button type="button" class="link fnone">Clear</button>` : "");
    if (find) panel.querySelectorAll(".fopt").forEach(o => o.hidden = !o.dataset.v.includes(find.toLowerCase()));
  });
  const active = filters.q || filters.posted || filters.min || FILTER_KEYS.some(k => filters[k].length);
  $("f_clear").hidden = !active;
}

// 30 at a time: a "Show more" button adds the next 30, and any filter change starts again from the top.
const PAGE = 30;
let limit = PAGE;
// With places chosen, "outside" means outside them; without, it means a nearby country (Dec 16).
const outsideLabel = () => profile?.locations?.length ? "Outside your places" : "Further from home";
function jobRow(r) {
  const j = r.jobs || {}, age = r.f.age;
  const found = grouped ? (r.outside && filters.sort === "score" ? `<span class="tag soft">${outsideLabel()}</span>` : "")
    : age < 1 ? `<span class="tag">New today</span>` : age < 999 ? `<span>found ${Math.floor(age)}d ago</span>` : "";
  const mode = j.mode && j.mode !== "unknown" && !String(j.location || "").toLowerCase().includes(j.mode) ? ` (${esc(j.mode)})` : "";
  const band = r.score >= 85 ? "hi" : r.score >= 70 ? "mid" : "lo";
  return `<article class="job">
    ${r.score != null ? `<div class="sc ${band}" style="--p:${Math.min(100, r.score)}" title="${r.score}% match"><span>${r.score}</span></div>` : `<div class="sc none" aria-hidden="true"></div>`}
    <div class="jmain"><h3><a href="${esc(r.job_url)}" target="_blank" rel="noopener">${esc(j.title)}</a></h3>
      <div class="where"><strong>${esc(j.company)}</strong>${j.location ? `<span>${esc(j.location)}${mode}</span>` : ""}${found}</div>
      ${r.why ? `<div class="why" title="${esc(r.why)}">${esc(r.why.charAt(0).toUpperCase() + r.why.slice(1))}</div>` : ""}
      ${noteLine(r.job_url)}</div>
    <div class="jact">${voteBtns(r.job_url, j.title)}${trackSelect(r.job_url, j.title)}${noteBtn(r.job_url, j.title)}</div>
  </article>`;
}
function drawList(keepLimit) {
  if (!keepLimit) limit = PAGE;
  drawFilters();
  let shown = rows.filter(r => passes(r));
  const by = { score: (a, b) => (a.outside ? 1 : 0) - (b.outside ? 1 : 0) || (b.score ?? 0) - (a.score ?? 0), new: (a, b) => a.f.age - b.f.age, company: (a, b) => a.f.company.localeCompare(b.f.company) || (b.score ?? 0) - (a.score ?? 0) }[filters.sort] || (() => 0);
  shown = shown.sort(by);
  // Matches are grouped by when they were found, newest group first, unless sorted by company.
  grouped = tab === "new" && filters.sort !== "company";
  if (grouped) shown = shown.map((r, i) => [r, i]).sort((a, b) => ageGroup(a[0]) - ageGroup(b[0]) || a[1] - b[1]).map(x => x[0]);
  const filtered = shown.length !== rows.length, noun = tab === "new" ? "matches" : "tracked jobs";
  $("n").textContent = shown.length;
  $("nsub").textContent = filtered ? `of ${rows.length} ${noun}` : tab === "new" ? (shown.length === 1 ? "match" : "matches") : "tracked jobs";
  const page = shown.slice(0, limit), left = shown.length - page.length;
  // Best-match order lists jobs in the chosen places first, then the rest under a divider (inside each time group, a tag instead).
  const split = !grouped && filters.sort === "score" && page.some(r => r.outside) && page.some(r => !r.outside);
  const sizes = grouped ? shown.reduce((m, r) => (m[ageGroup(r)] = (m[ageGroup(r)] || 0) + 1, m), {}) : {};
  const rowsHtml = page.map((r, k) => (grouped && (k === 0 || ageGroup(page[k - 1]) !== ageGroup(r)) ? groupHead(ageGroup(r), sizes[ageGroup(r)]) : "")
    + (split && r.outside && !page[k - 1]?.outside ? `<div class="divider" role="separator">${outsideLabel()}</div>` : "") + jobRow(r)).join("");
  if (tab === "tracked" && shown.length) { $("list").innerHTML = board(shown); $("more").innerHTML = ""; return; }
  $("list").innerHTML = shown.length ? `<div class="jobs">${rowsHtml}</div>`
    : filtered ? `<div class="jobs empty"><b>No matches with these filters</b>Remove a filter or <button type="button" class="link" data-clear>clear all filters</button> to see every match.</div>`
    : `<div class="jobs empty">${tab === "new"
      ? (profile.titles?.length ? "<span class=\"dot\" data-mood=\"hmm\" data-size=\"72\"></span><b>No matches yet</b>New jobs are collected every morning. If this stays empty for a few days, add more titles or places to your picks." : "<b>Tell us what you're looking for</b>Add your job titles under Your picks and save. Matches start with the next morning check.")
      : "<b>Nothing tracked yet</b>Use the Track menu on any match to save it or mark it applied."}</div>`;
  $("more").innerHTML = left > 0 ? `<div class="more"><span class="muted">Showing ${page.length} of ${shown.length}</span>
    <button type="button" id="moreBtn">Show ${Math.min(PAGE, left)} more</button>${left > PAGE ? `<button type="button" class="link" id="allBtn">Show all ${shown.length}</button>` : ""}</div>` : "";
  $("moreBtn")?.addEventListener("click", () => { limit += PAGE; drawList(true); });
  $("allBtn")?.addEventListener("click", () => { limit = Infinity; drawList(true); });
}

// ---------- Time groups ----------
let grouped = false;
const GROUPS = ["Last 24 hours", "Earlier this week", "Earlier this month", "Older"];
const ageGroup = r => { const a = r.f.age; return a < 1 ? 0 : a < 7 ? 1 : a < 31 ? 2 : 3; };
const groupHead = (g, n) => `<div class="grp g${g}" role="separator"><b>${GROUPS[g]}</b><span>${n} ${n === 1 ? "job" : "jobs"}</span></div>`;

// ---------- Tracking menu and notes ----------
const PENCIL = `<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z"/></svg>`;
// Thumbs on each match. The vote is saved for the person (and for the team's review) and does not change the list or the score yet.
const THUMB_UP = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>`;
const THUMB_DOWN = `<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"/></svg>`;
const voteBtns = (url, title) => `<span class="votes" role="group" aria-label="Rate this match">
  <button type="button" class="vote${feedback[url] === 1 ? " on" : ""}" data-vote="1" data-url="${esc(url)}" aria-pressed="${feedback[url] === 1}" aria-label="Good match: ${esc(title)}" title="Good match">${THUMB_UP}</button>
  <button type="button" class="vote${feedback[url] === -1 ? " on" : ""}" data-vote="-1" data-url="${esc(url)}" aria-pressed="${feedback[url] === -1}" aria-label="Not a match: ${esc(title)}" title="Not a match">${THUMB_DOWN}</button></span>`;
// Saves a vote; pressing the same thumb again clears it. The page updates at once and goes back if the save fails.
async function rateMatch(btn) {
  const url = btn.dataset.url, vote = Number(btn.dataset.vote), prev = feedback[url];
  if (prev === vote) delete feedback[url]; else feedback[url] = vote;
  paintVotes(url);
  const { error } = prev === vote
    ? await sb.from("match_feedback").delete().eq("user_id", user.id).eq("job_url", url)
    : await sb.from("match_feedback").upsert({ user_id: user.id, job_url: url, vote, created_at: new Date().toISOString() });
  if (error) { if (prev === undefined) delete feedback[url]; else feedback[url] = prev; paintVotes(url); }
  writeCache();
}
function paintVotes(url) {
  document.querySelectorAll(`.vote[data-url="${CSS.escape(url)}"]`).forEach(b => { const on = feedback[url] === Number(b.dataset.vote); b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
}
$("list").addEventListener("click", e => { const b = e.target.closest("[data-vote]"); if (b) rateMatch(b); });
function trackSelect(url, title) {
  return `<select class="track${tracking[url] ? " set" : ""}" data-url="${esc(url)}" aria-label="Track ${esc(title)}">${STATUSES.map(([v, l]) => `<option value="${v}" ${tracking[url] === v ? "selected" : ""}>${l}</option>`).join("")}</select>`;
}
const noteBtn = (url, title) => `<button type="button" class="notebtn${notes[url] ? " has" : ""}" data-note="${esc(url)}" aria-label="${notes[url] ? "Edit note" : "Add a note"} for ${esc(title)}">${PENCIL}<span>${notes[url] ? "Note" : "Add note"}</span></button>`;
const noteLine = url => notes[url] ? `<p class="jnote" title="${esc(notes[url])}">${esc(notes[url])}</p>` : "";

function openNote(url, btn) {
  const host = btn.closest(".job, .card"); if (!host) return;
  const open = host.nextElementSibling?.classList.contains("noteedit") ? host.nextElementSibling : null;
  if (open) { open.remove(); return; }
  document.querySelectorAll(".noteedit").forEach(x => x.remove());
  host.insertAdjacentHTML("afterend", `<form class="noteedit" data-url="${esc(url)}">
    <label class="sr" for="note_ta">Your note</label>
    <textarea id="note_ta" rows="3" maxlength="4000" placeholder="Who you spoke to, salary, next step… Only you can see this.">${esc(notes[url] || "")}</textarea>
    <div class="row"><button class="primary">Save note</button><button type="button" data-cancel>Cancel</button>${notes[url] ? `<button type="button" class="link" data-del>Delete note</button>` : ""}<span class="msg" aria-live="polite"></span></div></form>`);
  const f = host.nextElementSibling, ta = f.querySelector("textarea");
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  const save = async body => {
    body = body.trim(); const m = f.querySelector(".msg"); say(m, "Saving…");
    const { error } = body ? await sb.from("notes").upsert({ user_id: user.id, job_url: url, body, updated_at: new Date().toISOString() })
      : await sb.from("notes").delete().eq("user_id", user.id).eq("job_url", url);
    if (error) return say(m, "Couldn't save the note. Check your connection and try again.", true);
    if (body) notes[url] = body; else delete notes[url];
    writeCache(); drawList(true);
    document.querySelector(`[data-note="${CSS.escape(url)}"]`)?.focus();
  };
  f.onsubmit = e => { e.preventDefault(); save(ta.value); };
  ta.onkeydown = e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(ta.value); } if (e.key === "Escape") { f.remove(); btn.focus(); } };
  f.querySelector("[data-cancel]").onclick = () => { f.remove(); btn.focus(); };
  f.querySelector("[data-del]")?.addEventListener("click", () => save(""));
}

// ---------- Board: where each tracked job stands ----------
const COLS = [["saved", "Saved"], ["applied", "Applied"], ["interviewing", "Interviewing"], ["offer", "Offer"]];
const daysAgo = iso => { const d = Math.floor((Date.now() - new Date(iso)) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
function card(r) {
  const j = r.jobs || {}, t = tracked[r.job_url] || {}, st = tracking[r.job_url];
  const when = st === "saved" ? (t.updated_at ? `Saved ${daysAgo(t.updated_at)}` : "") : t.applied_at ? `Applied ${daysAgo(t.applied_at)}` : "";
  return `<article class="card">
    <h3><a href="${esc(r.job_url)}" target="_blank" rel="noopener">${esc(j.title)}</a></h3>
    <div class="where"><strong>${esc(j.company)}</strong>${j.location ? `<span>${esc(j.location)}</span>` : ""}</div>
    ${when || !j.open ? `<div class="when">${esc(when)}${!j.open ? `${when ? " · " : ""}Posting closed` : ""}</div>` : ""}
    ${noteLine(r.job_url)}
    <div class="jact">${trackSelect(r.job_url, j.title)}${noteBtn(r.job_url, j.title)}</div>
  </article>`;
}
function board(shown) {
  const by = st => shown.filter(r => tracking[r.job_url] === st).sort((a, b) => String(tracked[b.job_url]?.updated_at || "").localeCompare(String(tracked[a.job_url]?.updated_at || "")));
  const cols = COLS.map(([st, label]) => { const cs = by(st);
    return `<section class="col c-${st}" aria-label="${label}"><h2>${label}<span>${cs.length}</span></h2>${cs.map(card).join("") || `<p class="colempty">${{ saved: "Jobs you save show up here.", applied: "Move a job here when you apply.", interviewing: "Jobs you're interviewing for.", offer: "Offers land here." }[st]}</p>`}</section>`; }).join("");
  const done = ["hired", "rejected"].flatMap(by);
  return `<div class="board">${cols}</div>` + (done.length ? `<details class="closed"><summary>Hired and rejected <span>${done.length}</span></summary><div class="closedlist">${done.map(card).join("")}</div></details>` : "");
}

// ---------- Dot's follow-up nudge and the weekly progress line ----------
// Job details for everything tracked, also for jobs that aren't in today's matches.
async function loadTrackedJobs() {
  const urls = Object.keys(tracking).filter(u => tracking[u] && tracking[u] !== "not_relevant");
  const missing = urls.filter(u => !trackedJobs[u]);
  if (missing.length) {
    const { data } = await sb.from("jobs").select("url,title,company,location,mode,open,first_seen").in("url", missing);
    (data || []).forEach(j => trackedJobs[j.url] = j);
  }
  return urls.map(u => trackedJobs[u]).filter(Boolean);
}
const snoozeKey = url => "sorted-nudge:" + url;
const snoozed = url => { try { return Number(localStorage.getItem(snoozeKey(url)) || 0) > Date.now(); } catch { return false; } };
function drawNudge() {
  const due = Object.keys(tracking).filter(u => tracking[u] === "applied" && tracked[u]?.applied_at && Date.now() - new Date(tracked[u].applied_at) >= 7 * 864e5 && !snoozed(u) && trackedJobs[u])
    .sort((a, b) => String(tracked[a].applied_at).localeCompare(String(tracked[b].applied_at)));
  const box = $("nudge");
  if (!due.length) { box.hidden = true; box.innerHTML = ""; return; }
  const u = due[0], j = trackedJobs[u], more = due.length - 1;
  box.hidden = false;
  box.innerHTML = `<span class="dot" data-mood="wink" data-size="56"></span>
    <div class="nmain"><p><b>You applied to ${esc(j.title)} at ${esc(j.company)} ${daysAgo(tracked[u].applied_at)}.</b> No news yet? A short, friendly follow-up often gets a reply.</p>
    <div class="row"><a class="btn" href="${esc(u)}" target="_blank" rel="noopener">Open the job</a><button type="button" data-nudge="interviewing">I got an interview</button><button type="button" class="link" data-nudge="snooze">Remind me next week</button>${more ? `<span class="muted">${more} more waiting to hear back</span>` : ""}</div></div>`;
  box.dataset.url = u;
}
$("nudge").addEventListener("click", async e => {
  const b = e.target.closest("[data-nudge]"); if (!b) return;
  const url = $("nudge").dataset.url;
  if (b.dataset.nudge === "snooze") { try { localStorage.setItem(snoozeKey(url), String(Date.now() + 7 * 864e5)); } catch {} drawNudge(); return; }
  const now = new Date().toISOString();
  const { error } = await sb.from("tracking").upsert({ user_id: user.id, job_url: url, status: "interviewing", updated_at: now, applied_at: tracked[url].applied_at });
  if (error) return;
  tracking[url] = "interviewing"; tracked[url].updated_at = now; writeCache();
  drawNudge(); drawWeek(); if (tab === "tracked") renderList(null, true); else { const r = rows.find(x => x.job_url === url); if (r) r.f.status = STATUS_LABEL.interviewing; drawList(true); }
});
function drawWeek() {
  const day = 864e5, start = new Date(); start.setHours(0, 0, 0, 0);
  const applied = Object.keys(tracked).filter(u => APPLIED_UP.includes(tracking[u]) && tracked[u].applied_at).map(u => new Date(tracked[u].applied_at));
  const n = applied.filter(d => d > start - 6 * day).length;
  const interviews = Object.values(tracking).filter(st => st === "interviewing").length;
  const days = Array.from({ length: 7 }, (_, i) => { const d0 = +start - (6 - i) * day; const c = applied.filter(d => d >= d0 && d < d0 + day).length;
    return `<i class="${c ? "on" : ""}" title="${new Date(d0).toLocaleDateString(undefined, { weekday: "long" })}: ${c} applied"></i>`; }).join("");
  $("week").hidden = !Object.keys(tracking).length && !n;
  $("week").innerHTML = `<span class="wdays" aria-hidden="true">${days}</span><span>${n
    ? `You applied to <b>${n} ${n === 1 ? "job" : "jobs"}</b> this week${interviews ? `, and ${interviews} ${interviews === 1 ? "is" : "are"} at interview` : ""}.`
    : "No applications yet this week. When you apply, mark the job <b>Applied</b> and it counts here."}</span>`;
}

function clearFilters() { filters = Object.assign(blankFilters(), { sort: filters.sort }); keepFilters(); drawList(); }
let qTimer;
$("f_q").addEventListener("input", e => { clearTimeout(qTimer); qTimer = setTimeout(() => { filters.q = e.target.value.trim(); keepFilters(); drawList(); }, 150); });
$("f_posted").onchange = e => { filters.posted = e.target.value; keepFilters(); drawList(); };
$("f_min").onchange = e => { filters.min = e.target.value; keepFilters(); drawList(); };
$("f_sort").onchange = e => { filters.sort = e.target.value; keepFilters(); drawList(); };
$("f_clear").onclick = clearFilters;
$("list").addEventListener("click", e => { if (e.target.closest("[data-clear]")) clearFilters(); });
$("fbar").addEventListener("change", e => {
  const box = e.target.closest(".fdrop"); if (!box || e.target.type !== "checkbox") return;
  const k = box.dataset.key, v = e.target.value;
  filters[k] = e.target.checked ? [...new Set([...filters[k], v])] : filters[k].filter(x => x !== v);
  keepFilters(); drawList(); box.open = true;
});
$("fbar").addEventListener("click", e => { const b = e.target.closest(".fnone"); if (b) { const d = b.closest(".fdrop"); filters[d.dataset.key] = []; keepFilters(); drawList(); d.open = true; } });
$("fbar").addEventListener("input", e => {
  if (!e.target.classList.contains("ffind")) return;
  const q = e.target.value.toLowerCase();
  e.target.closest(".fpanel").querySelectorAll(".fopt").forEach(o => o.hidden = !o.dataset.v.includes(q));
});
// One dropdown open at a time; a click elsewhere or Escape closes it.
document.addEventListener("toggle", e => { if (e.target.matches?.(".fdrop") && e.target.open) document.querySelectorAll(".fdrop[open]").forEach(d => d !== e.target && (d.open = false)); }, true);
document.addEventListener("click", e => { if (!e.target.closest(".fdrop")) document.querySelectorAll(".fdrop[open]").forEach(d => d.open = false); });
document.addEventListener("keydown", e => { if (e.key === "Escape") document.querySelectorAll(".fdrop[open]").forEach(d => { d.open = false; d.querySelector("summary").focus(); }); });

$("list").onchange = async e => {
  const s = e.target.closest("select[data-url]"); if (!s) return;
  const url = s.dataset.url, status = s.value, now = new Date().toISOString();
  // The applied date is set the first time a job reaches Applied (or later), and kept after that.
  const applied_at = tracked[url]?.applied_at || (APPLIED_UP.includes(status) ? now : null);
  if (status) {
    let { error } = await sb.from("tracking").upsert({ user_id: user.id, job_url: url, status, updated_at: now, applied_at });
    if (error) await sb.from("tracking").upsert({ user_id: user.id, job_url: url, status, updated_at: now });
  } else await sb.from("tracking").delete().eq("user_id", user.id).eq("job_url", url);
  tracking[url] = status;
  if (status) tracked[url] = { updated_at: now, applied_at }; else delete tracked[url];
  writeCache(); drawWeek(); loadTrackedJobs().then(drawNudge);
  if (status === "not_relevant") { if (tab === "new") { setMatchRows(); drawList(true); } else renderList(null, true); return; }
  const r = rows.find(x => x.job_url === url); if (r) r.f.status = STATUS_LABEL[status || ""];
  if (tab === "tracked") { drawList(true); $("list").querySelector(`select[data-url="${CSS.escape(url)}"]`)?.focus(); return; }
  s.classList.toggle("set", !!status);
  drawFilters();
};
$("list").addEventListener("click", e => {
  const b = e.target.closest("[data-note]"); if (b) openNote(b.dataset.note, b);
});
$("resetForm").onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $("newpw").value });
  say("resetMsg", error ? error.message : "Password saved.", !!error);
  if (!error) setTimeout(() => {
    if (user && !(profile.titles || []).length) { location.href = "start.html"; return; } // new account: pick jobs next
    $("reset").hidden = true; if (user) $("appView").hidden = false;
  }, 1000);
};
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; renderList(); });

if (!sb) notReady($("main"));
else {
  loadSettings().then(s => { if (!user) { settings = s; showAuth(); } });
  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY" || (fromInvite && session && $("reset").dataset.done !== "1")) {
      $("reset").dataset.done = "1"; $("reset").hidden = false;
      if (fromInvite) { $("resetTitle").textContent = "Choose your password"; $("resetSub").textContent = "You'll use it with your email to sign in. At least 8 characters."; }
    }
    if (session?.user && session.user.id !== user?.id) {
      user = session.user; $("auth").hidden = true; $("appView").hidden = !$("reset").hidden;
      appNav("matches");
      if (MODES.includes(location.hash.replace("#", ""))) history.replaceState(null, "", location.pathname);
      loadAll();
    } else if (!session) { user = null; clearCaches(); showAuth(); }
  });
}
}
