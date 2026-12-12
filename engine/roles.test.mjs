import test from "node:test";
import assert from "node:assert/strict";
import { ROLES, roleJobs, buildRolePage, buildHubPage, MAX_LISTED } from "./roles.mjs";

const role = slug => ROLES.find(r => r.slug === slug);
const now = new Date("2026-12-12T05:00:00Z");
const job = (title, company = "Acme", extra = {}) => ({ url: `https://jobs.example/${encodeURIComponent(title + company)}`, title, company,
  location: "London", mode: "onsite", first_seen: "2026-12-10T00:00:00Z", open: true, ...extra });
const titles = (slug, jobs, industryOf) => roleJobs(jobs, role(slug), industryOf).map(j => j.title);

test("ASO page: ASO acronym or the spelled-out phrase, not words that contain 'aso'", () => {
  const jobs = [job("ASO Manager"), job("App Store Optimization Specialist"), job("Senior Associate"), job("Mason"), job("aso helper")];
  assert.deepEqual(titles("aso", jobs).sort(), ["ASO Manager", "App Store Optimization Specialist"]);
});

test("mobile marketing: marketing at mobile/app companies or with mobile in the title; no engineers or recruiters", () => {
  const industryOf = { Rovio: "Mobile games", Adjust: "App growth & marketing", Figma: "SaaS & tools" };
  const jobs = [job("Marketing Manager", "Rovio"), job("Growth Engineer", "Rovio"), job("Senior UA Manager", "Figma"),
    job("Mobile Marketing Lead", "Figma"), job("Brand Marketing Manager", "Figma"), job("Talent Acquisition Partner", "Adjust"),
    job("User Acquisition Manager", "Adjust"), job("Software Engineer", "Adjust")];
  assert.deepEqual(titles("mobile-marketing", jobs, industryOf).sort(), ["Marketing Manager", "Mobile Marketing Lead", "Senior UA Manager", "User Acquisition Manager"]);
});

test("AI product manager: PM at an AI company or with AI in the title; not product marketing or design", () => {
  const industryOf = { Anthropic: "AI", Figma: "SaaS & tools" };
  const jobs = [job("Product Manager, Claude", "Anthropic"), job("Senior Product Manager, AI", "Figma"), job("Product Manager", "Figma"),
    job("Product Marketing Manager", "Anthropic"), job("Product Designer, AI", "Figma"), job("Group Product Manager - ML Platform", "Figma"),
    job("Product Manager, Email", "Figma")];
  assert.deepEqual(titles("ai-product-manager", jobs, industryOf).sort(), ["Group Product Manager - ML Platform", "Product Manager, Claude", "Senior Product Manager, AI"]);
});

test("ML engineer: engineers with ML/AI in the title; not sales engineers, managers or plain engineers", () => {
  const jobs = [job("Machine Learning Engineer"), job("Senior ML Engineer, Ranking"), job("AI Engineer"), job("Solutions Engineer, AI"),
    job("Engineering Manager, ML"), job("Software Engineer"), job("Research Engineer, LLMs"), job("Email Engineer")];
  assert.deepEqual(titles("machine-learning-engineer", jobs).sort(), ["AI Engineer", "Machine Learning Engineer", "Research Engineer, LLMs", "Senior ML Engineer, Ranking"]);
});

test("AI marketing: marketing at AI companies or with AI in the title", () => {
  const industryOf = { OpenAI: "AI", Canva: "SaaS & tools" };
  const jobs = [job("Growth Marketing Lead", "OpenAI"), job("AI Marketing Manager", "Canva"), job("Marketing Manager", "Canva"), job("Research Scientist", "OpenAI")];
  assert.deepEqual(titles("ai-marketing-growth", jobs, industryOf).sort(), ["AI Marketing Manager", "Growth Marketing Lead"]);
});

test("closed jobs, duplicates and odd links are left out; newest first", () => {
  const jobs = [job("ASO Lead", "A", { first_seen: "2026-12-01T00:00:00Z" }), job("ASO Manager", "B", { first_seen: "2026-12-11T00:00:00Z" }),
    { ...job("ASO Manager", "B"), url: "https://jobs.example/dupe" }, job("ASO Expert", "C", { open: false }), job("ASO Guru", "D", { url: "javascript:alert(1)" })];
  assert.deepEqual(titles("aso", jobs), ["ASO Manager", "ASO Lead"]);
});

test("role page: listings in the HTML, canonical, structured data and a prefilled signup link", () => {
  const list = roleJobs([job("ASO Manager <script>", "B&Co", { first_seen: "2026-12-12T01:00:00Z", mode: "remote", location: "Remote, EMEA" })], role("aso"));
  const html = buildRolePage(role("aso"), list, { now, stats: { companies: 70 } });
  assert.match(html, /<title>ASO jobs \(App Store Optimization\) · Sorted job alerts<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/sort3d.space\/jobs\/aso">/);
  assert.match(html, /ASO Manager &lt;script&gt;/);
  assert.ok(!html.includes("<script>\""), "job text is escaped");
  assert.match(html, /<strong>B&amp;Co<\/strong><span>Remote, EMEA<\/span>/);
  assert.match(html, /href="\/start.html\?title=ASO%20manager"/);
  assert.match(html, /1 open job at 1 company, 1 of them new in the last day\. Updated 12 December 2026\./);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json" id="ld">\n([\s\S]*?)\n<\/script>/)[1]);
  assert.deepEqual(ld["@graph"].map(x => x["@type"]), ["CollectionPage", "BreadcrumbList", "ItemList"]);
  assert.equal(ld["@graph"][2].itemListElement[0].name, "ASO Manager <script> at B&Co");
  assert.ok(!/<\/script>[\s\S]*<\/script>[\s\S]*<\/script>[\s\S]*<\/script>/.test(html.split("</head>")[0]), "no tag broken out of the JSON-LD");
  for (const r of ROLES.filter(r => r.slug !== "aso")) assert.ok(html.includes(`href="/jobs/${r.slug}"`), `links to ${r.slug}`);
});

test("role page with no openings says so plainly and lists nothing", () => {
  const html = buildRolePage(role("aso"), [], { now, stats: { companies: 70 } });
  assert.match(html, /There are no open ASO jobs at the 70 companies Sorted checks right now/);
  assert.ok(!html.includes('class="tpick"'));
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json" id="ld">\n([\s\S]*?)\n<\/script>/)[1]);
  assert.equal(ld["@graph"][2].numberOfItems, 0);
});

test("long lists are capped and say how many there are", () => {
  const list = Array.from({ length: MAX_LISTED + 5 }, (_, i) => job(`ASO Manager ${i}`, `Co${i}`));
  const html = buildRolePage(role("aso"), list, { now });
  assert.equal(html.match(/class="tpick"/g).length, MAX_LISTED);
  assert.match(html, new RegExp(`Showing the ${MAX_LISTED} newest of ${MAX_LISTED + 5}`));
});

test("hub page links every role with its count", () => {
  const html = buildHubPage({ aso: 2, "ai-product-manager": 0 }, { now });
  for (const r of ROLES) assert.ok(html.includes(`<a href="/jobs/${r.slug}">${r.h1}</a>`));
  assert.match(html, /2 open jobs/);
  assert.match(html, /No open jobs right now/);
  assert.match(html, /<link rel="canonical" href="https:\/\/sort3d.space\/jobs\/">/);
});
