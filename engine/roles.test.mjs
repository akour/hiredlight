import test from "node:test";
import assert from "node:assert/strict";
import { ROLES, roleJobs, buildRolePage, buildHubPage, sitemapWithRoles, sameContent, isNoindex, MAX_LISTED } from "./roles.mjs";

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
    job("User Acquisition Manager", "Adjust"), job("Software Engineer", "Adjust"), job("Product Marketing Manager, Agentic Apps", "Figma"),
    job("App Marketing Manager", "Figma"), job("ASO Lead", "Figma")];
  assert.deepEqual(titles("mobile-marketing", jobs, industryOf).sort(),
    ["ASO Lead", "App Marketing Manager", "Marketing Manager", "Mobile Marketing Lead", "Senior UA Manager", "User Acquisition Manager"]);
});

test("mobile marketing (Product Lead rules): PC and console studios only with mobile in the title; growth only at mobile or app companies; no analysts without a mobile signal", () => {
  const industryOf = { "Riot Games": "Mobile games", "Epic Games": "Mobile games", "2K": "Mobile games", "Tripledot Studios": "Mobile games",
    Amplitude: "App growth & marketing", AppsFlyer: "App growth & marketing", Anthropic: "AI" };
  const jobs = [job("Senior Brand Manager – VALORANT", "Riot Games"), job("Brand Manager - VALORANT Mobile", "Riot Games"),
    job("Influencer Marketing Director", "Epic Games"), job("Manager, Global Brand Marketing", "2K"),
    job("Growth Director", "Tripledot Studios"), job("Marketing Analyst", "Tripledot Studios"),
    job("Principal Growth Analyst, UA & Ad Monetisation", "Tripledot Studios"), job("Brand Marketing Manager", "Tripledot Studios"),
    job("Director, Corporate Marketing", "Amplitude"), job("Growth Marketing Manager", "AppsFlyer"), job("Growth Marketing Manager", "Anthropic")];
  assert.deepEqual(titles("mobile-marketing", jobs, industryOf).sort(), ["Brand Manager - VALORANT Mobile", "Brand Marketing Manager",
    "Growth Director", "Growth Marketing Manager", "Principal Growth Analyst, UA & Ad Monetisation"]);
  assert.ok(!roleJobs(jobs, role("mobile-marketing"), industryOf).some(j => j.company === "Anthropic"));
});

test("art, animation and video roles stay off every marketing page", () => {
  const industryOf = { "Tripledot Studios": "Mobile games", Anthropic: "AI" };
  const jobs = [job("2D Marketing Artist", "Tripledot Studios"), job("Animator (Marketing)", "Tripledot Studios"),
    job("Senior Marketing Video Artist - New Mobile Strategy", "Tripledot Studios"), job("Marketing Illustrator", "Anthropic"),
    job("UA Manager", "Tripledot Studios"), job("AI Marketing Manager", "Anthropic")];
  assert.deepEqual(titles("mobile-marketing", jobs, industryOf), ["UA Manager"]);
  assert.deepEqual(titles("ai-marketing-growth", jobs, industryOf), ["AI Marketing Manager"]);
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

test("marketing pages leave out hiring, finance, sales and product management jobs that mention growth or GTM", () => {
  const industryOf = { OpenAI: "AI" };
  const jobs = [job("GTM Recruiter (Contract)", "OpenAI"), job("Strategic Finance Lead, GTM", "OpenAI"), job("Growth Account Manager", "OpenAI"),
    job("Director of Product Management, AI & Growth", "OpenAI"), job("Senior Data Engineer, Marketing", "OpenAI"), job("Demand Generation Lead", "OpenAI")];
  assert.deepEqual(titles("ai-marketing-growth", jobs, industryOf), ["Demand Generation Lead"]);
});

test("closest fits come first: the role in the title before a related title at a niche company", () => {
  const industryOf = { Rovio: "Mobile games", Adjust: "App growth & marketing" };
  const jobs = [job("Growth Marketing Manager", "Adjust", { first_seen: "2026-12-12T00:00:00Z" }), job("Brand Manager", "Rovio", { first_seen: "2026-12-11T00:00:00Z" }),
    job("User Acquisition Lead", "Adjust", { first_seen: "2026-12-01T00:00:00Z" })];
  assert.deepEqual(titles("mobile-marketing", jobs, industryOf), ["User Acquisition Lead", "Growth Marketing Manager", "Brand Manager"]);
});

test("the same job posted once per city is listed once", () => {
  const jobs = [job("ASO Manager", "B", { location: "Berlin" }), job("ASO Manager", "B", { location: "London", url: "https://jobs.example/2" })];
  assert.equal(titles("aso", jobs).length, 1);
});

test("an empty role page is kept out of search and points to a related role", () => {
  const html = buildRolePage(role("aso"), [], { now });
  assert.match(html, /<meta name="robots" content="noindex, follow">/);
  assert.match(html, /href="\/jobs\/mobile-marketing">mobile marketing jobs<\/a>/);
  assert.ok(!buildRolePage(role("aso"), [job("ASO Lead")], { now }).includes("noindex"));
});

test("sitemap lists the hub and every role with jobs, and replaces its own block on the next run", () => {
  const base = '<?xml version="1.0"?>\n<urlset>\n  <url><loc>https://sort3d.space/</loc></url>\n</urlset>\n';
  const once = sitemapWithRoles(base, { aso: 0, "mobile-marketing": 3, "ai-product-manager": 1, "machine-learning-engineer": 0, "ai-marketing-growth": 2 });
  assert.ok(once.includes("<loc>https://sort3d.space/jobs/</loc>") && once.includes("/jobs/mobile-marketing<") && !once.includes("/jobs/aso<") && !once.includes("/jobs/machine-learning-engineer<"));
  assert.ok(once.includes("<loc>https://sort3d.space/</loc>") && once.trim().endsWith("</urlset>"));
  const twice = sitemapWithRoles(once, { aso: 4 });
  assert.equal(twice.match(/role pages: built/g).length, 1);
  assert.ok(twice.includes("/jobs/aso<") && !twice.includes("/jobs/mobile-marketing<"));
});

test("role names read naturally inside sentences, acronyms kept", () => {
  const mm = buildRolePage(role("mobile-marketing"), [], { now });
  assert.match(mm, /Get mobile marketing job alerts/);
  assert.match(mm, /no open mobile marketing jobs/);
  assert.match(buildRolePage(role("ai-product-manager"), [], { now }), /Get AI product manager job alerts/);
});

test("a rebuild that only changes the date counts as no change; a new job counts as a change", () => {
  const r = role("ai-product-manager"), jobs = [job("AI Product Manager")];
  const today = buildRolePage(r, jobs, { now }), tomorrow = buildRolePage(r, jobs, { now: new Date("2026-12-13T05:00:00Z") });
  assert.notEqual(today, tomorrow);
  assert.ok(sameContent(today, tomorrow));
  assert.ok(!sameContent(today, buildRolePage(r, [...jobs, job("Senior AI Product Manager")], { now })));
  assert.ok(sameContent(buildHubPage({ aso: 1 }, { now }), buildHubPage({ aso: 1 }, { now: new Date("2026-12-14T05:00:00Z") })));
  assert.ok(!sameContent(buildHubPage({ aso: 1 }, { now }), buildHubPage({ aso: 2 }, { now })));
  assert.ok(isNoindex(buildRolePage(r, [], { now })) && !isNoindex(today) && !isNoindex(null));
});
