{
const STATUSES = [["", "Track…"], ["saved", "Saved"], ["applied", "Applied"], ["interviewing", "Interviewing"], ["offer", "Offer"], ["hired", "Hired"], ["rejected", "Rejected"], ["not_relevant", "Not relevant"]];
let user = null, settings = {}, profile = {}, tracking = {}, tab = "new";
// Picks were just set (Get started, first sign-in, or an edit): find matches right away.
let freshPicks = (() => { try { const v = sessionStorage.getItem("hl_fresh"); sessionStorage.removeItem("hl_fresh"); return v === "1"; } catch { return false; } })();
// An invite link signs the person in without a password: ask them to choose one first.
const fromInvite = /type=invite/.test(location.hash);
const LEVELS = { entry: "entry", mid: "mid", senior: "senior", lead: "lead", director: "director" };
const say = (el, text, bad) => { el = typeof el === "string" ? $(el) : el; el.textContent = text || ""; el.classList.toggle("err", !!bad); };

for (let h = 0; h < 24; h++) $("email_hour").insertAdjacentHTML("beforeend", `<option value="${h}">${String(h).padStart(2, "0")}:00</option>`);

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
  document.title = { signin: "Sign in", forgot: "Reset your password", sent: "Check your email" }[mode] + " · Hiredlight";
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

async function loadAll() {
  settings = await loadSettings();
  profile = (await sb.from("profiles").select("*").eq("user_id", user.id).single()).data || {};
  const sub = (await sb.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle()).data;
  tracking = Object.fromEntries(((await sb.from("tracking").select("job_url,status")).data || []).map(t => [t.job_url, t.status]));
  await applyCarriedPicks();
  if (!(profile.titles || []).length && $("reset").hidden) { location.replace("start.html"); return; } // no picks yet: set them up first
  fillPicks(); renderAccess(sub);
  if (freshPicks) { freshPicks = false; await findNow(true); return; }
  await renderList();
  // An account with picks but no matches yet (say, set up before this existed): look once now.
  if (tab === "new" && !$("list").querySelector(".job") && !once("hl_looked")) await findNow(false);
}
function once(key) { try { if (sessionStorage.getItem(key)) return true; sessionStorage.setItem(key, "1"); } catch {} return false; }

async function findNow(replace) {
  tab = "new";
  document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("primary", b.dataset.tab === "new"));
  $("n").textContent = "…"; $("nsub").textContent = "checking today's open jobs";
  $("list").innerHTML = `<div class="jobs empty searching" role="status"><span class="lamp" aria-hidden="true"></span><b>Finding your matches</b>Checking every open job we collected against your picks. This takes a few seconds.</div>`;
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
  if (!error) { Object.assign(profile, patch); $("sentence").innerHTML = sentence(); $("picksBox").open = false; await findNow(true); say("picksMsg", ""); }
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
      $("topnav").innerHTML = `<span class="muted">${esc(user.email)}</span><button type="button" id="out">Sign out</button>`;
      $("out").onclick = async () => { await sb.auth.signOut(); location.hash = "signin"; };
      if (MODES.includes(location.hash.replace("#", ""))) history.replaceState(null, "", location.pathname);
      loadAll();
    } else if (!session) { user = null; showAuth(); }
  });
}
}
