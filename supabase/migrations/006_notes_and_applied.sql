-- Job tracker: when someone marked a job applied (for Dot's follow-up nudges and the weekly progress line),
-- and a private note per job.
alter table public.tracking add column if not exists applied_at timestamptz;
update public.tracking set applied_at = updated_at
  where applied_at is null and status in ('applied','interviewing','offer','hired');

create table if not exists public.notes (
  user_id uuid references auth.users(id) on delete cascade,
  job_url text references public.jobs(url) on delete cascade,
  body text not null default '' check (char_length(body) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (user_id, job_url)
);
alter table public.notes enable row level security;
drop policy if exists own_notes_all on public.notes;
create policy own_notes_all on public.notes for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
