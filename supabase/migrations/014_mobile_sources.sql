-- More mobile app, game and app-growth employers, where ASO and user acquisition jobs live.
-- Each feed was checked by the Source probe on 2026-12-12 and had open jobs.
-- 'Mobile apps' is a new niche: those jobs reach people's alerts, but the public picks page
-- only shows the niches listed in engine/daily.mjs, so that page doesn't change.
insert into public.companies (name, source_type, source_url, industry) values
  ('Duolingo', 'greenhouse', 'https://job-boards.greenhouse.io/duolingo', 'Mobile apps'),
  ('Flo Health', 'greenhouse', 'https://job-boards.greenhouse.io/flohealth', 'Mobile apps'),
  ('Strava', 'ashby', 'https://jobs.ashbyhq.com/strava', 'Mobile apps'),
  ('Babbel', 'ashby', 'https://jobs.ashbyhq.com/babbel', 'Mobile apps'),
  ('Jam City', 'lever', 'https://jobs.lever.co/jamcity', 'Mobile games'),
  ('Outfit7', 'greenhouse', 'https://job-boards.greenhouse.io/outfit7', 'Mobile games'),
  ('MobilityWare', 'greenhouse', 'https://job-boards.greenhouse.io/mobilityware', 'Mobile games'),
  ('Liftoff', 'greenhouse', 'https://job-boards.greenhouse.io/liftoff', 'App growth & marketing'),
  ('Moloco', 'greenhouse', 'https://job-boards.greenhouse.io/moloco', 'App growth & marketing'),
  ('SplitMetrics', 'ashby', 'https://jobs.ashbyhq.com/splitmetrics', 'App growth & marketing')
on conflict (source_url) do nothing;
