// Shared footer with the legal links Paddle requires on every page.
document.addEventListener("DOMContentLoaded", () => {
  if (document.querySelector("footer")) return;
  const f = document.createElement("footer");
  f.innerHTML = '<span>© ' + new Date().getFullYear() + ' Hiredlight</span><a href="terms.html">Terms of service</a><a href="privacy.html">Privacy notice</a><a href="refunds.html">Refund policy</a><span>Contact: hired@sort3d.space</span>';
  document.body.appendChild(f);
});
