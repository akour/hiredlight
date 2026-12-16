-- One email per person per day (Ahmed, Dec 16): every morning email, including "no new jobs today", is logged here
-- with the person's own local date. The engine adds the row before sending, so a second run the same day (or two
-- runs at once) can't send twice. Only the engine (service role) reads or writes it: row security is on with no
-- policies. Deleting an account deletes its rows (cascade). Additive: the engine works before and after this runs.
create table if not exists public.email_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  kind text not null default 'jobs' check (kind in ('jobs', 'none')),
  sent_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.email_log enable row level security;
create index if not exists email_log_sent_at on public.email_log (sent_at);
