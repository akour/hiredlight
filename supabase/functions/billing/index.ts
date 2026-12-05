// Billing via Paddle Billing (merchant of record: handles global sales tax; works for sellers in Jordan).
// Routes: GET  /billing/config   (public) -> { token, environment } for Paddle.js
//         POST /billing/checkout (signed-in user) -> { url } to Paddle checkout
//         POST /billing/portal   (signed-in user) -> { url } to Paddle's customer portal
//         POST /billing/webhook  (Paddle notifications) -> keeps public.subscriptions in sync
// Price, trial length and "card needed for trial" all come from the admin settings,
// sent to Paddle as a non-catalog price on one Paddle product.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SITE_URL = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
const PADDLE_API = Deno.env.get("PADDLE_ENV") === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
const cors = { "access-control-allow-origin": SITE_URL || "*", "access-control-allow-headers": "authorization, content-type, apikey", "access-control-allow-methods": "GET, POST, OPTIONS" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "content-type": "application/json" } });

let clientToken = "";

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
async function paddle(path: string, init: RequestInit = {}) {
  const r = await fetch(`${PADDLE_API}/${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${Deno.env.get("PADDLE_API_KEY")}` } });
  if (!r.ok) throw new Error(`paddle ${r.status}: ${await r.text()}`);
  return r.json();
}
async function currentUser(req: Request) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", authorization: req.headers.get("authorization") ?? "" } });
  return r.ok ? r.json() : null;
}
async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))), b => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

// Paddle-Signature: "ts=1671552777;h1=abc..." signed over `${ts}:${rawBody}`.
async function verifyPaddle(header: string, body: string, secret: string) {
  const parts = Object.fromEntries(header.split(";").map(p => p.split("=") as [string, string]));
  if (!parts.ts || !parts.h1 || Math.abs(Date.now() / 1000 - Number(parts.ts)) > 300) return false;
  return safeEqual(await hmacHex(secret, `${parts.ts}:${body}`), parts.h1);
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const route = new URL(req.url).pathname.replace(/^.*\/billing/, "");
  try {
    if (route === "/webhook") {
      const body = await req.text();
      const secret = Deno.env.get("PADDLE_WEBHOOK_SECRET") ?? "";
      if (!secret || !(await verifyPaddle(req.headers.get("paddle-signature") ?? "", body, secret))) return json({ error: "bad signature" }, 401);
      const event = JSON.parse(body);
      if (!String(event.event_type ?? "").startsWith("subscription.")) return json({ received: true });
      const s = event.data ?? {};
      let userId = s.custom_data?.user_id ? String(s.custom_data.user_id) : "";
      if (!userId) userId = (await db(`subscriptions?provider_subscription_id=eq.${encodeURIComponent(s.id)}&select=user_id`))?.[0]?.user_id ?? "";
      if (!userId) return json({ error: "unlinked subscription" }, 422);
      const status = s.status === "trialing" ? "on_trial" : s.status === "canceled" ? "cancelled" : s.status; // active, past_due, paused
      await db("subscriptions?on_conflict=user_id", { method: "POST", headers: { prefer: "resolution=merge-duplicates" }, body: JSON.stringify({
        user_id: userId, provider_customer_id: s.customer_id ?? null, provider_subscription_id: s.id, status,
        current_period_end: s.current_billing_period?.ends_at ?? s.next_billed_at ?? null,
        trial_ends_at: s.status === "trialing" ? (s.current_billing_period?.ends_at ?? null) : null,
        test_mode: PADDLE_API.includes("sandbox"), updated_at: new Date().toISOString() }) });
      return json({ received: true });
    }

    // Public: the Paddle client-side token for Paddle.js (meant to be public), fetched so nobody has to copy it.
    if (route === "/config") {
      if (!clientToken) {
        const list = await paddle("client-tokens?status=active");
        clientToken = list?.data?.[0]?.token ?? "";
      }
      return json({ token: clientToken, environment: PADDLE_API.includes("sandbox") ? "sandbox" : "production" });
    }

    const user = await currentUser(req);
    if (!user?.id) return json({ error: "Please sign in again." }, 401);

    if (route === "/checkout") {
      const s = Object.fromEntries((await db("settings?select=key,value")).map((r: { key: string; value: unknown }) => [r.key, r.value]));
      const cents = String(Math.round(Number(s.price_monthly_usd ?? 9) * 100));
      const trial = s.trial_enabled && s.trial_card_required && Number(s.trial_days) > 0 ? { interval: "day", frequency: Number(s.trial_days) } : null;
      const txn = await paddle("transactions", { method: "POST", body: JSON.stringify({
        items: [{ quantity: 1, price: {
          product_id: Deno.env.get("PADDLE_PRODUCT_ID"), description: "Hiredlight monthly", name: "Hiredlight",
          unit_price: { amount: cents, currency_code: "USD" }, billing_cycle: { interval: "month", frequency: 1 },
          ...(trial ? { trial_period: trial } : {}) } }],
        customer: undefined,
        custom_data: { user_id: user.id, email: user.email },
        checkout: { url: `${SITE_URL}/checkout.html` } }) });
      const url = txn?.data?.checkout?.url;
      if (!url) return json({ error: "Checkout is not configured in Paddle yet." }, 503);
      return json({ url });
    }

    if (route === "/portal") {
      const customerId = (await db(`subscriptions?user_id=eq.${user.id}&select=provider_customer_id`))?.[0]?.provider_customer_id;
      if (!customerId) return json({ error: "No billing account yet." }, 404);
      const session = await paddle(`customers/${encodeURIComponent(customerId)}/portal-sessions`, { method: "POST", body: "{}" });
      return json({ url: session?.data?.urls?.general?.overview });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "Billing is temporarily unavailable." }, 500);
  }
});
