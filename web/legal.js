// Shared footer with the legal links Paddle requires on every page.
document.addEventListener("DOMContentLoaded", () => {
  if (document.querySelector("footer")) return;
  const f = document.createElement("footer");
  f.style.cssText = "max-width:1180px;margin:0 auto;padding:24px max(5vw,16px) 40px;border-top:1px solid var(--line);font-size:14px;color:var(--mute);display:flex;flex-wrap:wrap;gap:8px 20px";
  f.innerHTML = '<span>© ' + new Date().getFullYear() + ' Hiredlight</span><a href="terms.html">Terms of service</a><a href="privacy.html">Privacy notice</a><a href="refunds.html">Refund policy</a><span>Contact: hired@sort3d.space</span>';
  document.body.appendChild(f);
});
