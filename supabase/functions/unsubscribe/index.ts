// One-click unsubscribe from the link in every email. The link carries the user id and an HMAC
// made with UNSUBSCRIBE_SECRET, or the database service key when unset (same as the engine), so nobody can unsubscribe someone else.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, apikey, authorization", "access-control-allow-methods": "POST, OPTIONS" };

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))), b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const url = new URL(req.url);
  let u = url.searchParams.get("u") ?? "", t = url.searchParams.get("t") ?? "";
  if (req.method === "POST" && req.headers.get("content-type")?.includes("application/json")) {
    const b = await req.json().catch(() => ({})); u = b.u ?? u; t = b.t ?? t;
  }
  const v = Deno.env.get("SUPABASE_SECRET_KEYS"); const key = v ? JSON.parse(v).default : (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
  const secret = Deno.env.get("UNSUBSCRIBE_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!secret || !/^[0-9a-f-]{36}$/.test(u) || (await hmacHex(secret, u)) !== t) return new Response(JSON.stringify({ ok: false }), { status: 400, headers: cors });
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json", prefer: "return=minimal" };
  if (!key.startsWith("sb_secret_")) headers.authorization = `Bearer ${key}`;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/profiles?user_id=eq.${u}`, { method: "PATCH", headers, body: JSON.stringify({ emails_paused: true }) });
  return new Response(JSON.stringify({ ok: r.ok }), { status: r.ok ? 200 : 500, headers: { ...cors, "content-type": "application/json" } });
});
