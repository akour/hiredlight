// Billing via Dodo Payments (merchant of record: handles global sales tax; works for sellers in Jordan).
// Routes: POST /billing/checkout (signed-in user) -> { url } to Dodo's hosted checkout
//         POST /billing/portal   (signed-in user) -> { url } to Dodo's customer portal
//         POST /billing/webhook  (Dodo notifications, Standard Webhooks signature) -> keeps public.subscriptions in sync
// The monthly price comes from the admin settings: checkout uses a Dodo product at that price, creating it the
// first time a price is used, so changing the price in the admin dashboard needs no work in Dodo.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SITE_URL = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
const LIVE = (Deno.env.get("DODO_ENV") ?? "live") !== "test";
const DODO_API = LIVE ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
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
async function dodo(path: string, init: RequestInit = {}) {
  const r = await fetch(`${DODO_API}${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${Deno.env.get("DODO_API_KEY")}` } });
  if (!r.ok) throw new Error(`dodo ${path} ${r.status}: ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
async function currentUser(req: Request) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", authorization: req.headers.get("authorization") ?? "" } });
  return r.ok ? r.json() : null;
}

// ---------- Standard Webhooks signature: base64(HMAC-SHA256(key, `${id}.${timestamp}.${body}`)), key = base64-decoded "whsec_…" ----------
function b64(bytes: ArrayBuffer) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
function safeEqual(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function verify(req: Request, body: string, secret: string) {
  const id = req.headers.get("webhook-id") ?? "", ts = req.headers.get("webhook-timestamp") ?? "", sigs = req.headers.get("webhook-signature") ?? "";
  if (!id || !ts || !sigs || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const raw = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mine = b64(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return sigs.split(" ").some(s => { const [v, sig] = s.split(","); return v === "v1" && !!sig && safeEqual(sig, mine); });
}

// ---------- the Dodo product for the current price ----------
let productCache: { cents: number; id: string } | null = null;
async function productFor(cents: number) {
  if (productCache?.cents === cents) return productCache.id;
  const list = await dodo(`/products?recurring=true&archived=false&page_size=100`);
  const items: any[] = list?.items ?? [];
  const hit = items.find(p => p?.metadata?.hiredlight === "full" && Number(p.price) === cents);
  let id = hit?.product_id;
  if (!id) {
    const made = await dodo("/products", { method: "POST", body: JSON.stringify({
      name: "Sorted Full", description: "Every job match, every day. Billed monthly, cancel anytime.", tax_category: "saas",
      price: { type: "recurring_price", price: cents, currency: "USD", discount: 0, purchasing_power_parity: false, tax_inclusive: false,
        payment_frequency_count: 1, payment_frequency_interval: "Month", subscription_period_count: 10, subscription_period_interval: "Year" },
      metadata: { hiredlight: "full" } }) });
    id = made?.product_id;
  }
  if (!id) throw new Error("no Dodo product");
  productCache = { cents, id };
  return id;
}

// Dodo status -> ours (paid statuses in the engine: active, on_trial, past_due).
const STATUS: Record<string, string> = { active: "active", past_due: "past_due", on_hold: "past_due", paused: "paused", cancelled: "cancelled", expired: "cancelled", failed: "cancelled" };

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const route = new URL(req.url).pathname.replace(/^.*\/billing/, "");
  try {
    if (route === "/webhook") {
      const body = await req.text();
      const secret = Deno.env.get("DODO_WEBHOOK_SECRET") ?? "";
      if (!secret || !(await verify(req, body, secret))) return json({ error: "bad signature" }, 401);
      const event = JSON.parse(body);
      if (!String(event.type ?? "").startsWith("subscription.")) return json({ received: true });
      const s = event.data ?? {};
      const status = STATUS[s.status];
      if (!status) return json({ received: true }); // pending: nothing to record yet
      // Dodo has no trial status: a trial reports "active". While the trial runs, record it as on_trial with its
      // end date (the first charge), so the Account page says when the trial ends and what comes next.
      const trialDays = Number(s.trial_period_days ?? 0);
      const trialEnd = trialDays > 0 && s.created_at ? new Date(new Date(s.created_at).getTime() + trialDays * 864e5) : null;
      const onTrial = status === "active" && trialEnd !== null && trialEnd > new Date();
      let userId = s.metadata?.user_id ? String(s.metadata.user_id) : "";
      if (!userId) userId = (await db(`subscriptions?provider_subscription_id=eq.${encodeURIComponent(s.subscription_id)}&select=user_id`))?.[0]?.user_id ?? "";
      if (!userId) return json({ error: "unlinked subscription" }, 422);
      await db("subscriptions?on_conflict=user_id", { method: "POST", headers: { prefer: "resolution=merge-duplicates" }, body: JSON.stringify({
        user_id: userId, provider_customer_id: s.customer?.customer_id ?? null, provider_subscription_id: s.subscription_id,
        status: onTrial ? "on_trial" : status,
        current_period_end: s.next_billing_date ?? null, trial_ends_at: onTrial ? (s.next_billing_date ?? trialEnd!.toISOString()) : null,
        test_mode: !LIVE, updated_at: new Date().toISOString() }) });
      return json({ received: true });
    }

    const user = await currentUser(req);
    if (!user?.id) return json({ error: "Please sign in again." }, 401);
    if (!Deno.env.get("DODO_API_KEY")) return json({ error: "Payments aren't switched on yet." }, 503);

    if (route === "/checkout") {
      const body = await req.json().catch(() => ({}));
      const code = String(body?.code ?? "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 40);
      const s = Object.fromEntries((await db("settings?select=key,value")).map((r: { key: string; value: unknown }) => [r.key, r.value]));
      const cents = Math.round(Number(s.price_monthly_usd ?? 9) * 100);
      const trialDays = s.trial_enabled && s.trial_card_required ? Number(s.trial_days) || 0 : 0;
      const profile = (await db(`profiles?user_id=eq.${user.id}&select=name`))?.[0];
      const session = await dodo("/checkouts", { method: "POST", body: JSON.stringify({
        product_cart: [{ product_id: await productFor(cents), quantity: 1 }],
        customer: { email: user.email, name: profile?.name || user.email.split("@")[0] },
        return_url: `${SITE_URL}/account.html?checkout=done#plan`,
        metadata: { user_id: user.id },
        feature_flags: { allow_discount_code: true },
        ...(code ? { discount_code: code } : {}), // a code typed on our Account page arrives already applied
        ...(trialDays ? { subscription_data: { trial_period_days: trialDays } } : {}) }) });
      if (!session?.checkout_url) return json({ error: "Checkout isn't available right now." }, 503);
      // (A bad code makes Dodo refuse the session; that surfaces below as an error the page can show.)
      return json({ url: session.checkout_url });
    }

    if (route === "/portal") {
      const customerId = (await db(`subscriptions?user_id=eq.${user.id}&select=provider_customer_id`))?.[0]?.provider_customer_id;
      if (!customerId) return json({ error: "No billing account yet." }, 404);
      const portal = await dodo(`/customers/${encodeURIComponent(customerId)}/customer-portal/session`, { method: "POST", body: JSON.stringify({ return_url: `${SITE_URL}/account.html#plan` }) });
      return json({ url: portal?.link });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    if (/discount/i.test(String(e))) return json({ error: "That code isn't valid. Check it and try again, or upgrade without a code." }, 400);
    return json({ error: "Billing is temporarily unavailable." }, 500);
  }
});
