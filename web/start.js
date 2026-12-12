// Get started: one question per screen, Typeform style. Signed out, the last step creates the account;
// signed in (an account with no picks yet), the last step saves the picks.
{
const TITLE_IDEAS = ["Machine learning engineer", "AI product manager", "Software engineer", "Product manager", "Data analyst", "Marketing manager", "Product designer", "Sales manager"];
const EXCLUDE_IDEAS = ["intern", "contract", "part-time", "unpaid", "commission only"];
const picks = Object.assign({ titles: [], locations: [], remote_only: false, seniority: null, exclude_words: [], alert_channel: null, email_hour: null, where: null }, takePicksFromSignup() || {});
// Role pages link here with ?title=..., so the first step starts with that job title.
const askedTitle = (new URLSearchParams(location.search).get("title") || "").trim().slice(0, 80);
if (askedTitle && !picks.titles.some(t => t.toLowerCase() === askedTitle.toLowerCase())) picks.titles.push(askedTitle);
if (picks.titles.length && picks.where == null) picks.where = picks.remote_only ? "remote" : picks.locations.length ? "places" : null;
let user = null, steps = [], i = 0;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const remember = () => savePicksForSignup(picks);

// ---------- chips (type, Enter adds, Backspace removes the last) ----------
function chips(box, input, key, sugg, ideas) {
  const draw = () => {
    box.querySelectorAll(".chip").forEach(c => c.remove());
    picks[key].forEach((v, n) => input.insertAdjacentHTML("beforebegin", `<span class="chip">${esc(v)}<button type="button" aria-label="Remove ${esc(v)}" data-n="${n}">×</button></span>`));
    if (sugg) sugg.innerHTML = ideas.filter(x => !picks[key].some(v => v.toLowerCase() === x.toLowerCase())).slice(0, 6)
      .map(x => `<button type="button" class="idea">+ ${esc(x)}</button>`).join("");
    remember();
  };
  const add = v => { v = v.trim().replace(/,$/, "").trim(); if (v && !picks[key].some(x => x.toLowerCase() === v.toLowerCase())) picks[key].push(v); input.value = ""; draw(); };
  input.addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === ",") && input.value.trim()) { e.preventDefault(); e.stopPropagation(); add(input.value); }
    else if (e.key === "Backspace" && !input.value && picks[key].length) { picks[key].pop(); draw(); }
  });
  input.addEventListener("blur", () => { if (input.value.trim()) add(input.value); });
  box.addEventListener("click", e => { const b = e.target.closest("[data-n]"); if (b) { picks[key].splice(Number(b.dataset.n), 1); draw(); input.focus(); } else input.focus(); });
  sugg?.addEventListener("click", e => { const b = e.target.closest(".idea"); if (b) { add(b.textContent.replace(/^\+\s*/, "")); input.focus(); } });
  draw();
  return () => { if (input.value.trim()) add(input.value); };
}
const flushTitles = chips($("titlesBox"), $("titlesIn"), "titles", $("titlesSugg"), TITLE_IDEAS);
const flushPlaces = chips($("placesBox"), $("placesIn"), "locations");
const flushExclude = chips($("excludeBox"), $("excludeIn"), "exclude_words", $("excludeSugg"), EXCLUDE_IDEAS);

// ---------- steps ----------
const section = name => document.querySelector(`.q[data-step="${name}"]`);
function plan() {
  // "Never show" words stay out of the first run to keep it short; they're under Edit picks.
  const s = ["titles", "where", "level", "channel"];
  if (picks.alert_channel !== "web") s.push("hour");
  s.push(user ? "save" : "account");
  return s;
}
function err(name, text) { const e = section(name).querySelector("[data-err]"); if (e) e.textContent = text || ""; }
function valid(name) {
  if (name === "titles") { flushTitles(); if (!picks.titles.length) return err(name, "Add at least one job title."), false; }
  if (name === "where") {
    if (picks.where === "places") { flushPlaces(); if (!picks.locations.length) return err(name, "Add at least one place, or choose Anywhere."), false; }
    if (picks.where == null) return err(name, "Choose one."), false;
  }
  if (name === "level" && picks.seniority == null) return false;
  if (name === "exclude") flushExclude();
  if (name === "channel" && !picks.alert_channel) return false;
  if (name === "hour" && picks.email_hour == null) return false;
  err(name, ""); return true;
}
function show(n, dir = 1) {
  steps = plan();
  i = Math.max(0, Math.min(n, steps.length - 1));
  document.querySelectorAll(".q").forEach(q => { q.classList.remove("on", "up", "down"); });
  const q = section(steps[i]);
  q.classList.add("on", reduce ? "" : dir > 0 ? "up" : "down");
  // Number the questions in the order they're shown.
  q.querySelector(".qn") && (q.querySelector(".qn").textContent = i + 1);
  $("bar").style.width = `${Math.round((i / (steps.length - 1)) * 100)}%`;
  $("stepof").textContent = steps[i] === "sent" ? "" : `${i + 1} of ${steps.length}`;
  $("prev").disabled = i === 0; $("next").disabled = i === steps.length - 1;
  if (steps[i] === "account" || steps[i] === "save") { const s = picksSentence(picks); $("summary").innerHTML = s; $("summary2").innerHTML = s; showPreview(); }
  const first = q.querySelector("input:not([hidden]), .opt.sel, .opt, .primary");
  setTimeout(() => first?.focus({ preventScroll: true }), reduce ? 0 : 250);
  history.replaceState(null, "", `#${steps[i]}`);
}
// Show the payoff before asking for an email: real open jobs that match, right now.
let previewKey = "";
async function showPreview() {
  const p = normalizePicks(picks); if (!p || !sb) return;
  const key = JSON.stringify([p.titles, p.locations, p.remote_only, p.seniority, p.exclude_words]);
  if (key === previewKey) return; previewKey = key;
  const boxes = document.querySelectorAll("[data-preview]");
  boxes.forEach(b => b.innerHTML = `<p class="muted">Checking today's open jobs…</p>`);
  let html;
  try {
    const r = await previewMatches({ ...p, country: guessCountry() });
    if (key !== previewKey) return;
    html = r.total ? `<p class="pv-n"><b>${r.total}</b> open job${r.total === 1 ? "" : "s"} match right now. For example:</p>
      <ul class="pv-list">${r.sample.map(j => `<li><b>${esc(j.title)}</b><span>${esc(j.company)}${j.location ? `, ${esc(j.location)}` : ""}</span></li>`).join("")}</ul>`
      : `<p class="muted">No open jobs match these picks today. New jobs arrive every morning, and adding more titles or places finds more.</p>`;
  } catch { html = ""; previewKey = ""; }
  boxes.forEach(b => b.innerHTML = html);
}

const next = () => { if (valid(steps[i])) show(i + 1, 1); };
const prev = () => show(i - 1, -1);
$("next").onclick = next; $("prev").onclick = prev;
document.querySelectorAll("[data-ok]").forEach(b => b.onclick = next);
document.querySelectorAll("[data-skip]").forEach(b => b.onclick = () => { $("excludeIn").value = ""; show(i + 1, 1); });

// ---------- choice questions ----------
const choice = { where: "where", level: "seniority", channel: "alert_channel", hour: "email_hour" };
function mark(name) {
  const key = choice[name], val = picks[key];
  section(name).querySelectorAll(".opt").forEach(o => o.classList.toggle("sel", val != null && String(val) === o.dataset.val));
  if (name === "where") $("placesWrap").hidden = picks.where !== "places";
}
Object.keys(choice).forEach(name => {
  section(name).querySelectorAll(".opt").forEach(o => o.onclick = () => {
    const key = choice[name];
    picks[key] = key === "email_hour" ? Number(o.dataset.val) : o.dataset.val;
    if (name === "where") { picks.remote_only = picks.where === "remote"; if (picks.where !== "places") picks.locations = []; }
    mark(name); remember(); err(name, "");
    if (name === "where" && picks.where === "places") { $("placesIn").focus(); return; }
    setTimeout(() => show(i + 1, 1), reduce ? 0 : 280);
  });
  mark(name);
});
// Letters pick options; Enter means OK.
document.addEventListener("keydown", e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const q = section(steps[i]);
  const typing = e.target.matches("input, textarea");
  if (!typing && /^[a-f]$/i.test(e.key)) {
    const o = [...q.querySelectorAll(".opt")].find(x => x.querySelector("kbd")?.textContent.toLowerCase() === e.key.toLowerCase());
    if (o) { e.preventDefault(); o.click(); }
  } else if (e.key === "Enter" && !e.shiftKey && !e.target.closest("form") && !e.target.matches("button")) {
    if (["titles", "where", "exclude"].includes(steps[i])) { e.preventDefault(); next(); }
  }
});

// ---------- last step: create account, or save ----------
document.querySelectorAll(".show").forEach(b => b.onclick = () => {
  const inp = b.previousElementSibling, hid = inp.type === "password";
  inp.type = hid ? "text" : "password"; b.textContent = hid ? "Hide" : "Show";
});
const clean = () => { const p = normalizePicks(picks); return p && { titles: p.titles, locations: p.locations, remote_only: p.remote_only, seniority: p.seniority, exclude_words: p.exclude_words, alert_channel: p.alert_channel, email_hour: p.email_hour }; };
$("signup").onsubmit = async e => {
  e.preventDefault();
  const email = $("su_email").value.trim(), password = $("su_pw").value, msg = $("su_msg");
  const say = (t, bad) => { msg.textContent = t; msg.classList.toggle("err", !!bad); };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("Enter a valid email address.", true);
  if (password.length < 8) return say("Use a password with at least 8 characters.", true);
  if (!sb) return say("Sign-up isn't available right now. Try again in a minute.", true);
  $("su_btn").disabled = true; $("su_btn").textContent = "Creating account…";
  // The picks also travel with the account, so they apply even if the confirmation link is opened on another device.
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + "/app.html", data: { picks: clean() } } });
  $("su_btn").disabled = false; $("su_btn").textContent = "Create account";
  if (error) return say(/already/i.test(error.message) ? "There's already an account with this email. Sign in instead." : error.message, true);
  if (data?.user && !data.user.identities?.length) return say("There's already an account with this email. Sign in instead, or reset your password.", true);
  if (data?.session) { location.href = "app.html"; return; }
  $("sentText").innerHTML = `We sent a confirmation link to <b>${esc(email)}</b>. Open it to finish, and your first matches arrive with the next morning check.`;
  document.querySelectorAll(".q").forEach(q => q.classList.remove("on"));
  section("sent").classList.add("on"); $("bar").style.width = "100%"; $("stepof").textContent = ""; document.querySelector(".flownav").hidden = true;
};
$("saveBtn").onclick = async () => {
  const p = clean(); if (!p) return show(0, -1);
  $("saveBtn").disabled = true;
  const { error } = await sb.from("profiles").update({ ...p, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", updated_at: new Date().toISOString() }).eq("user_id", user.id);
  // Country from the browser's region, only when none is saved yet (never overwrites a choice on Account).
  if (!error && guessCountry()) await sb.from("profiles").update({ country: guessCountry() }).eq("user_id", user.id).is("country", null);
  $("saveBtn").disabled = false;
  if (error) { $("saveMsg").textContent = error.message; $("saveMsg").classList.add("err"); return; }
  clearPicksFromSignup();
  try { sessionStorage.setItem("hl_fresh", "1"); } catch {}
  location.href = "app.html";
};

// ---------- start ----------
try { $("tzNote").textContent = `Your local time (${Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ")}).`; } catch {}
(async () => {
  if (sb) { const { data } = await sb.auth.getSession(); user = data?.session?.user || null; }
  if (user) {
    // Signed in: start from what the account already has, if anything.
    const { data: prof } = await sb.from("profiles").select("*").eq("user_id", user.id).single();
    if (prof?.titles?.length && !takePicksFromSignup()) Object.assign(picks, { titles: prof.titles, locations: prof.locations || [], remote_only: prof.remote_only, seniority: prof.seniority || "",
      exclude_words: prof.exclude_words || [], alert_channel: prof.alert_channel || "both", email_hour: prof.email_hour ?? 8, where: prof.remote_only ? "remote" : prof.locations?.length ? "places" : "anywhere" });
    $("q7b").lastChild.textContent = prof?.titles?.length ? "Save your new picks?" : "All set. Save your picks?";
  }
  Object.keys(choice).forEach(mark);
  steps = plan();
  const want = steps.indexOf(location.hash.slice(1));
  // Answers typed on the home page skip their questions.
  const firstOpen = !picks.titles.length ? 0 : picks.where == null ? 1 : 2;
  show(want > 0 && picks.titles.length ? want : firstOpen, 1);
})();
}
