-- Where the person lives, for region-aware remote jobs (Sudo's Fix 4). Optional: when it's empty,
-- remote jobs are not filtered by region. Set at sign-up from the browser's region, editable on Account.
alter table public.profiles add column if not exists country text;
