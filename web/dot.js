/* Dot, the orange light: Hiredlight's mascot.
   Any element with class "dot" becomes Dot: <span class="dot" data-mood="lit" data-size="96"></span>
   Moods: calm (default), lit, search, wink, hmm, sleep. Dot's eyes follow the pointer,
   blink now and then, and Dot talks when tapped (add data-talk to make it a button). */
(() => {
  const NS = "http://www.w3.org/2000/svg";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const K = "#09090b", O = "#ff5a1f";

  const EYES = {
    open: `<g class="dot-pupils"><ellipse cx="87" cy="94" rx="5" ry="7" fill="${K}"/><ellipse cx="113" cy="94" rx="5" ry="7" fill="${K}"/></g>`,
    happy: `<path d="M81 97 Q87 88 93 97 M107 97 Q113 88 119 97" stroke="${K}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`,
    closed: `<path d="M81 94 Q87 100 93 94 M107 94 Q113 100 119 94" stroke="${K}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`,
    wink: `<g class="dot-pupils"><ellipse cx="87" cy="94" rx="5" ry="7" fill="${K}"/></g><path d="M107 97 Q113 88 119 97" stroke="${K}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`,
  };
  const MOUTH = {
    smile: `<path d="M89 111 Q100 120 111 111" stroke="${K}" stroke-width="4.5" fill="none" stroke-linecap="round"/>`,
    open: `<path d="M88 109 Q100 128 112 109 Z" fill="${K}"/>`,
    flat: `<path d="M93 114 H107" stroke="${K}" stroke-width="4.5" stroke-linecap="round"/>`,
    o: `<ellipse cx="100" cy="114" rx="4.5" ry="5.5" fill="${K}"/>`,
  };
  const star = (x, y, s) => `<path class="dot-spark" d="M${x} ${y - s}L${x + s * .3} ${y - s * .3}L${x + s} ${y}L${x + s * .3} ${y + s * .3}L${x} ${y + s}L${x - s * .3} ${y + s * .3}L${x - s} ${y}L${x - s * .3} ${y - s * .3}Z" fill="${O}"/>`;
  const MOODS = {
    calm: ["open", "smile", 1, ""],
    lit: ["happy", "open", 1.8, star(34, 54, 10) + star(168, 58, 8) + star(162, 150, 6)],
    search: ["open", "flat", 0.6, ""],
    wink: ["wink", "smile", 1.2, ""],
    hmm: ["open", "o", 0.35, ""],
    sleep: ["closed", "flat", 0.15, `<text class="dot-z" x="146" y="60" font-family="Geist,sans-serif" font-size="26" font-weight="700" fill="currentColor">z</text><text class="dot-z dot-z2" x="166" y="38" font-family="Geist,sans-serif" font-size="18" font-weight="700" fill="currentColor">z</text>`],
  };

  function draw(el) {
    const mood = MOODS[el.dataset.mood] ? el.dataset.mood : "calm";
    const [eyes, mouth, glow, extra] = MOODS[mood];
    const size = +el.dataset.size || 64;
    const small = size < 48;
    const vb = small ? "54 54 92 92" : "0 0 200 200";
    el.style.setProperty("--dot-size", size + "px");
    el.innerHTML = `<svg viewBox="${vb}" width="${size}" height="${size}" aria-hidden="true" focusable="false">
      ${small ? "" : `<g class="dot-glow" style="--g:${glow}"><circle cx="100" cy="100" r="80" fill="${O}" opacity="${(.10 * glow).toFixed(2)}"/><circle cx="100" cy="100" r="60" fill="${O}" opacity="${(.20 * glow).toFixed(2)}"/></g>`}
      <g class="dot-body"><circle cx="100" cy="100" r="42" fill="${O}" stroke="${K}" stroke-width="${small ? 6 : 4}"/>
      <g class="dot-eyes">${EYES[eyes]}</g>${MOUTH[mouth]}</g>${small ? "" : extra}</svg>`;
    el.dataset.drawn = mood;
  }

  // ---- Speech bubble ----
  function say(el, text, ms = 3600) {
    let b = el.querySelector(".dot-say");
    if (!b) { b = document.createElement("span"); b.className = "dot-say"; b.setAttribute("role", "status"); el.append(b); }
    b.textContent = text;
    b.classList.add("on");
    clearTimeout(b._t);
    if (ms) b._t = setTimeout(() => b.classList.remove("on"), ms);
  }
  function setMood(el, mood) { if (el.dataset.mood !== mood || el.dataset.drawn !== mood) { el.dataset.mood = mood; const b = el.querySelector(".dot-say"); draw(el); if (b) el.append(b); } }

  const LINES = [
    "Boop. I glow when a job fits you.",
    "I read every career site so you don't have to.",
    "No reposts. I checked.",
    "Good ones only. The rest stay in the dark.",
    "Tap me all you like. I'm still reading.",
    "Brighter glow, better match. That's the deal.",
  ];
  let li = 0;

  function mount(el) {
    if (el._dot) return;
    el._dot = true;
    draw(el);
    if (el.hasAttribute("data-talk")) {
      el.setAttribute("role", "button");
      el.tabIndex = 0;
      if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", "Dot, the Hiredlight light. Say hi");
      const poke = () => {
        el.classList.remove("hop"); void el.offsetWidth; el.classList.add("hop");
        const before = el.dataset.mood;
        if (before === "sleep") { setMood(el, "hmm"); say(el, "Mm? I'm up. Jobs arrive in the morning."); setTimeout(() => setMood(el, "sleep"), 3600); return; }
        setMood(el, li % 2 ? "wink" : "lit");
        say(el, LINES[li++ % LINES.length]);
        clearTimeout(el._back); el._back = setTimeout(() => setMood(el, before === "lit" ? "lit" : "calm"), 2200);
      };
      el.addEventListener("click", poke);
      el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); poke(); } });
    }
  }

  // ---- Eyes follow the pointer (or a target like the search box) ----
  let pointer = null, target = null, raf = 0;
  function look() {
    raf = 0;
    document.querySelectorAll(".dot").forEach(el => {
      const p = el.querySelector(".dot-pupils");
      if (!p) return;
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > innerHeight) return;
      let tx, ty;
      if (target) { const t = target.getBoundingClientRect(); tx = t.left + t.width / 2; ty = t.top + t.height / 2; }
      else if (pointer) { tx = pointer.x; ty = pointer.y; }
      else { p.style.transform = ""; return; }
      const dx = tx - (r.left + r.width / 2), dy = ty - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 220);
      p.style.transform = `translate(${(dx / d * 5 * k).toFixed(2)}px,${(dy / d * 4 * k).toFixed(2)}px)`;
    });
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(look); };
  if (!reduce) {
    addEventListener("pointermove", e => { pointer = { x: e.clientX, y: e.clientY }; queue(); }, { passive: true });
    addEventListener("scroll", queue, { passive: true });
  }

  // ---- Blinks ----
  function blink() {
    document.querySelectorAll(".dot").forEach(el => {
      if (Math.random() < .55 && el.querySelector(".dot-pupils")) { el.classList.add("blink"); setTimeout(() => el.classList.remove("blink"), 140); }
    });
    setTimeout(blink, 2600 + Math.random() * 3400);
  }
  if (!reduce) setTimeout(blink, 2400);

  const mountAll = root => root.querySelectorAll?.(".dot").forEach(mount);
  mountAll(document);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.classList.contains("dot")) mount(n); mountAll(n); } }))).observe(document.body, { childList: true, subtree: true });

  window.Dot = { say, setMood, lookAt: el => { target = el; queue(); }, mount };
})();
