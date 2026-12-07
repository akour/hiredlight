-- Faster signed-in page: read a person's matches best-first straight from an index,
-- and check "is this your row" once per query instead of once per row.
create index if not exists matches_user_score on public.matches (user_id, score desc);

drop policy if exists own_profile_read on public.profiles;
create policy own_profile_read on public.profiles for select using ((select auth.uid()) = user_id);
drop policy if exists own_profile_update on public.profiles;
create policy own_profile_update on public.profiles for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists own_matches_read on public.matches;
create policy own_matches_read on public.matches for select using ((select auth.uid()) = user_id);
drop policy if exists own_tracking_all on public.tracking;
create policy own_tracking_all on public.tracking for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
