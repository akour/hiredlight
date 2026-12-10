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
  el.innerHTML = `<div class="panel"><h2>Almost there</h2><p class="muted">Sorted is not connected to its database yet. Add the Supabase URL and anon key to <code>web/config.js</code> (see README, step 2).</p></div>`;
}

function pricingLines(s) {
  const out = [];
  if (s.trial_enabled) out.push(`${s.trial_days}-day free trial${s.trial_card_required ? ", card needed" : ", no card needed"}`);
  if (s.free_tier_enabled) out.push(`Free forever: your top ${s.free_tier_daily_matches} matches a day`);
  out.push(`Full access ${money(s.price_monthly_usd)} a month, cancel anytime`);
  return out;
}

// Where the person stands: trial, free plan or full plan. Used by the header badge and the Account page.
function planStatus(profile, sub, s) {
  const now = new Date(), day = 864e5;
  const trialEnds = new Date(new Date(profile?.created_at || now).getTime() + Number(s.trial_days || 0) * day);
  if (sub?.status === "active") return { key: "full", badge: "Full plan", text: "You're on the full plan: every match, every day." };
  if (sub?.status === "past_due") return { key: "full", badge: "Payment due", text: "Your last payment didn't go through. Update your card to keep full access." };
  if (sub?.status === "on_trial" && sub.trial_ends_at) {
    const left = Math.max(0, Math.ceil((new Date(sub.trial_ends_at) - now) / day));
    const price = Number(s.price_monthly_usd ?? 9);
    return { key: "trial", badge: `Trial, ${left} day${left === 1 ? "" : "s"} left`, text: `You're on a free trial until ${new Date(sub.trial_ends_at).toLocaleDateString()}: every match, every day. Then the full plan starts at $${price} a month, unless you cancel first.` };
  }
  if (s.trial_enabled && !s.trial_card_required && trialEnds > now) {
    const left = Math.max(1, Math.ceil((trialEnds - now) / day));
    return { key: "trial", badge: `Trial, ${left} day${left === 1 ? "" : "s"} left`, text: `You're on a free trial until ${trialEnds.toLocaleDateString()}: every match, every day.` };
  }
  if (s.free_tier_enabled) return { key: "free", badge: "Free plan", text: `You're on the free plan: your top ${s.free_tier_daily_matches} matches a day.` };
  return { key: "none", badge: "No plan", text: "Subscribe to start getting matches." };
}

// Header for signed-in pages: Matches and Account, with the plan as a small badge.
function appNav(active, plan) {
  const nav = $("topnav"); if (!nav) return;
  nav.innerHTML = `<a href="app.html" class="navlink${active === "matches" ? " cur" : ""}"${active === "matches" ? ' aria-current="page"' : ""}>Matches</a>
    <a href="account.html" class="navlink${active === "account" ? " cur" : ""}"${active === "account" ? ' aria-current="page"' : ""}>Account${plan ? ` <span class="badge ${plan.key}">${esc(plan.badge)}</span>` : ""}</a>`;
}

// Picks chosen before signing in (the Get started flow, or the home page sentence) ride along to the account.
// Shape: { titles, locations, remote_only, seniority, exclude_words, alert_channel, email_hour, at }
function normalizePicks(p) {
  if (!p) return null;
  if (!Array.isArray(p.titles) && p.title) { // older home-page shape { title, where, level }
    const where = list(p.where);
    p = { titles: list(p.title), locations: where.filter(w => !/^remote$/i.test(w)), remote_only: where.some(w => /^remote$/i.test(w)), seniority: p.level || "", at: p.at };
  }
  const out = {
    titles: (p.titles || []).map(String).filter(Boolean).slice(0, 20),
    locations: (p.locations || []).map(String).filter(Boolean).slice(0, 20),
    remote_only: !!p.remote_only,
    seniority: ["entry", "mid", "senior", "lead", "director"].includes(p.seniority) ? p.seniority : "",
    exclude_words: (p.exclude_words || []).map(String).filter(Boolean).slice(0, 30),
    alert_channel: ["both", "email", "web"].includes(p.alert_channel) ? p.alert_channel : "both",
    email_hour: Number.isInteger(Number(p.email_hour)) && p.email_hour !== "" && p.email_hour != null ? Math.min(23, Math.max(0, Number(p.email_hour))) : 8,
    at: p.at || Date.now()
  };
  return out.titles.length ? out : null;
}
function savePicksForSignup(p) {
  try { localStorage.setItem("hl_picks", JSON.stringify({ ...p, at: Date.now() })); } catch {}
}
function takePicksFromSignup() {
  try {
    const p = JSON.parse(localStorage.getItem("hl_picks") || "null");
    if (!p || Date.now() - p.at > 14 * 864e5) return null;
    return normalizePicks(p);
  } catch { return null; }
}
function clearPicksFromSignup() { try { localStorage.removeItem("hl_picks"); } catch {} }
function picksSentence(p, bold = v => `<b>${esc(v)}</b>`) {
  if (!p?.titles?.length) return "";
  const where = p.remote_only ? "in " + bold("remote") + (p.locations?.length ? " or " + p.locations.map(bold).join(", ") : "")
    : p.locations?.length ? "in " + p.locations.map(bold).join(", ") : bold("anywhere");
  const level = p.seniority ? ` at ${bold(p.seniority)} level` : "";
  const by = { both: "by email and on the website", email: "by email", web: "on the website" }[p.alert_channel || "both"];
  return `New ${p.titles.map(bold).join(", ")} jobs ${where}${level}, ${by}.`;
}

// Score today's open jobs for the signed-in person right away (instead of waiting for the hourly run).
async function matchNow(replace = false) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${CFG.SUPABASE_URL}/functions/v1/match`, { method: "POST",
    headers: { authorization: `Bearer ${session?.access_token}`, apikey: CFG.SUPABASE_ANON_KEY, "content-type": "application/json" },
    body: JSON.stringify({ replace }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Couldn't look for matches right now.");
  return j;
}

// Before sign-up: how many open jobs match these picks right now, plus three examples.
async function previewMatches(p) {
  const r = await fetch(`${CFG.SUPABASE_URL}/functions/v1/match/preview`, { method: "POST",
    headers: { apikey: CFG.SUPABASE_ANON_KEY, authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ picks: p }) });
  if (!r.ok) throw new Error("preview failed");
  return r.json();
}

async function billing(action, extra = {}) {
  const { data: { session } } = await sb.auth.getSession();
  const r = await fetch(`${CFG.SUPABASE_URL}/functions/v1/billing/${action}`, { method: "POST",
    headers: { authorization: `Bearer ${session?.access_token}`, apikey: CFG.SUPABASE_ANON_KEY, "content-type": "application/json" }, body: JSON.stringify(extra) });
  const j = await r.json().catch(() => ({}));
  if (j.url) location.href = j.url; else throw new Error(j.error || "Billing is not set up yet.");
}

// Country for region-aware remote jobs (Fix 4). Options are the markets Sorted's jobs mostly come from;
// "Not set" means remote jobs are not filtered by region.
const COUNTRY_OPTIONS = ["US","CA","MX","BR","AR","GB","IE","DE","FR","NL","BE","ES","IT","PT","SE","NO","DK","FI","PL","AT","CH","CZ","RO","GR","UA","TR","JO","SA","AE","EG","LB","MA","DZ","TN","IQ","KW","QA","BH","OM","PS","IN","PK","BD","SG","MY","ID","PH","TH","VN","JP","KR","CN","HK","TW","AU","NZ","ZA","NG","KE","GH"];
const countryName = code => { try { return new Intl.DisplayNames(["en"], { type: "region" }).of(code); } catch { return code; } };
// The browser's region, e.g. "en-JO" -> "JO". Null when the browser gives none or it isn't in the list.
function guessCountry() { const m = /-([A-Za-z]{2})\b/.exec(navigator.language || ""); const c = m ? m[1].toUpperCase() : ""; return COUNTRY_OPTIONS.includes(c) ? c : null; }
function fillCountries(sel, value) {
  const sorted = [...COUNTRY_OPTIONS].sort((a, b) => countryName(a).localeCompare(countryName(b)));
  sel.innerHTML = '<option value="">Not set</option>' + sorted.map(c => `<option value="${c}">${esc(countryName(c))}</option>`).join("");
  sel.value = value || "";
}

// Time zones for each country. The first one is the default: choosing a country sets it, so emails arrive at the
// chosen email time there. Countries with more than one zone let the person pick the city (zone) they live in.
const COUNTRY_ZONES = {
  US: ["America/New_York","America/Chicago","America/Denver","America/Phoenix","America/Los_Angeles","America/Anchorage","Pacific/Honolulu"],
  CA: ["America/Toronto","America/Winnipeg","America/Edmonton","America/Vancouver","America/Halifax","America/St_Johns"],
  MX: ["America/Mexico_City","America/Cancun","America/Tijuana"],
  BR: ["America/Sao_Paulo","America/Fortaleza","America/Recife","America/Manaus","America/Rio_Branco"],
  AR: ["America/Argentina/Buenos_Aires"], GB: ["Europe/London"], IE: ["Europe/Dublin"], DE: ["Europe/Berlin"], FR: ["Europe/Paris"],
  NL: ["Europe/Amsterdam"], BE: ["Europe/Brussels"], ES: ["Europe/Madrid","Atlantic/Canary"], IT: ["Europe/Rome"],
  PT: ["Europe/Lisbon","Atlantic/Azores"], SE: ["Europe/Stockholm"], NO: ["Europe/Oslo"], DK: ["Europe/Copenhagen"],
  FI: ["Europe/Helsinki"], PL: ["Europe/Warsaw"], AT: ["Europe/Vienna"], CH: ["Europe/Zurich"], CZ: ["Europe/Prague"],
  RO: ["Europe/Bucharest"], GR: ["Europe/Athens"], UA: ["Europe/Kyiv"], TR: ["Europe/Istanbul"],
  JO: ["Asia/Amman"], SA: ["Asia/Riyadh"], AE: ["Asia/Dubai"], EG: ["Africa/Cairo"], LB: ["Asia/Beirut"],
  MA: ["Africa/Casablanca"], DZ: ["Africa/Algiers"], TN: ["Africa/Tunis"], IQ: ["Asia/Baghdad"], KW: ["Asia/Kuwait"],
  QA: ["Asia/Qatar"], BH: ["Asia/Bahrain"], OM: ["Asia/Muscat"], PS: ["Asia/Hebron","Asia/Gaza"],
  IN: ["Asia/Kolkata"], PK: ["Asia/Karachi"], BD: ["Asia/Dhaka"], SG: ["Asia/Singapore"], MY: ["Asia/Kuala_Lumpur"],
  ID: ["Asia/Jakarta","Asia/Makassar","Asia/Jayapura"], PH: ["Asia/Manila"], TH: ["Asia/Bangkok"], VN: ["Asia/Ho_Chi_Minh"],
  JP: ["Asia/Tokyo"], KR: ["Asia/Seoul"], CN: ["Asia/Shanghai","Asia/Urumqi"], HK: ["Asia/Hong_Kong"], TW: ["Asia/Taipei"],
  AU: ["Australia/Sydney","Australia/Melbourne","Australia/Brisbane","Australia/Adelaide","Australia/Darwin","Australia/Perth"],
  NZ: ["Pacific/Auckland"], ZA: ["Africa/Johannesburg"], NG: ["Africa/Lagos"], KE: ["Africa/Nairobi"], GH: ["Africa/Accra"],
};
const zoneLabel = z => z.split("/").pop().replace(/_/g, " ");
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
// Fills the time zone list for a country and selects `current`. A saved zone that isn't in the list stays visible.
function fillZones(sel, country, current) {
  const list = (COUNTRY_ZONES[country] || []).slice();
  const pick = current && (list.includes(current) || !country) ? current : list[0] || current || browserZone();
  if (pick && !list.includes(pick)) list.unshift(pick);
  sel.innerHTML = list.map(z => `<option value="${esc(z)}">${esc(zoneLabel(z))}</option>`).join("");
  sel.value = pick;
}
