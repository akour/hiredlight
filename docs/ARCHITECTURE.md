# Sorted architecture

Approved spec: "Sorted MVP Spec" (Claude Docs, approved 4 Dec 2026). Rules: very simple, no AI, free tiers only, works for any job.

## Pieces and why

| Piece | Choice | Why | Free tier |
| --- | --- | --- | --- |
| Website | Static HTML/JS in `web/`, hosted on Cloudflare Pages | Simplest possible; no build step | Unlimited static traffic |
| Address | `hiredlight.<your Sorted domain>` via a CNAME | Launch on Sorted now, own domain later | Free |
| Accounts, data, resumes | Supabase (Postgres + Auth + Storage) | Already used by Habibi Jobs; row-level security keeps each user's data private | 500 MB DB, 1 GB files, 50k monthly users |
| Daily engine | Node 22 scripts in `engine/`, run hourly by GitHub Actions | Same as Habibi Jobs, proven | 2,000 min/month on private repos (enough), unlimited on public |
| Email | Resend | Already used by Habibi Jobs | 3,000/month, 100/day (engine stops at the `email_daily_limit` setting) |
| Billing | Paddle Billing, via `supabase/functions/billing` | Merchant of record (global tax handled), works for sellers in Jordan; price and trial sent from admin settings | No monthly fee, a cut per sale |
| Admin 2FA | Supabase MFA (TOTP) | Built in | Free |

## Data model (`supabase/schema.sql`)

- `profiles`: one per user: picks (titles, locations, remote_only, seniority, include/exclude words), alert channel, email hour, timezone, resume.
- `subscriptions`: Paddle subscription status, or an admin-granted trial.
- `companies`: every source the engine checks, with its last result (shown in the admin).
- `jobs`: shared catalog of open jobs, `first_seen` for freshness, `open=false` when a working source stops listing it.
- `matches`: job per user with score and reason; `emailed_at` makes sure nothing is sent twice.
- `tracking`: saved / applied / interviewing / offer / hired / rejected / not relevant. Hired feeds the headline metric.
- `settings` + `settings_log`: every business decision as a key/value; a trigger logs each change; the admin can revert.
- `admins`, `runs`.

## Engine (`engine/run.mjs`), every hour

1. If no collection has run today: fetch every active company (Greenhouse, Lever, Ashby, Workable, SmartRecruiters and Workday APIs, plus JSON-LD on career pages; code reused from Habibi Jobs), upsert `jobs`, close jobs that disappeared, record each company's result.
2. Score fresh open jobs for every person with access (paid, trial, or free tier capped at N a day) using `engine/matching.mjs`: rule-based, synonyms from settings, minimum score from settings.
3. For people whose chosen local hour is now: email the top `email_job_cap` new matches, link to the site for the rest, send nothing if there's nothing new, one-click unsubscribe.

## Role pages (`web/jobs/`), every morning

Public SEO pages, one per job type (ASO, mobile marketing, AI product manager, machine learning engineer, AI marketing and growth) plus a `/jobs/` hub. The `jobs` table is readable only when signed in, so these are built as plain HTML rather than loaded in the browser: the **Role pages** workflow (`.github/workflows/role-pages.yml`, 03:40 UTC) runs `engine/roles.run.mjs`, which reads open jobs with the service key, writes `web/jobs/*.html` and the role block of `web/sitemap.xml`, and commits them; Cloudflare Pages deploys the commit. Title rules per role live in `engine/roles.mjs` (tested in `engine/roles.test.mjs`). A role with no open jobs is marked noindex and left out of the sitemap until it has jobs again. Guards: a page is rewritten only when its content changed (not just its date), so a quiet day commits nothing; if the run reads no jobs or companies, or the database read fails, it writes nothing and yesterday's pages stay; each page that turns noindex is logged, with a workflow warning when more than one does in a run. Mobile marketing counts a job only with mobile, app, UA, user acquisition or ASO in the title, growth in the title at a mobile game or app growth company, or a marketing job at a mobile-first studio (Riot, Epic, 2K and other PC/console studios count only with mobile in the title); art, animation and video roles stay off every marketing page. Run it by hand with "Run workflow" on the Actions page.

## What changed from Habibi Jobs

Kept: daily Action, Supabase, Resend, job-board fetchers (with their tests). Billing moved from Lemon Squeezy to Paddle.
Changed: ASO-only role aliases → admin-editable synonyms; founder's search file → each user's picks; jobs JSON in git → database; LinkedIn scraping → dropped; 68 gaming/tech companies → editable company list in the admin, seeded with those plus AI labs.

## Known limits (v1)

- New companies are added by the admin (or by the team); automatic discovery of companies from users' picks is a later step.
- Hourly runs mean emails land within the hour chosen, not to the minute.
- Resend's free tier caps email at 100 a day; above roughly 90 daily users, move to Resend's paid plan.
