// Public "Top 3 picks of the day" page. Reads the `daily` table (written by the engine each morning, Amman time).
// ?day=YYYY-MM-DD shows an earlier day. Signed-in admins also get a "Copy LinkedIn post" button.
{
const $ = id => document.getElementById(id);
const SITE = "https://sort3d.space";
const MODE = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" };
const asked = new URLSearchParams(location.search).get("day");
const validDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "");
const nice = (d, opts = { weekday: "long", day: "numeric", month: "long" }) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
const fmt = n => Number(n || 0).toLocaleString("en-US");
const say = (text, bad) => { $("tShareMsg").textContent = text; $("tShareMsg").classList.toggle("err", !!bad); };
let row = null;

function postText(r) {
  const lines = r.picks.map((p, i) => `${i + 1}. ${p.title} at ${p.company}${MODE[p.mode] ? ` (${MODE[p.mode]}${p.location && p.mode !== "remote" ? `, ${p.location}` : ""})` : p.location ? ` (${p.location})` : ""}`);
  return [`Top 3 picks of the day, ${nice(r.day, { weekday: "short", day: "numeric", month: "short" })}:`, "", ...lines, "",
    `Sorted checked ${fmt(r.stats.open_jobs)} open jobs at ${fmt(r.stats.companies)} companies this morning to find these.`,
    `Get picks for your own job title every morning: ${SITE}/today.html?day=${r.day}`].join("\n");
}

function draw(r, today) {
  row = r;
  const isToday = r.day === today;
  $("tTitle").textContent = isToday ? "Three jobs worth a look today" : `Three jobs worth a look, ${nice(r.day, { weekday: "long", day: "numeric", month: "long" })}`;
  const s = r.stats || {};
  $("tSub").textContent = `${nice(r.day)}. Picked from ${fmt(s.open_jobs)} open jobs at ${fmt(s.companies)} companies${s.new_today ? `, ${fmt(s.new_today)} of them new in the last day` : ""}.`;
  $("tPicks").innerHTML = r.picks.map(p => `<li class="tpick">
    <div class="tbody">
      <h2><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title)}</a></h2>
      <p class="twhere"><strong>${esc(p.company)}</strong>${p.location ? `<span>${esc(p.location)}</span>` : ""}</p>
      <p class="twhy">${esc(p.why || "")}</p>
    </div>
    <a class="btn" href="${esc(p.url)}" target="_blank" rel="noopener" aria-label="View ${esc(p.title)} at ${esc(p.company)}">View job</a>
  </li>`).join("");
  const link = `${SITE}/today.html?day=${r.day}`;
  $("tLinkedIn").href = "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(link);
  $("tShare").hidden = false;
  document.title = `${isToday ? "Top 3 picks of the day" : "Top 3 picks, " + nice(r.day, { day: "numeric", month: "short" })} · Sorted`;
}

async function nav(day) {
  const [prev, next] = await Promise.all([
    sb.from("daily").select("day").lt("day", day).order("day", { ascending: false }).limit(1),
    sb.from("daily").select("day").gt("day", day).order("day", { ascending: true }).limit(1)]);
  const p = prev.data?.[0]?.day, n = next.data?.[0]?.day;
  $("tPrev").hidden = !p; if (p) $("tPrev").href = "today.html?day=" + p;
  $("tNext").hidden = !n; if (n) $("tNext").href = n === todayAmman() ? "today.html" : "today.html?day=" + n;
}

const todayAmman = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Amman" });

async function load() {
  const today = todayAmman();
  const q = validDay(asked) ? sb.from("daily").select("*").eq("day", asked).limit(1)
    : sb.from("daily").select("*").lte("day", today).order("day", { ascending: false }).limit(1);
  const { data, error } = await q;
  const r = data?.[0];
  if (error || !r || !r.picks?.length) {
    $("tSub").textContent = error ? "Couldn't load the picks. Refresh the page to try again." : validDay(asked) ? "There are no picks for that day." : "The first picks arrive tomorrow morning.";
    $("tPicks").innerHTML = "";
    if (validDay(asked)) { $("tNote").hidden = false; $("tNote").innerHTML = `<a href="today.html">See the latest picks</a>`; }
    return;
  }
  if (!validDay(asked) && r.day !== today) { $("tNote").hidden = false; $("tNote").textContent = `Today's picks arrive around 6am Amman time. Here are the latest, from ${nice(r.day)}.`; }
  draw(r, today);
  nav(r.day);
  // Admins get a ready-to-paste LinkedIn post.
  const { data: { session } } = await sb.auth.getSession();
  if (session?.user) {
    const { data: a } = await sb.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
    if (a) $("tCopyPost").hidden = false;
  }
}

async function copy(text, ok) {
  try { await navigator.clipboard.writeText(text); say(ok); }
  catch { say("Couldn't copy. Select the text and copy it yourself.", true); }
}
$("tCopyLink").onclick = () => row && copy(`${SITE}/today.html?day=${row.day}`, "Link copied.");
$("tCopyPost").onclick = () => row && copy(postText(row), "Post copied. Paste it into LinkedIn.");

if (!sb) $("tSub").textContent = "Couldn't load the picks right now.";
else load();
}
