{
const STATUSES = [["", "Track…"], ["saved", "Saved"], ["applied", "Applied"], ["interviewing", "Interviewing"], ["offer", "Offer"], ["hired", "Hired"], ["rejected", "Rejected"], ["not_relevant", "Not relevant"]];
let user = null, settings = {}, profile = {}, tracking = {}, tab = "new", signup = location.hash === "#signup";

for (let h = 0; h < 24; h++) $("email_hour").insertAdjacentHTML("beforeend", `<option value="${h}">${String(h).padStart(2, "0")}:00</option>`);

function showAuth() {
  $("auth").hidden = false; $("appView").hidden = true;
  $("authTitle").textContent = signup ? "Create your account" : "Sign in";
  $("authBtn").textContent = signup ? "Create account" : "Sign in";
  $("switch").textContent = signup ? "I have an account" : "Create an account";
  $("topnav").innerHTML = "";
}

$("switch").onclick = () => { signup = !signup; showAuth(); };
$("google").onclick = () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
$("forgot").onclick = async () => {
  const email = $("email").value.trim(); if (!email) { $("authMsg").textContent = "Type your email first."; return; }
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  $("authMsg").textContent = error ? error.message : "Check your inbox for a reset link.";
};
$("authForm").onsubmit = async e => {
  e.preventDefault();
  const email = $("email").value.trim(), password = $("pw").value;
  const { error } = signup
    ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } })
    : await sb.auth.signInWithPassword({ email, password });
  $("authMsg").textContent = error ? error.message : signup ? "Check your inbox to confirm your email, then sign in." : "";
};

async function loadAll() {
  settings = await loadSettings();
  profile = (await sb.from("profiles").select("*").eq("user_id", user.id).single()).data || {};
  const sub = (await sb.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle()).data;
  tracking = Object.fromEntries(((await sb.from("tracking").select("job_url,status")).data || []).map(t => [t.job_url, t.status]));
  fillPicks(); renderAccess(sub); await renderList();
}

function fillPicks() {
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
  $("billingBox").innerHTML = `<h2>Plan</h2><p class="muted">${esc(pricingLines(settings).join(". "))}.</p>
    <div class="row">${sub?.lemon_squeezy_subscription_id ? `<button type="button" id="portal">Manage billing</button>` : `<button type="button" class="acc" id="checkout">Upgrade, ${money(settings.price_monthly_usd)}/month</button>`}</div><p class="msg" id="billMsg"></p>`;
  const go = a => billing(a).catch(e => $("billMsg").textContent = e.message);
  $("checkout")?.addEventListener("click", () => go("checkout"));
  $("portal")?.addEventListener("click", () => go("portal"));
}

$("picks").onsubmit = async e => {
  e.preventDefault();
  const titles = list($("titles").value);
  if (!titles.length) { $("picksMsg").textContent = "Add at least one job title."; return; }
  const patch = { titles, locations: list($("locations").value), remote_only: $("remote_only").checked, seniority: $("seniority").value,
    include_words: list($("include_words").value), exclude_words: list($("exclude_words").value), alert_channel: $("alert_channel").value,
    email_hour: Number($("email_hour").value), emails_paused: $("emails_paused").checked,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", updated_at: new Date().toISOString() };
  const { error } = await sb.from("profiles").update(patch).eq("user_id", user.id);
  $("picksMsg").textContent = error ? error.message : "Saved. New matches arrive with the next daily check.";
  if (!error) Object.assign(profile, patch);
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
  $("list").innerHTML = rows.length ? rows.map(r => `<article class="job"><div><h3><a href="${esc(r.job_url)}" target="_blank" rel="noopener">${esc(r.jobs?.title)}</a></h3>
    <div class="muted">${esc(r.jobs?.company)} · ${esc(r.jobs?.location)} · ${esc(r.jobs?.mode)}</div></div>
    ${r.score != null ? `<div class="score">${r.score}<small>match</small></div><div class="scale" aria-hidden="true"><b></b><s style="width:${r.score}%"></s><u style="left:${r.score}%"></u></div>` : "<div></div>"}
    <div class="full row" style="justify-content:space-between"><span class="muted">${esc(r.why)}</span>
    <select data-url="${esc(r.job_url)}" aria-label="Track this job" style="width:auto">${STATUSES.map(([v, l]) => `<option value="${v}" ${tracking[r.job_url] === v ? "selected" : ""}>${l}</option>`).join("")}</select></div></article>`).join("")
    : `<div class="panel muted">${tab === "new" ? (profile.titles?.length ? "No matches yet. New jobs are collected every morning; widen your picks if this stays empty." : "Add your job titles on the left to start getting matches.") : "Nothing tracked yet. Use the Track menu on any match."}</div>`;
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
  $("resetMsg").textContent = error ? error.message : "Password changed.";
  if (!error) setTimeout(() => $("reset").hidden = true, 1500);
};
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; renderList(); });

if (!sb) notReady($("main"));
else {
  sb.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY") $("reset").hidden = false;
    if (session?.user && session.user.id !== user?.id) {
      user = session.user; $("auth").hidden = true; $("appView").hidden = false;
      $("topnav").innerHTML = `<span class="muted">${esc(user.email)}</span><button type="button" id="out">Sign out</button>`;
      $("out").onclick = () => sb.auth.signOut();
      loadAll();
    } else if (!session) { user = null; showAuth(); }
  });
}
}
