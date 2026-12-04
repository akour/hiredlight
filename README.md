# Hiredlight

Pick the jobs you want; every day Hiredlight checks company career sites and alerts you to new matching openings, by email, on the website, or both. Any job, anywhere, in English. Rule-based matching, no AI. Runs entirely on free tiers.

- `web/`: the website (landing, job seeker app, admin dashboard). Static files.
- `engine/`: the daily job collector, matcher and emailer. `node --test engine/*.test.mjs` runs the tests.
- `supabase/`: database schema, starting company list, billing and unsubscribe functions.
- `docs/ARCHITECTURE.md`: how it fits together.

## Setup (about 45 minutes, once)

You'll reuse the free accounts you already have from Habibi Jobs. Use a **new** Supabase project so Habibi Jobs keeps running.

### 1. Supabase project
1. supabase.com → New project, name `hiredlight`, free plan.
2. SQL Editor → paste and run `supabase/schema.sql`, then `supabase/seed_companies.sql`.
3. Authentication → Providers: keep Email on (confirm email on). Turn on Google if you want Google sign-in.
4. Authentication → URL Configuration: Site URL = your Hiredlight address (step 4), and add `https://<that address>/**` to Redirect URLs.
5. Authentication → Multi-Factor: make sure TOTP is enabled (it is by default).

### 2. Connect the website
Project Settings → API. Copy the Project URL and the `anon` public key into `web/config.js`. These two are safe to publish.

### 3. Make yourself admin
Sign up on the site with your email, confirm it, then in the SQL Editor run:
```sql
insert into public.admins (user_id) select id from auth.users where email = 'akour@habibiapps.com';
```
Open `/admin.html`. The first time, it asks you to scan a QR code with an authenticator app (two-factor login protects every setting).

### 4. Host it on Sorted (Cloudflare Pages, free)
1. Cloudflare dashboard → Workers & Pages → Create → Pages → connect this GitHub repo.
2. Build command: none. Output directory: `web`.
3. Custom domains → add `hiredlight.<your Sorted domain>` (Cloudflare adds the DNS record if Sorted's domain is on Cloudflare).

### 5. Turn on the daily engine (GitHub Actions)
Repo Settings → Secrets and variables → Actions:
- Secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API → service_role, keep it secret), `RESEND_API_KEY`, `EMAIL_FROM` (e.g. `Hiredlight <jobs@your-sorted-domain>`, the domain must be verified in Resend), `UNSUBSCRIBE_SECRET` (any long random text).
- Variables: `SITE_URL` = `https://hiredlight.<your Sorted domain>`.
Then Actions → Hiredlight engine → Run workflow, tick "Collect jobs now". The admin dashboard shows the result.

### 6. Billing (Lemon Squeezy, when you want to charge)
1. In your Lemon Squeezy store create a product "Hiredlight" with one monthly subscription variant (any price: the app sends the admin-set price as a custom price).
2. Deploy the functions (Supabase CLI): `supabase functions deploy billing --no-verify-jwt` and `supabase functions deploy unsubscribe --no-verify-jwt`.
3. Function secrets: `SITE_URL`, `SUPABASE_ANON_KEY`, `LEMON_SQUEEZY_API_KEY`, `LEMON_SQUEEZY_STORE_ID`, `LEMON_SQUEEZY_VARIANT_ID`, `LEMON_SQUEEZY_WEBHOOK_SECRET`, `LEMON_SQUEEZY_TEST_MODE=true` (until tested), `UNSUBSCRIBE_SECRET` (same as GitHub).
4. Lemon Squeezy webhook: `https://<project>.supabase.co/functions/v1/billing/webhook`, all `subscription_*` events, same signing secret.

Until billing is set up, trials and the free tier still work: they're handled by the app itself.

## Launch checks
- [ ] Sign up, confirm email, set picks for the three test roles (ML Engineer, AI Product Manager, AI Marketing / Growth Manager).
- [ ] Run the engine; check the admin shows jobs found and which sources failed.
- [ ] Matches appear on the site; an email arrives at the chosen hour with at most the email cap and a "see all" link.
- [ ] Unsubscribe link works; "Not relevant" hides a job.
- [ ] Change a setting in the admin, see it on the pricing page, revert it from the change log.
- [ ] Lemon Squeezy checkout in test mode, then cancel from the billing portal.
- [ ] Check the "Hired" name for trademark conflicts before the public launch.
