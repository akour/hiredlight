-- Thumbs up or down on a match (Sudo's plan item 5). One vote per person per job. The reason the person
-- saw is kept with the vote, so the team can see which reasons people find useful.
-- Deleting an account deletes its votes (cascade).
create table if not exists public.match_feedback (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_url text not null,
  vote smallint not null check (vote in (-1, 1)),
  score int,
  why text,
  created_at timestamptz not null default now(),
  primary key (user_id, job_url)
);
alter table public.match_feedback enable row level security;
drop policy if exists "own match feedback" on public.match_feedback;
create policy "own match feedback" on public.match_feedback for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
