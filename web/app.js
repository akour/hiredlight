{
const STATUSES = [["", "Track…"], ["saved", "Saved"], ["applied", "Applied"], ["interviewing", "Interviewing"], ["offer", "Offer"], ["hired", "Hired"], ["rejected", "Rejected"], ["not_relevant", "Not relevant"]];
let user = null, settings = {}, profile = {}, tracking = {}, tab = "new", signup = location.hash === "#signup";
// An invite link signs the person in without a password: ask them to choose one first.
const fromInvite = /type=invite/.test(location.hash);
const LEVELS = { entry: "entry", mid: "mid", senior: "senior", lead: "lead", director: "director" };
const say = (id, text, bad) => { $(id).textContent = text || ""; $(id).classList.toggle("err", !!bad); };

for (let h = 0; h < 24; h++) $("email_hour").insertAdjacentHTML("beforeend", `<option value="${h}">${String(h).padStart(2, "0")}:00</option>`);

function showAuth() {
  $("auth").hidden = false; $("appView").hidden = true;
  const carried = takePicksFromSignup();
  $("authTitle").textContent = signup ? "Create your account" : "Sign in";
  $("authSub").textContent = signup ? "One minute, then your first matches arrive with the next morning check." : "Welcome back.";
  $("authBtn").textContent = signup ? "Create account" : "Sign in";
  $("pw").autocomplete = signup ? "new-password" : "current-password";
  $("switch").textContent = signup ? "I already have an account" : "Create an account";
  $("forgot").hidden = signup;
  $("carry").hidden = !carried;
  if (carried) $("carry").innerHTML = `Your picks are saved: <b>${esc(carried.title.trim())}</b> jobs${carried.where?.trim() ? ` in <b>${esc(carried.where.trim())}</b>` : ""}${carried.level ? `, <b>${esc(carried.level)}</b> level` : ""}. ${signup ? "Create an account" : "Sign in"} to start.`;
  $("topnav").innerHTML = signup ? `<a class="btn" href="app.html" id="toSignin">Sign in</a>` : "";
  $("toSignin")?.addEventListener("click", e => { e.preventDefault(); signup = false; showAuth(); });
}

$("switch").onclick = () => { signup = !signup; showAuth(); };
$("google").onclick = () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
$("forgot").onclick = async () => {
  const email = $("email").value.trim(); if (!email) { say("authMsg", "Type your email first, then choose Forgot password.", true); return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  say("authMsg", error ? error.message : "Check your inbox for a reset link.", !!error);
};
$("authForm").onsubmit = async e => {
  e.preventDefault();
  const email = $("email").value.trim(), password = $("pw").value;
  const { error } = signup
    ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
    : await sb.auth.signInWithPassword({ email, password });
  say("authMsg", error ? error.message : signup ? "Check your inbox to confirm your email, then sign in." : "", !!error);
};

async function loadAll() {
  settings = await loadSettings();
  profile = (await sb.from("profiles").select("*").eq("user_id", user.id).single()).data || {};
  const sub = (await sb.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle()).data;
  tracking = Object.fromEntries(((await sb.from("tracking").select("job_url,status")).data || []).map(t => [t.job_url, t.status]));
  await applyCarriedPicks();
  fillPicks(); renderAccess(sub); await renderList();
}

// First sign-in after the home page: turn "Send me X jobs in Y at Z level" into the account's picks.
async function applyCarriedPicks() {
  const p = takePicksFromSignup();
  if (!p) return;
  clearPicksFromSignup();
  if (profile.titles?.length) return;
  const where = list(p.where), remote = where.some(w => /^remote$/i.test(w));
  const patch = { titles: list(p.title), locations: where.filter(w => !/^remote$/i.test(w)), remote_only: remote,
    seniority: LEVELS[p.level] || "", timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", updated_at: new Date().toISOString() };
  const { error } = await sb.from("profiles").update(patch).eq("user_id", user.id);
  if (!error) Object.assign(profile, patch);
}

function sentence() {
  const t = profile.titles || [];
  if (!t.length) return "Add the jobs you want and we'll start checking tomorrow morning.";
  const b = v => `<b>${esc(v)}</b>`;
  const where = profile.remote_only ? b("remote") + (profile.locations?.length ? " or " + profile.locations.map(b).join(", ") : "")
    : profile.locations?.length ? profile.locations.map(b).join(", ") : b("anywhere");
  const level = profile.seniority ? ` at ${b(profile.seniority)} level` : "";
  const by = { both: "by email and here", email: "by email", web: "here on the site" }[profile.alert_channel || "both"];
  return `New ${t.map(b).join(", ")} jobs in ${where}${level}, ${profile.emails_paused && by !== "here on the site" ? "here on the site (emails paused)" : by}.`;
}

function fillPicks() {
  $("sentence").innerHTML = sentence();
  $("picksBox").open = !(profile.titles || []).length;
  $("titles").value = (profile.titles || []).join(", ");
  $("locations").value = (profile.locations || []).join(", ");
  $("remote_only").checked = !!profile.remote_only;
  $("seniority").value = profile.seniority || "";
  $("include_words").value = (profile.include_words || []).join(", ");
  $("exclude_words").value = (profile.exclude_words || []).join(", ");
  $("alert_channel").value = profile.alert_channel || "both";
  $("email_hour").value = profile.email_hour ?? 8;
  $("emails_paused").checked = !!profile.emails_paused;
  $("resumeName").textContent = profile.resume_name ? `Uploaded: ${profile.resume_name}` : "No resume uploaded.";
}

function renderAccess(sub) {
  const created = new Date(profile.created_at || Date.now());
  const trialEnds = new Date(created.getTime() + Number(settings.trial_days || 0) * 864e5);
  let text, paid = sub && ["active", "on_trial"].includes(sub.status);
  if (paid) text = sub.status === "active" ? "You're on the full plan." : `You're on a trial until ${new Date(sub.trial_ends_at).toLocaleDateString()}.`;
  else if (settings.trial_enabled && !settings.trial_card_required && trialEnds > new Date()) text = `Free trial: full access until ${trialEnds.toLocaleDateString()}.`;
  else if (settings.free_tier_enabled) text = `Free plan: your top ${settings.free_tier_daily_matches} matches a day. Upgrade for all of them.`;
  else text = "Subscribe to start getting matches.";
  $("access").textContent = text + " New jobs are collected every morning.";
  $("billingBox").innerHTML = `<h2>Plan</h2><p class="muted" style="margin-top:0">${esc(pricingLines(settings).join(". "))}.</p>
    <div class="row">${sub?.provider_customer_id ? `<button type="button" id="portal">Manage billing</button>` : `<button type="button" class="acc" id="checkout">Upgrade, ${money(settings.price_monthly_usd)}/month</button>`}</div><p class="msg" id="billMsg"></p>`;
  const go = a => billing(a).catch(e => $("billMsg").textContent = e.message);
  $("checkout")?.addEventListener("click", () => go("checkout"));
  $("portal")?.addEventListener("click", () => go("portal"));
}

$("picks").onsubmit = async e => {
  e.preventDefault();
  const titles = list($("titles").value);
  if (!titles.length) { say("picksMsg", "Add at least one job title.", true); return; }
  const patch = { titles, locations: list($("locations").value), remote_only: $("remote_only").checked, seniority: $("seniority").value,
    include_words: list($("include_words").value), exclude_words: list($("exclude_words").value), alert_channel: $("alert_channel").value,
    email_hour: Number($("email_hour").value), emails_paused: $("emails_paused").checked,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", updated_at: new Date().toISOString() };
  const { error } = await sb.from("profiles").update(patch).eq("user_id", user.id);
  say("picksMsg", error ? error.message : "Saved. New matches arrive with the next morning check.", !!error);
  if (!error) { Object.assign(profile, patch); $("sentence").innerHTML = sentence(); }
};

$("resume").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 5 * 1024 * 1024) { $("resumeMsg").textContent = "That file is over 5 MB."; return; }
  if (!/\.(pdf|docx|txt)$/i.test(f.name)) { $("resumeMsg").textContent = "Use a PDF, DOCX or TXT file."; return; }
  const path = `${user.id}/resume.${f.name.split(".").pop().toLowerCase()}`;
  const { error } = await sb.storage.from("resumes").upload(path, f, { upsert: true, contentType: f.type || "text/plain" });
  if (error) { $("resumeMsg").textContent = error.message; return; }
  await sb.from("profiles").update({ resume_path: path, resume_name: f.name }).eq("user_id", user.id);
  $("resumeName").textContent = `Uploaded: ${f.name}`; $("resumeMsg").textContent = "Saved privately. Only you can open it.";
};

async function renderList() {
  document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("primary", b.dataset.tab === tab));
  let rows;
  if (tab === "new") {
    const { data } = await sb.from("matches").select("job_url,score,why,created_at,jobs(title,company,location,mode,open)").order("score", { ascending: false }).limit(300);
    rows = (data || []).filter(r => r.jobs?.open && tracking[r.job_url] !== "not_relevant");
  } else {
    const urls = Object.keys(tracking).filter(u => tracking[u] && tracking[u] !== "not_relevant");
    const { data } = urls.length ? await sb.from("jobs").select("url,title,company,location,mode,open").in("url", urls) : { data: [] };
    rows = (data || []).map(j => ({ job_url: j.url, jobs: j, why: j.open ? "" : "This posting has closed." }));
  }
  $("n").textContent = rows.length;
  $("nsub").textContent = tab === "new" ? "open jobs match your picks" : "jobs you're tracking";
  $("list").innerHTML = rows.length ? `<div class="jobs">${rows.map(r => `<article class="job"><div><h3><a href="${esc(r.job_url)}" target="_blank" rel="noopener">${esc(r.jobs?.title)}</a></h3>
    <div class="where"><strong>${esc(r.jobs?.company)}</strong>${r.jobs?.location ? `, ${esc(r.jobs.location)}` : ""}${r.jobs?.mode && r.jobs.mode !== "unknown" && !String(r.jobs.location || "").toLowerCase().includes(r.jobs.mode) ? ` (${esc(r.jobs.mode)})` : ""}</div></div>
    ${r.score != null ? `<div class="score">${r.score}%<small>match</small></div><div class="meter" aria-hidden="true"><i style="width:${Math.min(100, r.score)}%"></i></div>` : "<div></div>"}
    <div class="foot"><span class="why">${esc(r.why)}</span>
    <select data-url="${esc(r.job_url)}" aria-label="Track this job">${STATUSES.map(([v, l]) => `<option value="${v}" ${tracking[r.job_url] === v ? "selected" : ""}>${l}</option>`).join("")}</select></div></article>`).join("")}</div>`
    : `<div class="jobs empty">${tab === "new"
      ? (profile.titles?.length ? "<b>No matches yet</b>New jobs are collected every morning. If this stays empty for a few days, add more titles or places to your picks." : "<b>Tell us what you're looking for</b>Add your job titles under Your picks and save. Matches start with the next morning check.")
      : "<b>Nothing tracked yet</b>Use the Track menu on any match to save it or mark it applied."}</div>`;
}

$("list").onchange = async e => {
  const s = e.target.closest("select[data-url]"); if (!s) return;
  const url = s.dataset.url, status = s.value;
  if (status) await sb.from("tracking").upsert({ user_id: user.id, job_url: url, status, updated_at: new Date().toISOString() });
  else await sb.from("tracking").delete().eq("user_id", user.id).eq("job_url", url);
  tracking[url] = status;
  if (status === "not_relevant") renderList();
};
$("resetForm").onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.auth.updateUser({ password: $("newpw").value });
  say("resetMsg", error ? error.message : "Password saved.", !!error);
  if (!error) setTimeout(() => { $("reset").hidden = true; if (user) $("appView").hidden = false; }, 1200);
};
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; renderList(); });

if (!sb) notReady($("main"));
else {
  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY" || (fromInvite && session && $("reset").dataset.done !== "1")) {
      $("reset").dataset.done = "1"; $("reset").hidden = false;
      if (fromInvite) { $("resetTitle").textContent = "Choose your password"; $("resetSub").textContent = "You'll use it with your email to sign in. At least 8 characters."; }
    }
    if (session?.user && session.user.id !== user?.id) {
      user = session.user; $("auth").hidden = true; $("appView").hidden = !$("reset").hidden;
      $("topnav").innerHTML = `<span class="muted">${esc(user.email)}</span><button type="button" id="out">Sign out</button>`;
      $("out").onclick = () => sb.auth.signOut();
      loadAll();
    } else if (!session) { user = null; showAuth(); }
  });
}
}
