// Shared helpers for every page.
const CFG = window.HIREDLIGHT || {};
const ready = Boolean(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
const sb = ready ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const list = v => String(v || "").split(",").map(x => x.trim()).filter(Boolean);
const money = v => "$" + Number(v || 0).toFixed(Number(v) % 1 ? 2 : 0);

async function loadSettings() {
  if (!sb) return {};
  const { data } = await sb.from("settings").select("key,value,description");
  return Object.fromEntries((data || []).map(r => [r.key, r.value]));
}

function notReady(el) {
  el.innerHTML = `<div class="panel"><h2>Almost there</h2><p class="muted">Hiredlight is not connected to its database yet. Add the Supabase URL and anon key to <code>web/config.js</code> (see README, step 2).</p></div>`;
}

function pricingLines(s) {
  const out = [];
  if (s.trial_enabled) out.push(`${s.trial_days}-day free trial${s.trial_card_required ? ", card needed" : ", no card needed"}`);
  if (s.free_tier_enabled) out.push(`Free forever: your top ${s.free_tier_daily_matches} matches a day`);
  out.push(`Full access ${money(s.price_monthly_usd)} a month, cancel anytime`);
  return out;
}

async function billing(action) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${CFG.SUPABASE_URL}/functions/v1/billing/${action}`, { method: "POST", headers: { authorization: `Bearer ${session?.access_token}`, apikey: CFG.SUPABASE_ANON_KEY } });
  const j = await r.json().catch(() => ({}));
  if (j.url) location.href = j.url; else throw new Error(j.error || "Billing is not set up yet.");
}
