-- Sorted database (Supabase, free tier). Run once in the Supabase SQL editor.
-- Every business decision lives in public.settings, changed from the admin dashboard and logged.

create extension if not exists pgcrypto;

-- ---------- People ----------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  titles text[] not null default '{}',
  locations text[] not null default '{}',
  remote_only boolean not null default false,
  seniority text not null default '' check (seniority in ('', 'entry', 'mid', 'senior', 'lead', 'director')),
  include_words text[] not null default '{}',
  exclude_words text[] not null default '{}',
  alert_channel text not null default 'both' check (alert_channel in ('email', 'web', 'both')),
  email_hour smallint not null default 8 check (email_hour between 0 and 23),
  timezone text not null default 'UTC',
  emails_paused boolean not null default false,
  resume_path text,
  resume_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider_customer_id text unique,
  provider_subscription_id text unique,
  status text not null default 'none',
  current_period_end timestamptz,
  trial_ends_at timestamptz,
  test_mode boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- ---------- Jobs ----------
create table if not exists public.companies (
  id bigint generated always as identity primary key,
  name text not null,
  source_type text not null check (source_type in ('greenhouse','lever','ashby','workable','smartrecruiters','workday','custom')),
  source_url text not null unique,
  industry text not null default '',
  active boolean not null default true,
  last_run_at timestamptz,
  last_ok boolean,
  last_jobs integer,
  last_error text
);

create table if not exists public.jobs (
  url text primary key,
  title text not null,
  company text not null,
  location text not null default '',
  mode text not null default 'onsite',
  source_type text not null default '',
  content text not null default '',
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  open boolean not null default true
);
create index if not exists jobs_open_first_seen on public.jobs (open, first_seen desc);

create table if not exists public.matches ( -- see migrations/002 for "outside"
  user_id uuid references auth.users(id) on delete cascade,
  job_url text references public.jobs(url) on delete cascade,
  score smallint not null,
  why text not null default '',
  created_at timestamptz not null default now(),
  emailed_at timestamptz,
  primary key (user_id, job_url)
);
create index if not exists matches_user_score on public.matches (user_id, score desc);

create table if not exists public.tracking (
  user_id uuid references auth.users(id) on delete cascade,
  job_url text references public.jobs(url) on delete cascade,
  status text not null check (status in ('saved','applied','interviewing','offer','hired','rejected','not_relevant')),
  updated_at timestamptz not null default now(),
  applied_at timestamptz, -- migrations/006
  primary key (user_id, job_url)
);
-- public.notes (private note per job): see migrations/006

create table if not exists public.runs (
  id bigint generated always as identity primary key,
  kind text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  report jsonb not null default '{}'
);

-- ---------- Admin settings ----------
create table if not exists public.settings (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_at timestamptz not null default now(),
  updated_by uuid
);

create table if not exists public.settings_log (
  id bigint generated always as identity primary key,
  key text not null,
  old_value jsonb,
  new_value jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

insert into public.settings (key, value, description) values
  ('free_tier_enabled', 'true', 'Free tier on or off'),
  ('free_tier_daily_matches', '3', 'Matches a free user sees per day'),
  ('trial_enabled', 'false', 'Free trial on or off'),
  ('trial_days', '7', 'Trial length in days'),
  ('trial_card_required', 'false', 'Card needed to start the trial'),
  ('price_monthly_usd', '9', 'Monthly price shown and charged (USD)'),
  ('email_job_cap', '10', 'Jobs shown in each email; the rest link to the website'),
  ('freshness_days', '30', 'Skip jobs first seen longer ago than this'),
  ('min_score', '55', 'Minimum match score'),
  ('email_daily_limit', '95', 'Stop sending after this many emails a day (Resend free tier is 100)'),
  ('markets', '["Everywhere (English)"]', 'Active markets'),
  ('sources_enabled', '{"greenhouse":true,"lever":true,"ashby":true,"workable":true,"smartrecruiters":true,"workday":true,"custom":true}', 'Job sources on or off'),
  ('synonyms', to_jsonb('machine learning engineer = machine learning, ml engineer, applied scientist, ai engineer, ai platform engineer
ai product manager = product manager, product management, technical program manager, product builder
ai marketing manager = product marketing, marketing manager, growth, seo, content manager
software engineer = developer, software developer, programmer, engineer
registered nurse = nurse, rn, staff nurse
teacher = educator, instructor, tutor'::text), 'Job title synonyms, one per line: title = other words')
on conflict (key) do nothing;

-- ---------- Helpers ----------
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- Admin writes need two-factor login (Supabase MFA, assurance level aal2).
create or replace function public.is_strong_admin() returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create or replace function public.log_setting_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.value is distinct from old.value then
    insert into public.settings_log (key, old_value, new_value, changed_by) values (new.key, old.value, new.value, auth.uid());
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists settings_audit on public.settings;
create trigger settings_audit before update on public.settings for each row execute function public.log_setting_change();

-- New users get a profile row automatically.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email, name) values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Admin: business numbers. Hires is the headline.
create or replace function public.admin_metrics(days integer default 30) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return jsonb_build_object(
    'hires', (select count(*) from tracking where status = 'hired' and updated_at > now() - make_interval(days => days)),
    'hires_all_time', (select count(*) from tracking where status = 'hired'),
    'signups', (select count(*) from profiles where created_at > now() - make_interval(days => days)),
    'users', (select count(*) from profiles),
    'paying', (select count(*) from subscriptions where status = 'active'),
    'paid_trials', (select count(*) from subscriptions where status = 'on_trial'),
    'cancelled', (select count(*) from subscriptions where status in ('cancelled','expired') and updated_at > now() - make_interval(days => days)),
    'applications', (select count(*) from tracking where status in ('applied','interviewing','offer','hired') and updated_at > now() - make_interval(days => days)),
    'open_jobs', (select count(*) from jobs where open),
    'emails_today', (select count(*) from matches where emailed_at::date = now()::date),
    'last_run', (select report || jsonb_build_object('kind', kind, 'finished_at', finished_at) from runs order by id desc limit 1)
  );
end $$;

-- Admin: find users by email.
create or replace function public.admin_find_users(q text) returns table (user_id uuid, email text, name text, created_at timestamptz, status text, trial_ends_at timestamptz, titles text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  return query select p.user_id, p.email, p.name, p.created_at, coalesce(s.status, 'none'), s.trial_ends_at, p.titles
    from profiles p left join subscriptions s using (user_id)
    where p.email ilike '%' || q || '%' order by p.created_at desc limit 50;
end $$;

-- Admin: extend someone's access by N days (recorded as an app-granted trial).
create or replace function public.admin_extend_trial(target uuid, extra_days integer) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_strong_admin() then raise exception 'two-factor admin login required'; end if;
  insert into subscriptions (user_id, status, trial_ends_at) values (target, 'on_trial', now() + make_interval(days => extra_days))
  on conflict (user_id) do update set
    trial_ends_at = greatest(coalesce(subscriptions.trial_ends_at, now()), now()) + make_interval(days => extra_days),
    status = case when subscriptions.status in ('active') then subscriptions.status else 'on_trial' end,
    updated_at = now();
  insert into settings_log (key, old_value, new_value, changed_by) values ('user:' || target, null, jsonb_build_object('extend_trial_days', extra_days), auth.uid());
end $$;

-- ---------- Row-level security ----------
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.admins enable row level security;
alter table public.companies enable row level security;
alter table public.jobs enable row level security;
alter table public.matches enable row level security;
alter table public.tracking enable row level security;
alter table public.runs enable row level security;
alter table public.settings enable row level security;
alter table public.settings_log enable row level security;

drop policy if exists own_profile_read on public.profiles;
create policy own_profile_read on public.profiles for select using ((select auth.uid()) = user_id);
drop policy if exists own_profile_update on public.profiles;
create policy own_profile_update on public.profiles for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists own_subscription_read on public.subscriptions;
create policy own_subscription_read on public.subscriptions for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists admins_read_self on public.admins;
create policy admins_read_self on public.admins for select using (auth.uid() = user_id);

drop policy if exists jobs_read on public.jobs;
create policy jobs_read on public.jobs for select to authenticated using (true);

drop policy if exists own_matches_read on public.matches;
create policy own_matches_read on public.matches for select using ((select auth.uid()) = user_id);

drop policy if exists own_tracking_all on public.tracking;
create policy own_tracking_all on public.tracking for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Settings: anyone can read (the pricing page needs them); only two-factor admins can change them.
drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select using (true);
drop policy if exists settings_admin_update on public.settings;
create policy settings_admin_update on public.settings for update using (public.is_strong_admin()) with check (public.is_strong_admin());

drop policy if exists settings_log_admin_read on public.settings_log;
create policy settings_log_admin_read on public.settings_log for select using (public.is_admin());

drop policy if exists companies_admin_read on public.companies;
create policy companies_admin_read on public.companies for select using (public.is_admin());
drop policy if exists companies_admin_write on public.companies;
create policy companies_admin_write on public.companies for all using (public.is_strong_admin()) with check (public.is_strong_admin());

drop policy if exists runs_admin_read on public.runs;
create policy runs_admin_read on public.runs for select using (public.is_admin());

-- ---------- Private resume storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880, array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain'])
on conflict (id) do update set public = false, file_size_limit = 5242880,
  allowed_mime_types = array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','text/plain'];

drop policy if exists resumes_own_read on storage.objects;
create policy resumes_own_read on storage.objects for select to authenticated using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists resumes_own_insert on storage.objects;
create policy resumes_own_insert on storage.objects for insert to authenticated with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists resumes_own_update on storage.objects;
create policy resumes_own_update on storage.objects for update to authenticated using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists resumes_own_delete on storage.objects;
create policy resumes_own_delete on storage.objects for delete to authenticated using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Access for the website (row-level security above still decides which rows) ----------
grant usage on schema public to anon, authenticated;
grant select on public.settings to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.admin_metrics(integer), public.admin_find_users(text), public.admin_extend_trial(uuid, integer), public.is_admin(), public.is_strong_admin() to authenticated;
revoke execute on function public.admin_metrics(integer), public.admin_find_users(text), public.admin_extend_trial(uuid, integer) from anon;
