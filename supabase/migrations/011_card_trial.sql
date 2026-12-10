-- 3-day free trial with a card (Ahmed, 10 Dec). The card is taken at sign-up, nothing is charged for
-- 3 days, then the full plan starts automatically. Checkout already passes trial_period_days when
-- trial_enabled and trial_card_required are both on, so this only changes settings.
-- The settings_log trigger records each change. Admins can switch the trial off on the admin page.
update public.settings set value = 'true'::jsonb where key = 'trial_enabled';
update public.settings set value = 'true'::jsonb where key = 'trial_card_required';
update public.settings set value = '3'::jsonb where key = 'trial_days';
