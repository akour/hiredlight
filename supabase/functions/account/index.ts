// Account self-service. Route: POST /account/delete (signed-in user, body {"confirm":"DELETE"})
// Deletes the person's account and everything tied to it:
//   1. cancels a running Dodo subscription first, so nobody is billed after their account is gone
//      (if that fails, nothing is deleted and the person is asked to try again);
//   2. removes their resume file, if any;
//   3. deletes the auth user, which cascades to profiles, subscriptions, matches, tracking, notes and match feedback.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const LIVE = (Deno.env.get("DODO_ENV") ?? "live") !== "test";
const DODO_API = LIVE ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, apikey", "access-control-allow-methods": "POST, OPTIONS" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "content-type": "application/json" } });

function serviceKey() {
  const v = Deno.env.get("SUPABASE_SECRET_KEYS");
  return v ? JSON.parse(v).default as string : (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
}
function adminHeaders(extra: Record<string, string> = {}) {
  const key = serviceKey();
  const h: Record<string, string> = { apikey: key, "content-type": "application/json", ...extra };
  if (!key.startsWith("sb_secret_")) h.authorization = `Bearer ${key}`;
  return h;
}
async function db(path: string) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`db ${r.status}: ${await r.text()}`);
  return r.json();
}
async function currentUser(req: Request) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "", authorization: req.headers.get("authorization") ?? "" } });
  return r.ok ? r.json() : null;
}

const RUNNING = ["active", "on_trial", "past_due", "paused", "on_hold", "pending"];

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const route = new URL(req.url).pathname.split("/").pop();
  if (req.method !== "POST" || route !== "delete") return json({ error: "Not found" }, 404);
  const user = await currentUser(req);
  if (!user?.id) return json({ error: "Please sign in again, then try once more." }, 401);
  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== "DELETE") return json({ error: "Type DELETE to confirm." }, 400);
  const id = encodeURIComponent(user.id);

  try {
    const [admins, subs, profs] = await Promise.all([
      db(`admins?user_id=eq.${id}&select=user_id`),
      db(`subscriptions?user_id=eq.${id}&select=provider_subscription_id,status`),
      db(`profiles?user_id=eq.${id}&select=resume_path`)]);
    if (admins.length) return json({ error: "Admin accounts can't be deleted from this page." }, 403);

    const sub = subs[0];
    if (sub?.provider_subscription_id && RUNNING.includes(sub.status)) {
      const r = await fetch(`${DODO_API}/subscriptions/${encodeURIComponent(sub.provider_subscription_id)}`, {
        method: "PATCH", headers: { "content-type": "application/json", authorization: `Bearer ${Deno.env.get("DODO_API_KEY")}` },
        body: JSON.stringify({ status: "cancelled" }) });
      if (!r.ok) { console.error("dodo cancel", r.status, await r.text()); return json({ error: "We couldn't cancel your subscription, so nothing was deleted. Please try again in a minute." }, 502); }
    }

    const resume = profs[0]?.resume_path;
    if (resume) {
      const r = await fetch(`${SUPABASE_URL}/storage/v1/object/resumes`, { method: "DELETE", headers: adminHeaders(), body: JSON.stringify({ prefixes: [resume] }) });
      if (!r.ok) console.error("resume delete", r.status, await r.text());
    }

    const del = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: adminHeaders() });
    if (!del.ok) { console.error("user delete", del.status, await del.text()); return json({ error: "Something went wrong deleting your account. Please try again, or write to hired@sort3d.space." }, 500); }
    return json({ deleted: true });
  } catch (e) {
    console.error(e);
    return json({ error: "Something went wrong deleting your account. Please try again, or write to hired@sort3d.space." }, 500);
  }
});
