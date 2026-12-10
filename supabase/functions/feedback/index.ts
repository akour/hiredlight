// One-click thumbs from a match email ("Good match" / "Not a match"). The link carries the user id, the job link,
// the vote (1 or -1) and an HMAC over all three, made with UNSUBSCRIBE_SECRET (or the service key when unset),
// so nobody can vote for someone else. A vote is one row per person per job; voting again changes it.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))), b => b.toString(16).padStart(2, "0")).join("");
}

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Sorted</title></head>
<body style="margin:0;background:#f4f4f5;font:16px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#09090b">
<div style="max-width:480px;margin:72px auto;padding:28px;background:#fff;border:1px solid #e4e4e7;border-radius:14px">
<h1 style="margin:0 0 8px;font-size:22px;letter-spacing:-.3px">${title}</h1><p style="margin:0;color:#3f3f46">${body}</p>
<p style="margin:18px 0 0"><a href="https://sort3d.space/app.html" style="color:#c2410c">Open Sorted</a></p></div></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}

Deno.serve(async req => {
  const url = new URL(req.url);
  const u = url.searchParams.get("u") ?? "", j = url.searchParams.get("j") ?? "", v = url.searchParams.get("v") ?? "", t = url.searchParams.get("t") ?? "";
  const vote = v === "1" ? 1 : v === "-1" ? -1 : 0;
  const secret = Deno.env.get("UNSUBSCRIBE_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!secret || !/^[0-9a-f-]{36}$/.test(u) || !j || !vote || (await hmacHex(secret, `${u}|${j}|${v}`)) !== t)
    return page("This link doesn't work", "The link may be out of date. Open Sorted to vote on your matches.", 400);

  const sk = Deno.env.get("SUPABASE_SECRET_KEYS"); const key = sk ? JSON.parse(sk).default : (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
  const headers: Record<string, string> = { apikey: key, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" };
  if (!key.startsWith("sb_secret_")) headers.authorization = `Bearer ${key}`;
  const r = await fetch(`${SUPABASE_URL}/rest/v1/match_feedback?on_conflict=user_id,job_url`, { method: "POST", headers,
    body: JSON.stringify({ user_id: u, job_url: j, vote }) });
  if (!r.ok) return page("Couldn't save that", "Something went wrong. Try again in a minute.", 500);
  return page("Thanks, noted", "Your vote is saved. You can change it any time on Sorted.");
});
