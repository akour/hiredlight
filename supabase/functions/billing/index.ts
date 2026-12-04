// Billing via Lemon Squeezy (free to start: they take a fee per sale, no monthly cost).
// Routes: POST /billing/checkout (signed-in user), POST /billing/portal (signed-in user), POST /billing/webhook (Lemon Squeezy).
// Price comes from the admin setting price_monthly_usd (sent as custom_price), so the dashboard controls it.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SITE_URL = (Deno.env.get("SITE_URL") ?? "").replace(/\/$/, "");
const cors = { "access-control-allow-origin": SITE_URL || "*", "access-control-allow-headers": "authorization, content-type, apikey", "access-control-allow-methods": "POST, OPTIONS" };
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
async function lemon(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.lemonsqueezy.com/v1/${path}`, { ...init, headers: { accept: "application/vnd.api+json", "content-type": "application/vnd.api+json", authorization: `Bearer ${Deno.env.get("LEMON_SQUEEZY_API_KEY")}` } });
  if (!r.ok) throw new Error(`lemon ${r.status}: ${await r.text()}`);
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

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const route = new URL(req.url).pathname.replace(/^.*\/billing/, "");
  try {
    if (route === "/webhook") {
      const body = await req.text();
      const secret = Deno.env.get("LEMON_SQUEEZY_WEBHOOK_SECRET") ?? "";
      if (!secret || !safeEqual(await hmacHex(secret, body), (req.headers.get("x-signature") ?? "").toLowerCase())) return json({ error: "bad signature" }, 401);
      const payload = JSON.parse(body);
      if (payload?.data?.type !== "subscriptions") return json({ received: true });
      const a = payload.data.attributes ?? {};
      const subId = String(payload.data.id ?? "");
      let userId = payload?.meta?.custom_data?.user_id ? String(payload.meta.custom_data.user_id) : "";
      if (!userId) userId = (await db(`subscriptions?lemon_squeezy_subscription_id=eq.${encodeURIComponent(subId)}&select=user_id`))?.[0]?.user_id ?? "";
      if (!userId) return json({ error: "unlinked subscription" }, 422);
      await db("subscriptions?on_conflict=user_id", { method: "POST", headers: { prefer: "resolution=merge-duplicates" }, body: JSON.stringify({
        user_id: userId, lemon_squeezy_customer_id: a.customer_id ? String(a.customer_id) : null, lemon_squeezy_subscription_id: subId,
        status: a.status ?? "none", current_period_end: a.renews_at ?? a.ends_at ?? null, trial_ends_at: a.trial_ends_at ?? null,
        test_mode: Boolean(a.test_mode), updated_at: new Date().toISOString() }) });
      return json({ received: true });
    }

    const user = await currentUser(req);
    if (!user?.id) return json({ error: "Please sign in again." }, 401);

    if (route === "/checkout") {
      const s = Object.fromEntries((await db("settings?select=key,value")).map((r: { key: string; value: unknown }) => [r.key, r.value]));
      const cents = Math.round(Number(s.price_monthly_usd ?? 9) * 100);
      const checkout = await lemon("checkouts", { method: "POST", body: JSON.stringify({ data: { type: "checkouts",
        attributes: {
          custom_price: cents,
          product_options: { redirect_url: `${SITE_URL}/app.html?checkout=success`, receipt_button_text: "Open Hiredlight", receipt_link_url: `${SITE_URL}/app.html` },
          checkout_options: { skip_trial: !(s.trial_enabled && s.trial_card_required) },
          checkout_data: { email: user.email, custom: { user_id: user.id } },
          test_mode: Deno.env.get("LEMON_SQUEEZY_TEST_MODE") === "true" },
        relationships: { store: { data: { type: "stores", id: Deno.env.get("LEMON_SQUEEZY_STORE_ID") } }, variant: { data: { type: "variants", id: Deno.env.get("LEMON_SQUEEZY_VARIANT_ID") } } } } }) });
      return json({ url: checkout.data.attributes.url });
    }

    if (route === "/portal") {
      const subId = (await db(`subscriptions?user_id=eq.${user.id}&select=lemon_squeezy_subscription_id`))?.[0]?.lemon_squeezy_subscription_id;
      if (!subId) return json({ error: "No billing account yet." }, 404);
      const sub = await lemon(`subscriptions/${encodeURIComponent(subId)}`);
      return json({ url: sub?.data?.attributes?.urls?.customer_portal });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: "Billing is temporarily unavailable." }, 500);
  }
});
