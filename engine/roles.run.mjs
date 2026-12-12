// Builds the public role pages (web/jobs/*.html) from the open jobs in the database.
// Runs each morning from .github/workflows/role-pages.yml, after the engine collects jobs; the workflow
// commits the pages and Cloudflare Pages deploys them. Read-only on the database.
// Guards (Product Lead review, Dec 12): a page is rewritten only when its content changed, not just its date;
// if the run fetches no jobs or hits an error, nothing is written, so yesterday's pages stay and nothing is committed;
// every page that turns noindex is logged, with a warning when more than one does in a run.
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node engine/roles.run.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { allRows, configured } from "./db.mjs";
import { ROLES, roleJobs, buildRolePage, buildHubPage, sitemapWithRoles, sameContent, isNoindex } from "./roles.mjs";

const keep = why => { console.log(`${why}: role pages left as they were.`); process.exit(0); };
if (!configured()) keep("Supabase secrets missing");

const out = fileURLToPath(new URL("../web/jobs/", import.meta.url));
const sitemap = fileURLToPath(new URL("../web/sitemap.xml", import.meta.url));
const old = async path => { try { return await readFile(path, "utf8"); } catch { return null; } };
const now = new Date();

let jobs, companies;
try {
  jobs = await allRows("jobs?open=eq.true&select=url,title,company,location,mode,first_seen,open");
  companies = await allRows("companies?select=name,industry");
} catch (e) {
  console.error(`Could not read jobs: ${e.message}`);
  keep("Fetch failed");
}
// An empty jobs or companies table means something went wrong upstream; keep yesterday's pages rather than blank them.
if (!jobs.length) keep("No open jobs found");
if (!companies.length) keep("No companies found");

const industryOf = Object.fromEntries(companies.map(c => [c.name, c.industry]));
const stats = { companies: new Set(jobs.map(j => j.company)).size };

// Build everything in memory first, so an error part way through writes nothing.
const counts = {}, files = [], noindexed = [];
for (const role of ROLES) {
  const list = roleJobs(jobs, role, industryOf);
  counts[role.slug] = list.length;
  const path = out + `${role.slug}.html`, before = await old(path), html = buildRolePage(role, list, { now, stats });
  if (isNoindex(html) && !isNoindex(before)) noindexed.push(role.slug);
  files.push([path, before, html]);
}
files.push([out + "index.html", await old(out + "index.html"), buildHubPage(counts, { now })]);
const sitemapBefore = await old(sitemap);
if (sitemapBefore != null) files.push([sitemap, sitemapBefore, sitemapWithRoles(sitemapBefore, counts)]);

for (const slug of noindexed) console.log(`No open jobs for ${slug}: page now noindex and out of the sitemap.`);
if (noindexed.length > 1) console.log(`::warning::${noindexed.length} role pages turned noindex in one run: ${noindexed.join(", ")}`);

await mkdir(out, { recursive: true });
let changed = 0;
for (const [path, before, html] of files) {
  if (before != null && sameContent(before, html)) continue;
  await writeFile(path, html);
  changed++;
}
console.log(`Role pages from ${jobs.length} open jobs at ${stats.companies} companies:`, counts, `${changed} file(s) changed.`);
