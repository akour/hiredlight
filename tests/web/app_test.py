"""Browser test of the signed-in matches page against a stand-in database (tests/web/fake-supabase.js).
No real accounts or network. Run: pip install playwright && playwright install chromium && python3 tests/web/app_test.py"""
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
FAKE = (ROOT / "tests/web/fake-supabase.js").read_text()
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H = functools.partial(Quiet, directory=str(ROOT / "web"))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{srv.server_port}"
errors, failures = [], []

def check(name, ok, got=""):
    print(("PASS " if ok else "FAIL ") + name + ("" if ok else f"  (got: {got})"))
    if not ok: failures.append(name)

def open_app(browser, scheme="light", size=(1280, 900), no_migration=False):
    ctx = browser.new_context(viewport={"width": size[0], "height": size[1]}, color_scheme=scheme)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route("**/supabase.js", lambda r: r.fulfill(body=FAKE, content_type="application/javascript"))
    pg.route("**/functions/v1/**", lambda r: r.fulfill(body='{"total":0,"matched":0}', content_type="application/json"))
    pg.route(lambda url: not url.startswith(BASE) and "supabase.js" not in url, lambda r: r.abort())
    if no_migration: pg.add_init_script("window.__noMigration = true")
    pg.goto(BASE + "/app.html"); pg.wait_for_selector(".jobs .job"); pg.wait_for_timeout(400)
    return pg

texts = lambda pg, sel: pg.eval_on_selector_all(sel, "els => els.map(e => e.innerText.replace(/\\s+/g, ' ').trim())")

with sync_playwright() as pw:
    b = pw.chromium.launch()
    pg = open_app(b)
    check("time groups", texts(pg, ".grp") == ["Last 24 hours 2 jobs", "Earlier this week 3 jobs", "Earlier this month 3 jobs", "Older 1 job"], texts(pg, ".grp"))
    check("weekly line", "applied to 1 job this week" in pg.inner_text("#week"), pg.inner_text("#week"))
    check("Dot nudge for a job applied 9 days ago", "Lead Product Manager at Umbrella 9 days ago" in pg.inner_text("#nudge"))
    pg.click('[data-note="https://jobs.example/1"]'); pg.fill("#note_ta", "Ask about visa"); pg.click(".noteedit .primary"); pg.wait_for_timeout(200)
    check("note saved and shown", "Ask about visa" in texts(pg, ".jnote"), texts(pg, ".jnote"))
    up = '.vote[data-vote="1"][data-url="https://jobs.example/1"]'
    pg.click(up); pg.wait_for_timeout(200)
    check("good match thumb turns on", pg.get_attribute(up, "aria-pressed") == "true", pg.get_attribute(up, "aria-pressed"))
    check("good match vote saved", any(f.get("vote") == 1 and f.get("job_url", "").endswith("/1") for f in (pg.evaluate("__DB.match_feedback || []"))))
    pg.click(up); pg.wait_for_timeout(200)
    check("second click clears the vote", pg.get_attribute(up, "aria-pressed") == "false" and not pg.evaluate("(__DB.match_feedback || []).some(f => f.job_url.endsWith('/1'))"))
    pg.click('.vote[data-vote="-1"][data-url="https://jobs.example/1"]'); pg.wait_for_timeout(200)
    check("not-a-match vote saved", pg.evaluate("__DB.match_feedback.find(f => f.job_url.endsWith('/1')).vote") == -1)
    pg.select_option('select[data-url="https://jobs.example/1"]', "applied"); pg.wait_for_timeout(200)
    check("marking applied updates the weekly line", "applied to 2 jobs this week" in pg.inner_text("#week"), pg.inner_text("#week"))
    check("applied date saved", pg.evaluate("__DB.tracking.find(t => t.job_url.endsWith('/1')).applied_at") is not None)
    pg.click('[data-nudge="interviewing"]'); pg.wait_for_timeout(200)
    check("nudge clears after 'I got an interview'", pg.is_hidden("#nudge"))
    pg.click('[data-tab="tracked"]'); pg.wait_for_selector(".board"); pg.wait_for_timeout(200)
    check("board columns", texts(pg, ".col h2") == ["Saved 1", "Applied 2", "Interviewing 2", "Offer 0"], texts(pg, ".col h2"))
    pg.select_option('.card select[data-url="https://jobs.example/6"]', "offer"); pg.wait_for_timeout(200)
    check("moving a card", texts(pg, ".col h2")[-1] == "Offer 1", texts(pg, ".col h2"))
    for scheme in ("light", "dark"):
        ph = open_app(b, scheme, (390, 844))
        check(f"phone, {scheme}: no sideways scroll on matches", not ph.evaluate("document.documentElement.scrollWidth > innerWidth"))
        ph.click('[data-tab="tracked"]'); ph.wait_for_selector(".board")
        check(f"phone, {scheme}: no sideways scroll on board", not ph.evaluate("document.documentElement.scrollWidth > innerWidth"))
    old = open_app(b, no_migration=True)
    check("works before the database change", len(texts(old, "select.track.set")) == 5, len(texts(old, "select.track.set")))
    def account(with_resume, delete_reply=None):
        ctx = b.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/supabase.js", lambda r: r.fulfill(body=FAKE, content_type="application/javascript"))
        pg.route(lambda url: not url.startswith(BASE) and "supabase.js" not in url, lambda r: r.abort())
        # registered last so it wins over the block above
        if delete_reply: pg.route("**/functions/v1/account/delete", lambda r: (sent.append(r.request.post_data), r.fulfill(status=delete_reply[0], body=delete_reply[1], content_type="application/json")))
        pg.goto(BASE + "/account.html" + ("?resume=1" if with_resume else "")); pg.wait_for_timeout(800)
        return pg
    a = account(False)
    check("account: no resume upload offered", a.is_hidden("#resumeSec") and a.locator("input[type=file]").count() == 0)
    a = account(True)
    check("account: existing resume can still be opened and removed", a.is_visible("#resumeSec") and a.is_visible("#resumeRemove") and "cv.pdf" in a.inner_text("#resumeName"))
    check("account: country picker lists countries and includes Jordan", a.locator("#country option").count() > 40 and a.locator("#country option[value=JO]").count() == 1)
    sent = []
    d = account(False, (502, '{"error":"We couldn\'t cancel your subscription, so nothing was deleted. Please try again in a minute."}'))
    d.click("#deleteStart"); d.fill("#deleteConfirm", "delete")
    check("delete: button stays off until DELETE is typed", d.is_disabled("#deleteGo"))
    d.fill("#deleteConfirm", "DELETE"); d.click("#deleteGo"); d.wait_for_timeout(400)
    check("delete: a failure is explained and nothing redirects", "nothing was deleted" in d.inner_text("#deleteMsg") and d.url.endswith("/account.html"), d.inner_text("#deleteMsg"))
    d = account(False, (200, '{"deleted":true}'))
    d.click("#deleteStart"); d.fill("#deleteConfirm", "DELETE"); d.click("#deleteGo"); d.wait_for_url("**/index.html*"); d.wait_for_timeout(300)
    check("delete: sends the confirmation", any(x and '"DELETE"' in x for x in sent), sent)
    check("delete: lands on the homepage with a goodbye note", d.is_visible("#goodbye"))
    h = b.new_context().new_page()
    h.on("pageerror", lambda e: errors.append(str(e)))
    h.route("**/supabase.js", lambda r: r.fulfill(body=FAKE, content_type="application/javascript"))
    h.route(lambda url: not url.startswith(BASE) and "supabase.js" not in url, lambda r: r.abort())
    h.add_init_script("window.__signedOut = true")
    h.goto(BASE + "/index.html"); h.wait_for_timeout(800)
    home_text = h.inner_text("body").lower()
    check("home: 3-day card trial shown", "3-day free trial" in home_text, [l for l in h.inner_text("body").splitlines() if "trial" in l.lower()])
    check("home: no free trial without a card", "no card needed" not in home_text, [l for l in h.inner_text("body").splitlines() if "card" in l.lower()])
    check("home: how matching works section", "every match says why it's there" in home_text, "section missing")
    check("home: sample email shows a reason line", 'matches "product designer" in the title' in home_text, "reason line missing")
    h.goto(BASE + "/terms.html"); h.wait_for_timeout(200)
    check("terms.html: no trial wording", "trial" not in h.inner_text("body").lower())
    h.goto(BASE + "/refunds.html"); h.wait_for_timeout(200)
    check("refunds.html: trial costs nothing if cancelled", "won't be charged" in h.inner_text("body").lower())
    def today(query="", signed_out=False, size=(1280, 900), scheme="light"):
        ctx = b.new_context(viewport={"width": size[0], "height": size[1]}, color_scheme=scheme)
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/supabase.js", lambda r: r.fulfill(body=FAKE, content_type="application/javascript"))
        pg.route(lambda url: not url.startswith(BASE) and "supabase.js" not in url, lambda r: r.abort())
        if signed_out: pg.add_init_script("window.__signedOut = true")
        pg.goto(BASE + "/today.html" + query); pg.wait_for_selector(".tpick"); pg.wait_for_timeout(400)
        return pg
    t = today(signed_out=True)
    check("today: three picks", len(texts(t, ".tpick h3")) == 3, texts(t, ".tpick h3"))
    check("today: grouped by niche", texts(t, ".tniche h2") == ["AI", "Mobile games"], texts(t, ".tniche h2"))
    check("today: says how many jobs were checked", "3,754 open jobs at 70 companies" in t.inner_text("#tSub"), t.inner_text("#tSub"))
    check("today: LinkedIn share link", "linkedin.com/sharing" in (t.get_attribute("#tLinkedIn", "href") or ""))
    check("today: link to the previous day", t.is_visible("#tPrev"))
    check("today: visitors don't get the copy-post button", t.is_hidden("#tCopyPost"))
    t = today()
    check("today: admin gets the copy-post button", t.is_visible("#tCopyPost"))
    t.click("#tCopyPost"); t.wait_for_timeout(200)
    post = t.evaluate("navigator.clipboard.readText()")
    check("today: the post lists the three picks and the link", post.startswith("Top picks of the day, 3 per niche") and "AI\n1. Senior Product Manager, AI at Acme (Remote)" in post and "Mobile games\n1. AI Product Manager at Globex" in post and "today.html?day=" in post, post)
    y = t.evaluate("__DB.daily[0].day")
    t = today("?day=" + y, signed_out=True)
    check("today: an earlier day loads with a link forward", texts(t, ".tpick h3") == ["Yesterday pick"] and t.is_visible("#tNext"), texts(t, ".tpick h3"))
    for scheme in ("light", "dark"):
        t = today(signed_out=True, size=(390, 844), scheme=scheme)
        check(f"today: phone, {scheme}: no sideways scroll", not t.evaluate("document.documentElement.scrollWidth > innerWidth"))
        t.screenshot(path=f"/tmp/today-phone-{scheme}.png", full_page=True)
    today(signed_out=True).screenshot(path="/tmp/today-desktop.png", full_page=True)
    b.close()

check("no page errors", not errors, errors)
sys.exit(1 if failures else 0)
