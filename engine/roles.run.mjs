// Builds the public role pages (web/jobs/*.html) from the open jobs in the database.
// Runs each morning from .github/workflows/role-pages.yml, after the engine collects jobs; the workflow
// commits the pages and Cloudflare Pages deploys them. Read-only on the database.
// Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node engine/roles.run.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { allRows, configured } from "./db.mjs";
import { ROLES, roleJobs, buildRolePage, buildHubPage, sitemapWithRoles } from "./roles.mjs";

if (!configured()) {
  console.log("Supabase secrets missing: role pages not rebuilt.");
  process.exit(0);
}

const out = fileURLToPath(new URL("../web/jobs/", import.meta.url));
const now = new Date();
const jobs = await allRows("jobs?open=eq.true&select=url,title,company,location,mode,first_seen,open");
const industryOf = Object.fromEntries((await allRows("companies?select=name,industry")).map(c => [c.name, c.industry]));
const stats = { companies: new Set(jobs.map(j => j.company)).size };
if (!jobs.length) {
  // An empty jobs table means something went wrong upstream; keep yesterday's pages rather than blank them.
  console.log("No open jobs found: role pages left as they were.");
  process.exit(0);
}

await mkdir(out, { recursive: true });
const counts = {};
for (const role of ROLES) {
  const list = roleJobs(jobs, role, industryOf);
  counts[role.slug] = list.length;
  await writeFile(out + `${role.slug}.html`, buildRolePage(role, list, { now, stats }));
}
await writeFile(out + "index.html", buildHubPage(counts, { now }));
const sitemap = fileURLToPath(new URL("../web/sitemap.xml", import.meta.url));
await writeFile(sitemap, sitemapWithRoles(await readFile(sitemap, "utf8"), counts));
console.log(`Role pages from ${jobs.length} open jobs at ${stats.companies} companies:`, counts);
