-- No free trial (Ahmed, 8 Dec). Turns the trial off everywhere it's used: homepage, sign-up, the engine and checkout.
-- The setting stays, so the trial can be switched back on from the admin page.
insert into public.settings_log (key, old_value, new_value, changed_by)
  select key, value, 'false'::jsonb, null from public.settings where key = 'trial_enabled' and value <> 'false'::jsonb;
update public.settings set value = 'false'::jsonb where key = 'trial_enabled';
