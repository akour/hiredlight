-- Timer for Sorted's engine that doesn't depend on GitHub's scheduler.
-- GitHub skips many scheduled workflow runs when it's busy (Dec 13: none after 14:33 UTC, and the night's job
-- collection never ran). Here the database starts the engine itself, by asking GitHub to run daily.yml now
-- (a "workflow_dispatch"), which GitHub doesn't skip.
--
-- It needs one secret in Supabase Vault named github_actions_token: a fine-grained GitHub token for
-- akour/hiredlight only, with Actions read and write. Until that secret exists, the timer runs and does nothing.
-- The token never appears in this file, in GitHub, or in logs.
--
-- Schedule (UTC): the engine at :23 and :53 every hour (same as daily.yml), plus 00:05 so the day's job
-- collection runs first thing. The engine itself decides what to do: jobs are collected once a UTC day and each
-- person is emailed once a day, so an extra run is harmless. GitHub's own schedule in daily.yml stays as a backup.
--
-- Check it: select status_code, created from net._http_response order by created desc limit 10;
-- 204 means GitHub accepted the run. 401 or 403 means the token is missing access or has expired.
-- Undo: select cron.unschedule('sorted-engine'); select cron.unschedule('sorted-collect');

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create or replace function public.start_engine_run(force_refresh boolean default false)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
  request_id bigint;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_actions_token' limit 1;
  if coalesce(token, '') = '' then
    return null; -- no token saved yet: nothing to do
  end if;
  select net.http_post(
    url := 'https://api.github.com/repos/akour/hiredlight/actions/workflows/daily.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'sorted-engine-timer',
      'Content-Type', 'application/json'),
    body := jsonb_build_object('ref', 'main',
      'inputs', jsonb_build_object('force_refresh', case when force_refresh then 'true' else 'false' end)),
    timeout_milliseconds := 10000
  ) into request_id;
  return request_id;
end;
$$;

-- Only the database owner and the timer may call it; never the website's public or signed-in users.
revoke all on function public.start_engine_run(boolean) from public, anon, authenticated;

select cron.schedule('sorted-engine', '23,53 * * * *', $$select public.start_engine_run()$$);
select cron.schedule('sorted-collect', '5 0 * * *', $$select public.start_engine_run()$$);
