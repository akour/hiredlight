-- Payments went live on 2026-12-07: drop subscriptions created by Dodo test-mode checkouts.
delete from public.subscriptions where test_mode = true;
