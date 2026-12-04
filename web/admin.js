{
let rows = [];
const show = id => ["main", "mfa", "dash"].forEach(x => $(x).hidden = x !== id);
const fmt = v => typeof v === "boolean" ? (v ? "on" : "off") : typeof v === "object" ? JSON.stringify(v) : String(v).length > 40 ? String(v).slice(0, 40) + "…" : String(v);

async function start() {
  if (!sb) { notReady($("main")); return; }
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { $("main").innerHTML = `<div class="panel"><p>Sign in first, then come back.</p><a class="btn primary" href="app.html">Sign in</a></div>`; return; }
  const admin = (await sb.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle()).data;
  if (!admin) { $("main").innerHTML = `<div class="panel"><p>This account is not an admin. See README step 3 to add yourself.</p></div>`; return; }
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.currentLevel !== "aal2") return mfa();
  show("dash"); loadDash();
}

async function mfa() {
  show("mfa");
  const { data } = await sb.auth.mfa.listFactors();
  let factor = data?.totp?.find(f => f.status === "verified");
  if (!factor) {
    const { data: en, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Hiredlight admin " + Date.now() });
    if (error) { $("mfaText").textContent = error.message; return; }
    factor = en;
    $("mfaText").textContent = "Scan this with Google Authenticator, 1Password or similar, then type the code. You'll only do this once.";
    $("qr").innerHTML = `<img alt="Two-factor QR code" src="${esc(en.totp.qr_code)}" width="200" height="200" style="background:#fff;border-radius:8px">`;
  } else $("mfaText").textContent = "Type the code from your authenticator app.";
  $("mfaForm").onsubmit = async e => {
    e.preventDefault();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code: $("code").value.trim() });
    if (error) { $("mfaMsg").textContent = error.message; return; }
    show("dash"); loadDash();
  };
}

async function loadDash() {
  const [{ data: m }, { data: s }] = await Promise.all([sb.rpc("admin_metrics", { days: 30 }), sb.from("settings").select("key,value,description").order("key")]);
  rows = s || [];
  const tiles = [["Hires, last 30 days", m?.hires, 1], ["Hires, all time", m?.hires_all_time], ["Signups, 30 days", m?.signups], ["Users", m?.users], ["Paying", m?.paying], ["Paid trials", m?.paid_trials], ["Cancelled, 30 days", m?.cancelled], ["Applications, 30 days", m?.applications], ["Open jobs", m?.open_jobs], ["Emails today", m?.emails_today]];
  $("tiles").innerHTML = tiles.map(([k, v, l]) => `<div class="tile ${l ? "lead" : ""}"><span>${k}</span><b>${esc(v ?? 0)}</b></div>`).join("");
  const r = m?.last_run;
  $("lastRun").textContent = r ? `Last engine run (${r.kind}) finished ${new Date(r.finished_at).toLocaleString()}: ${r.refreshed ? `${r.jobs_found} jobs from ${r.sources_ok}/${r.companies} sources, ` : ""}${r.emails_sent ?? 0} emails sent${r.note ? ". " + r.note : ""}.` : "The engine hasn't run yet. Run it from GitHub Actions (README step 5).";
  renderSettings(); loadLog(); loadCompanies();
}

function renderSettings() {
  $("settings").innerHTML = rows.map(({ key, value, description }) => {
    if (typeof value === "boolean") return `<label class="chk"><input type="checkbox" data-k="${key}" ${value ? "checked" : ""}> ${esc(description || key)}</label>`;
    if (typeof value === "number") return `<label for="k_${key}">${esc(description || key)}</label><input type="number" id="k_${key}" data-k="${key}" value="${value}" step="any">`;
    if (Array.isArray(value)) return `<label for="k_${key}">${esc(description || key)} (comma separated)</label><input type="text" id="k_${key}" data-k="${key}" data-type="list" value="${esc(value.join(", "))}">`;
    if (value && typeof value === "object") return `<fieldset style="border:1px solid var(--line);border-radius:10px;margin:12px 0 0"><legend class="muted">${esc(description || key)}</legend>${Object.entries(value).map(([k, v]) => `<label class="chk"><input type="checkbox" data-k="${key}" data-sub="${esc(k)}" ${v ? "checked" : ""}> ${esc(k)}</label>`).join("")}</fieldset>`;
    return `<label for="k_${key}">${esc(description || key)}</label><textarea id="k_${key}" data-k="${key}">${esc(value)}</textarea>`;
  }).join("");
}

$("settings").onchange = async e => {
  const el = e.target.closest("[data-k]"); if (!el) return;
  const key = el.dataset.k, cur = rows.find(r => r.key === key).value;
  let value;
  if (el.dataset.sub) value = { ...cur, [el.dataset.sub]: el.checked };
  else if (el.type === "checkbox") value = el.checked;
  else if (el.type === "number") value = Number(el.value);
  else if (el.dataset.type === "list") value = list(el.value);
  else value = el.value;
  const { error } = await sb.from("settings").update({ value }).eq("key", key);
  $("setMsg").textContent = error ? `Not saved: ${error.message}` : `Saved: ${key}`;
  if (!error) { rows.find(r => r.key === key).value = value; loadLog(); }
};

async function loadLog() {
  const { data } = await sb.from("settings_log").select("*").order("id", { ascending: false }).limit(30);
  $("log").innerHTML = (data || []).length ? data.map(l => `<tr><td>${new Date(l.changed_at).toLocaleString()}</td><td><b>${esc(l.key)}</b><br><span class="muted">${esc(fmt(l.old_value))} → ${esc(fmt(l.new_value))}</span></td><td>${l.key.startsWith("user:") ? "" : `<button type="button" data-revert="${l.id}">Revert</button>`}</td></tr>`).join("") : `<tr><td class="muted">No changes yet.</td></tr>`;
  $("log").onclick = async e => {
    const id = e.target.dataset.revert; if (!id) return;
    const l = data.find(x => String(x.id) === id);
    const { error } = await sb.from("settings").update({ value: l.old_value }).eq("key", l.key);
    $("setMsg").textContent = error ? error.message : `Reverted ${l.key}`;
    if (!error) loadDash();
  };
}

$("userForm").onsubmit = async e => {
  e.preventDefault();
  const { data, error } = await sb.rpc("admin_find_users", { q: $("userQ").value.trim() });
  if (error) { $("userMsg").textContent = error.message; return; }
  $("users").innerHTML = data.length ? data.map(u => `<tr><td>${esc(u.email)}<br><span class="muted">${esc((u.titles || []).join(", "))}</span></td><td><span class="pill">${esc(u.status)}</span>${u.trial_ends_at ? `<br><span class="muted">until ${new Date(u.trial_ends_at).toLocaleDateString()}</span>` : ""}</td><td><button type="button" data-extend="${u.user_id}">+7 days</button></td></tr>`).join("") : `<tr><td class="muted">No users found.</td></tr>`;
};
$("users").onclick = async e => {
  const id = e.target.dataset.extend; if (!id) return;
  const { error } = await sb.rpc("admin_extend_trial", { target: id, extra_days: 7 });
  $("userMsg").textContent = error ? error.message : "Access extended by 7 days.";
  if (!error) $("userForm").requestSubmit();
};

async function loadCompanies() {
  const { data } = await sb.from("companies").select("*").order("name");
  $("companies").innerHTML = (data || []).map(c => `<tr><td>${esc(c.name)}<br><span class="muted">${esc(c.industry)}</span></td><td>${esc(c.source_type)}</td>
    <td>${c.last_run_at ? `<span class="${c.last_ok ? "ok" : "bad"}">${c.last_ok ? "OK" : "Failed"}</span>${c.last_error ? `<br><span class="muted">${esc(c.last_error)}</span>` : ""}` : `<span class="muted">Not yet</span>`}</td>
    <td>${c.last_jobs ?? ""}</td><td><input type="checkbox" data-co="${c.id}" ${c.active ? "checked" : ""} aria-label="Check ${esc(c.name)}"></td></tr>`).join("");
}
$("companies").onchange = async e => {
  const id = e.target.dataset.co; if (!id) return;
  await sb.from("companies").update({ active: e.target.checked }).eq("id", id);
};
$("coForm").onsubmit = async e => {
  e.preventDefault();
  const { error } = await sb.from("companies").insert({ name: $("coName").value.trim(), source_type: $("coType").value, source_url: $("coUrl").value.trim() });
  if (error) { alertMsg(error.message); return; }
  e.target.reset(); loadCompanies();
};
const alertMsg = t => { $("setMsg").textContent = t; };

start();
}
