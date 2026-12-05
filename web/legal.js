// Shared footer for pages without their own: legal links and contact.
document.addEventListener("DOMContentLoaded", () => {
  if (document.querySelector("footer")) return;
  const f = document.createElement("footer");
  f.className = "mini";
  f.innerHTML = '<div class="fbot"><span>© ' + new Date().getFullYear() + ' Hiredlight</span><a href="terms.html">Terms of service</a><a href="privacy.html">Privacy notice</a><a href="refunds.html">Refund policy</a><a href="mailto:hired@sort3d.space">hired@sort3d.space</a></div>';
  document.body.appendChild(f);
});
