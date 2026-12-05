-- Matches outside the person's chosen places stay, but are listed and emailed after the rest.
alter table public.matches add column if not exists outside boolean not null default false;
