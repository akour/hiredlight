-- Public "Top 3 picks of the day" page (today.html). One row per day (Amman date), written by the engine.
-- Readable by anyone, including signed-out visitors; only the engine (service key) writes.
create table if not exists public.daily (
  day date primary key,
  picks jsonb not null default '[]',   -- [{url, title, company, location, mode, first_seen, why}]
  stats jsonb not null default '{}',   -- {open_jobs, companies, new_today}
  created_at timestamptz not null default now()
);
alter table public.daily enable row level security;
drop policy if exists daily_read on public.daily;
create policy daily_read on public.daily for select to anon, authenticated using (true);
