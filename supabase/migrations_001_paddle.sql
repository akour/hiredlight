-- Switch billing columns from Lemon Squeezy to a provider-neutral name (Paddle). Safe to run once.
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='subscriptions' and column_name='lemon_squeezy_customer_id') then
    alter table public.subscriptions rename column lemon_squeezy_customer_id to provider_customer_id;
    alter table public.subscriptions rename column lemon_squeezy_subscription_id to provider_subscription_id;
  end if;
end $$;
