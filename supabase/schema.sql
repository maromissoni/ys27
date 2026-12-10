-- YS27 — baza za Supabase
-- Pokreni jednom: Supabase → SQL Editor → New query → zalijepi sve → Run.

-- 1) Tablica dizajna (svaki korisnik vidi samo svoje)
create table if not exists public.designs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null default 'Bez naslova',
  width       integer not null,
  height      integer not null,
  pages       jsonb not null default '[]'::jsonb,
  thumbnail   text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists designs_user_updated_idx on public.designs (user_id, updated_at desc);

alter table public.designs enable row level security;

drop policy if exists "Vlastiti dizajni - čitanje" on public.designs;
create policy "Vlastiti dizajni - čitanje" on public.designs
  for select using (auth.uid() = user_id);

drop policy if exists "Vlastiti dizajni - unos" on public.designs;
create policy "Vlastiti dizajni - unos" on public.designs
  for insert with check (auth.uid() = user_id);

drop policy if exists "Vlastiti dizajni - izmjena" on public.designs;
create policy "Vlastiti dizajni - izmjena" on public.designs
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Vlastiti dizajni - brisanje" on public.designs;
create policy "Vlastiti dizajni - brisanje" on public.designs
  for delete using (auth.uid() = user_id);

-- 2) Brendovi (palete, fontovi, logotipi, elementi) — svaki korisnik vidi samo svoje
create table if not exists public.brands (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null default 'Novi brend',
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.brands enable row level security;

drop policy if exists "Vlastiti brendovi" on public.brands;
create policy "Vlastiti brendovi" on public.brands
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Novi Supabase projekti ne daju automatski pristup novim tablicama — dodijeli ga prijavljenim korisnicima
-- (RLS pravila iznad i dalje ograničavaju svakoga na vlastite retke)
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.designs to authenticated;
grant select, insert, update, delete on table public.brands to authenticated;

-- 3) Spremnik za prenesene slike (javno čitanje da se slike mogu prikazati i izvesti,
--    ali svatko piše samo u svoju mapu: uploads/<user_id>/...)
insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', true)
on conflict (id) do nothing;

drop policy if exists "Prijenosi - čitanje" on storage.objects;
create policy "Prijenosi - čitanje" on storage.objects
  for select using (bucket_id = 'uploads');

drop policy if exists "Prijenosi - unos u vlastitu mapu" on storage.objects;
create policy "Prijenosi - unos u vlastitu mapu" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Prijenosi - brisanje vlastitih" on storage.objects;
create policy "Prijenosi - brisanje vlastitih" on storage.objects
  for delete to authenticated
  using (bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text);
