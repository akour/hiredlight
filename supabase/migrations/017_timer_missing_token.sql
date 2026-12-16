-- The engine timer (015) quietly did nothing while the GitHub token was missing from the Vault, and pg_cron still
-- listed each tick as "succeeded". Now a tick without the token fails with a plain message, so the job history
-- shows the real state:
--   select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;
-- Same function otherwise; the schedules stay as they are.
create or replace function public.start_engine_run(force_refresh boolean default false)
returns bigint language plpgsql security definer set search_path = '' as $$
declare token text; request_id bigint;
begin
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_actions_token' limit 1;
  if coalesce(token, '') = '' then
    raise exception 'Engine not started: no GitHub token in the Vault (add a secret named github_actions_token)';
  end if;
  select net.http_post(
    url := 'https://api.github.com/repos/akour/hiredlight/actions/workflows/daily.yml/dispatches',
    headers := jsonb_build_object('Authorization', 'Bearer ' || token, 'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'sorted-engine-timer', 'Content-Type', 'application/json'),
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('force_refresh', case when force_refresh then 'true' else 'false' end)),
    timeout_milliseconds := 10000) into request_id;
  return request_id;
end; $$;
revoke all on function public.start_engine_run(boolean) from public, anon, authenticated;
