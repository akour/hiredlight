// Account: profile, plan and billing, match emails, resume (open/remove only), password, sign out.
{
let user = null, profile = {}, settings = {}, sub = null;
const note = (el, text, bad) => { el.textContent = text || ""; el.classList.toggle("err", !!bad); };
const formNote = f => f.querySelector(".msg");
for (let h = 0; h < 24; h++) $("email_hour").insertAdjacentHTML("beforeend", `<option value="${h}">${String(h).padStart(2, "0")}:00</option>`);

async function load() {
  const { data } = await sb.auth.getSession();
  user = data?.session?.user;
  if (!user) { location.replace("app.html#signin"); return; }
  [settings, { data: profile }, { data: sub }] = await Promise.all([
    loadSettings(),
    sb.from("profiles").select("*").eq("user_id", user.id).single(),
    sb.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle()
  ]);
  profile = profile || {};
  draw();
  $("main").hidden = false;
  // Back from Dodo's checkout: the webhook usually lands within seconds, so look again briefly.
  if (new URLSearchParams(location.search).get("checkout") === "done") {
    note($("billMsg"), "Thanks! Your payment went through. Your plan updates here in a few seconds.");
    for (let i = 0; i < 6 && sub?.status !== "active"; i++) {
      await new Promise(r => setTimeout(r, 2500));
      sub = (await sb.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle()).data;
    }
    draw();
    if (sub?.status === "active") note($("billMsg"), "You're on the full plan. Every match, every day.");
    history.replaceState(null, "", location.pathname + "#plan");
  }
  if (location.hash) document.querySelector(location.hash)?.scrollIntoView();
}

function draw() {
  const plan = planStatus(profile, sub, settings);
  appNav("account", plan);
  $("who").textContent = `Signed in as ${user.email}`;
  $("name").value = profile.name || "";
  $("email").value = user.email;

  $("planBadge").textContent = plan.badge; $("planBadge").className = `badge ${plan.key}`;
  $("planText").textContent = plan.text;
  // Paying people see what they have and when it renews, not the trial and free-plan pitch.
  const lines = plan.key === "full"
    ? ["Every match, every day", sub?.current_period_end ? `Renews on ${new Date(sub.current_period_end).toLocaleDateString()}` : "", "Change your card or cancel anytime under Manage billing"].filter(Boolean)
    : pricingLines(settings);
  $("planList").innerHTML = lines.map(l => `<li>${esc(l)}</li>`).join("");
  // Paying (or payment due): manage billing. Anyone else, including after a failed or cancelled payment: upgrade.
  const paying = ["active", "past_due", "paused"].includes(sub?.status);
  $("planActions").innerHTML = paying ? (sub?.provider_customer_id ? `<button type="button" id="portal">Manage billing</button>` : "")
    : `<button type="button" class="acc" id="checkout">Upgrade, ${money(settings.price_monthly_usd)}/month</button>
      <button type="button" class="link" id="codeToggle">Have a code?</button>
      <span id="codeBox" hidden style="display:inline-flex;gap:8px;align-items:center"><input type="text" id="promo" placeholder="Code" maxlength="40" style="width:150px;text-transform:uppercase" aria-label="Promo code"><button type="button" id="codeGo">Apply and upgrade</button></span>`;
  const go = a => billing(a).catch(e => note($("billMsg"), e.message, true));
  $("checkout")?.addEventListener("click", () => go("checkout"));
  $("codeToggle")?.addEventListener("click", () => { $("codeBox").hidden = false; $("codeToggle").hidden = true; $("promo").focus(); });
  $("codeGo")?.addEventListener("click", () => { const code = $("promo").value.trim(); if (!code) return $("promo").focus(); billing("checkout", { code }).catch(e => note($("billMsg"), e.message, true)); });
  $("portal")?.addEventListener("click", () => go("portal"));

  $("alert_channel").value = profile.alert_channel || "both";
  $("email_hour").value = profile.email_hour ?? 8;
  $("emails_paused").checked = !!profile.emails_paused;
  fillCountries($("country"), profile.country || guessCountry());
  fillZones($("tz"), $("country").value, profile.timezone || browserZone());
  updateZoneNote();
  const webOnly = $("alert_channel").value === "web";
  $("email_hour").disabled = webOnly; $("emails_paused").disabled = webOnly;

  // Resume uploads are paused (no feature uses them yet). The section only shows for someone who already uploaded one,
  // so they can open or remove it.
  const has = !!profile.resume_path;
  $("resumeSec").hidden = !has; $("resumeNav").hidden = !has;
  $("resumeName").textContent = has ? profile.resume_name || "Resume uploaded" : "";
  $("resumeOpen").hidden = !has; $("resumeRemove").hidden = !has;
}

$("alert_channel").onchange = () => { const web = $("alert_channel").value === "web"; $("email_hour").disabled = web; $("emails_paused").disabled = web; };
// Choosing a country sets its default time zone; the person can then pick a city within that country.
function updateZoneNote() {
  $("tzNote").textContent = `Emails arrive at ${String($("email_hour").value).padStart(2, "0")}:00 in ${zoneLabel($("tz").value)} time.`;
}
$("country").onchange = () => { fillZones($("tz"), $("country").value, null); updateZoneNote(); };
$("tz").onchange = updateZoneNote;
$("email_hour").addEventListener("change", updateZoneNote);

$("profileForm").onsubmit = async e => {
  e.preventDefault();
  const name = $("name").value.trim();
  const { error } = await sb.from("profiles").update({ name, updated_at: new Date().toISOString() }).eq("user_id", user.id);
  note(formNote(e.target), error ? error.message : "Saved.", !!error);
  if (!error) profile.name = name;
};

$("alertsForm").onsubmit = async e => {
  e.preventDefault();
  const patch = { alert_channel: $("alert_channel").value, email_hour: Number($("email_hour").value), emails_paused: $("emails_paused").checked,
    country: $("country").value || null, timezone: $("tz").value || browserZone(), updated_at: new Date().toISOString() };
  const { error } = await sb.from("profiles").update(patch).eq("user_id", user.id);
  note(formNote(e.target), error ? error.message : patch.alert_channel === "web" ? "Saved. Matches will show on the website only."
    : patch.emails_paused ? "Saved. Emails are paused." : `Saved. Emails arrive around ${String(patch.email_hour).padStart(2, "0")}:00 ${zoneLabel(patch.timezone)} time.`, !!error);
  if (!error) Object.assign(profile, patch);
};

$("resumeOpen").onclick = async () => {
  const { data, error } = await sb.storage.from("resumes").createSignedUrl(profile.resume_path, 60);
  if (error) return note($("resumeMsg"), error.message, true);
  window.open(data.signedUrl, "_blank", "noopener");
};
$("resumeRemove").onclick = async () => {
  if (!confirm("Remove your resume? This deletes the file.")) return;
  await sb.storage.from("resumes").remove([profile.resume_path]);
  const { error } = await sb.from("profiles").update({ resume_path: null, resume_name: null }).eq("user_id", user.id);
  if (error) return note($("resumeMsg"), error.message, true);
  Object.assign(profile, { resume_path: null, resume_name: null }); draw();
  note($("resumeMsg"), "Removed.");
};

document.querySelectorAll(".show").forEach(b => b.onclick = () => {
  const i = b.previousElementSibling, hid = i.type === "password";
  i.type = hid ? "text" : "password"; b.textContent = hid ? "Hide" : "Show";
});
$("pwForm").onsubmit = async e => {
  e.preventDefault();
  const pw = $("newpw").value;
  if (pw.length < 8) return note(formNote(e.target), "Use at least 8 characters.", true);
  const { error } = await sb.auth.updateUser({ password: pw });
  note(formNote(e.target), error ? error.message : "Password changed.", !!error);
  if (!error) $("newpw").value = "";
};

$("signout").onclick = async () => { try { Object.keys(localStorage).filter(k => k.startsWith("sorted-cache:")).forEach(k => localStorage.removeItem(k)); } catch {} await sb.auth.signOut(); location.href = "app.html#signin"; };

// ---------- Delete account ----------
$("deleteStart").onclick = () => { $("deleteStart").hidden = true; $("deleteForm").hidden = false; $("deleteConfirm").focus(); };
$("deleteCancel").onclick = () => { $("deleteForm").hidden = true; $("deleteStart").hidden = false; $("deleteConfirm").value = ""; $("deleteGo").disabled = true; $("deleteStart").focus(); };
$("deleteConfirm").oninput = () => { $("deleteGo").disabled = $("deleteConfirm").value.trim() !== "DELETE"; };
$("deleteForm").onsubmit = async e => {
  e.preventDefault();
  if ($("deleteConfirm").value.trim() !== "DELETE") return;
  $("deleteGo").disabled = true; note($("deleteMsg"), "Deleting your account…");
  try {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${CFG.SUPABASE_URL}/functions/v1/account/delete`, { method: "POST",
      headers: { authorization: `Bearer ${session?.access_token}`, apikey: CFG.SUPABASE_ANON_KEY, "content-type": "application/json" },
      body: JSON.stringify({ confirm: "DELETE" }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.deleted) throw new Error(j.error || "Something went wrong. Please try again.");
    try { Object.keys(localStorage).filter(k => k.startsWith("sorted-")).forEach(k => localStorage.removeItem(k)); } catch {}
    await sb.auth.signOut().catch(() => {});
    location.href = "index.html?deleted=1";
  } catch (err) { note($("deleteMsg"), err.message, true); $("deleteGo").disabled = false; }
};

if (!sb) notReady($("main"));
else load();
}
