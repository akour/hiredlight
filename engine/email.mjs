// The morning email: matches the site's design (white card, one orange action), works in every mail app
// (tables + inline styles), and has a plain-text part. Pure function: easy to test and preview.
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clip = (s, n) => { s = String(s ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, s.lastIndexOf(" ", n - 1) > n * 0.6 ? s.lastIndexOf(" ", n - 1) : n - 1) + "…" : s; };
const cap1 = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

// Anti-spam law (CAN-SPAM) needs a postal address in every email.
export const POSTAL_ADDRESS = "Sorted, 21156 Sareeh, Irbid, Jordan";

// feedbackLink(jobUrl, vote) gives a signed one-click link for 1 (good match) or -1 (not a match).
export function buildEmail({ profile, pending, cap = 10, siteUrl, unsubUrl, first = false, sendHour, feedbackLink }) {
  const site = String(siteUrl || "").replace(/\/$/, "");
  // No reason, no slot: a match the scorer can't explain in words is never shown in an email.
  pending = pending.filter(m => String(m.why ?? "").trim());
  const n = pending.length, top = pending.slice(0, cap), more = n - top.length;
  const name = String(profile?.name || "").trim().split(/\s+/)[0];
  const picks = (profile?.titles || []).map(cap1).join(", ");
  const where = profile?.remote_only ? "Remote" : (profile?.locations || []).length ? profile.locations.join(", ") : "Anywhere";
  const jobs = n === 1 ? "job" : "jobs";
  // The greeting follows the real local send time (Fix 5); email_hour is only a fallback.
  const h = Number(sendHour ?? profile?.email_hour ?? 8);
  const hello = h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";

  // No new matches still gets a short email, so people know Sorted looked (Ahmed, Dec 16).
  const subject = !n ? "No new jobs for you today" : first ? `Your first Sorted matches: ${n} ${jobs}` : `${n} new ${jobs} for you today`;
  const lead = !n ? "No new jobs matched your picks today. Sorted will look again tomorrow."
    : first ? `Your first ${n} matching ${jobs} are in.${more > 0 ? ` Here are the best ${top.length}.` : ""}`
    : `${n} new ${jobs} match your picks today.${more > 0 ? ` Here are the best ${top.length}.` : ""}`;
  const preheader = top[0] ? `${clip(top[0].jobs?.title, 60)} at ${top[0].jobs?.company}${n > 1 ? ` and ${n - 1} more` : ""}` : lead;

  const row = m => {
    const j = m.jobs || {};
    const band = m.score >= 85 ? ["#fff1ea", "#c2410c"] : ["#f4f4f5", "#3f3f46"];
    return `<tr><td style="padding:14px 0;border-top:1px solid #e4e4e7">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="vertical-align:top">
          <a href="${esc(m.job_url)}" style="font:600 15px/1.35 ${FONT};color:#09090b;text-decoration:none">${esc(clip(j.title, 90))}</a>
          <div style="font:400 13px/1.5 ${FONT};color:#71717a;margin-top:2px"><span style="color:#3f3f46;font-weight:500">${esc(clip(j.company, 40))}</span>${j.location ? ` &nbsp;·&nbsp; ${esc(clip(j.location, 60))}` : ""}</div>
          <div style="font:400 13px/1.5 ${FONT};color:#52525b;margin-top:3px">${esc(cap1(clip(m.why, 140)))}</div>
          ${feedbackLink ? `<div style="font:500 12px/1.5 ${FONT};margin-top:4px"><a href="${esc(feedbackLink(m.job_url, 1))}" style="color:#3f3f46">Good match</a> &nbsp;·&nbsp; <a href="${esc(feedbackLink(m.job_url, -1))}" style="color:#3f3f46">Not a match</a></div>` : ""}
        </td>
        <td style="vertical-align:top;text-align:right;padding-left:12px;white-space:nowrap">
          <span style="display:inline-block;font:600 12px/1 ${FONT};padding:5px 8px;border-radius:99px;background:${band[0]};color:${band[1]}">${m.score}%</span>
        </td></tr></table></td></tr>`;
  };
  let list = "", splitDone = false;
  for (const m of top) {
    if (m.outside && !splitDone && top.some(x => !x.outside)) { splitDone = true; list += `<tr><td style="padding:14px 0 4px;border-top:1px solid #e4e4e7;font:500 12px ${FONT};color:#71717a">${(profile?.locations || []).length ? "Outside your places" : "Further from home"}</td></tr>`; }
    list += row(m);
  }

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
  <tr><td style="padding:0 4px 16px;font:600 16px ${FONT};color:#09090b">
    <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#ff5a1f;vertical-align:1px;margin-right:7px"></span>Sorted</td></tr>
  <tr><td style="background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;padding:28px 28px 8px">
    <h1 style="margin:0 0 6px;font:600 22px/1.25 ${FONT};color:#09090b;letter-spacing:-.3px">${hello}${name ? `, ${esc(name)}` : ""}</h1>
    <p style="margin:0 0 4px;font:400 15px/1.55 ${FONT};color:#3f3f46">${esc(lead)}</p>
    ${picks ? `<p style="margin:0 0 14px;font:400 13px/1.5 ${FONT};color:#71717a">Your picks: ${esc(clip(picks, 120))} &nbsp;·&nbsp; ${esc(clip(where, 60))}</p>` : ""}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list}</table>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 24px"><tr><td style="border-radius:8px;background:#ff5a1f">
      <a href="${esc(site)}/app.html" style="display:inline-block;padding:12px 20px;font:600 15px ${FONT};color:#ffffff;text-decoration:none">${more > 0 ? `See all ${n} matches` : "Open Sorted"}</a></td></tr></table>
  </td></tr>
  <tr><td style="padding:18px 8px 0;font:400 12px/1.6 ${FONT};color:#71717a;text-align:center">
    You're getting this because you set up job alerts on Sorted.<br>
    <a href="${esc(site)}/app.html" style="color:#3f3f46">Edit your picks</a> &nbsp;·&nbsp; <a href="${esc(site)}/account.html#alerts" style="color:#3f3f46">Change email time</a> &nbsp;·&nbsp; <a href="${esc(unsubUrl)}" style="color:#3f3f46">Unsubscribe</a><br>
    ${esc(POSTAL_ADDRESS)}
  </td></tr>
</table></td></tr></table></body></html>`;

  const text = [`${hello}${name ? `, ${name}` : ""}`, "", lead, picks ? `Your picks: ${picks} · ${where}` : "", "",
    ...top.flatMap(m => [`${clip(m.jobs?.title, 90)} (${m.score}%)`, `${m.jobs?.company}${m.jobs?.location ? ` · ${m.jobs.location}` : ""}`, cap1(clip(m.why, 140)), m.job_url,
      ...(feedbackLink ? [`Good match: ${feedbackLink(m.job_url, 1)}`, `Not a match: ${feedbackLink(m.job_url, -1)}`] : []), ""]),
    more > 0 ? `See all ${n} matches: ${site}/app.html` : `Open Sorted: ${site}/app.html`, "",
    `Change email time: ${site}/account.html#alerts`, `Unsubscribe: ${unsubUrl}`, "", POSTAL_ADDRESS].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");

  return { subject, html, text };
}
