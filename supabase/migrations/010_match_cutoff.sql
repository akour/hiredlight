-- Match cutoff 55 -> 60 (Sudo's Fix 1). Scores are now built from weighted parts and spread across
-- 0-99, so a 60 cutoff drops the weak partial matches that a flat 55 let through.
-- The settings_log trigger records this change. Admins can still change the value on the admin page.
update public.settings set value = '60'::jsonb where key = 'min_score';
