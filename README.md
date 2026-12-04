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
- Secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API → service_role, keep it secret), `RESEND_API_KEY`, `EMAIL_FROM` = `Hiredlight <hired@sort3d.space>` (sort3d.space is verified in Resend), `UNSUBSCRIBE_SECRET` (any long random text).
- Variables: `SITE_URL` = `https://hiredlight.<your Sorted domain>`.
Then Actions → Hiredlight engine → Run workflow, tick "Collect jobs now". The admin dashboard shows the result.

### 6. Billing (Paddle, when you want to charge)
Paddle is the merchant of record: it charges cards worldwide, handles sales tax and VAT, and pays you out. It works for sellers based in Jordan.
1. Sign up at paddle.com (start with the **sandbox** at sandbox-vendors.paddle.com to test). Live selling needs Paddle's account verification.
2. Catalog → Products → New product "Hiredlight" (tax category: Standard digital goods). Copy its product ID (`pro_...`). No price needed: the app sends the admin-set price.
3. Checkout → Checkout settings → Default payment link: `https://hiredlight.sort3d.space/checkout.html`. Add `hiredlight.sort3d.space` under approved domains.
4. Developer tools → Authentication: create an API key (secret) and a client-side token (public). Put the client-side token in `web/config.js` as `PADDLE_CLIENT_TOKEN`.
5. Developer tools → Notifications: new destination `https://krkcaeagjtznkdanqvyd.supabase.co/functions/v1/billing/webhook`, events `subscription.*`. Copy its secret key.
6. Deploy the Supabase functions `billing` and `unsubscribe` (JWT verification off for both) and set their secrets: `SITE_URL`, `SUPABASE_ANON_KEY`, `PADDLE_API_KEY`, `PADDLE_PRODUCT_ID`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_ENV` (`sandbox`, later `production`), `UNSUBSCRIBE_SECRET` (same as GitHub).

## Launch checks
- [ ] Sign up, confirm email, set picks for the three test roles (ML Engineer, AI Product Manager, AI Marketing / Growth Manager).
- [ ] Run the engine; check the admin shows jobs found and which sources failed.
- [ ] Matches appear on the site; an email arrives at the chosen hour with at most the email cap and a "see all" link.
- [ ] Unsubscribe link works; "Not relevant" hides a job.
- [ ] Change a setting in the admin, see it on the pricing page, revert it from the change log.
- [ ] Paddle sandbox checkout with a test card, then cancel from the billing portal.
- [ ] Check the "Hired" name for trademark conflicts before the public launch.
