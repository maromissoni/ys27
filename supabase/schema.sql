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

-- 4) Projekti (kampanje) i članovi tima
create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null default 'Nova kampanja',
  data        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.project_members (
  project_id  uuid not null references public.projects(id) on delete cascade,
  email       text not null,
  role        text not null default 'editor',
  invited_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (project_id, email)
);

alter table public.designs add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.designs add column if not exists status text not null default 'draft';
alter table public.designs add column if not exists publish_at date;
alter table public.designs add column if not exists channel text;
create index if not exists designs_project_idx on public.designs (project_id);

-- Tko smije u projekt: vlasnik ili član pozvan na svoj (potvrđeni) e-mail
create or replace function public.ys_can_access_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = pid and p.owner_id = auth.uid())
      or exists (select 1 from public.project_members m
                 where m.project_id = pid and lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;

create or replace function public.ys_is_project_owner(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = pid and p.owner_id = auth.uid());
$$;

revoke all on function public.ys_can_access_project(uuid) from public, anon;
revoke all on function public.ys_is_project_owner(uuid) from public, anon;
grant execute on function public.ys_can_access_project(uuid) to authenticated;
grant execute on function public.ys_is_project_owner(uuid) to authenticated;

alter table public.projects enable row level security;
alter table public.project_members enable row level security;

drop policy if exists "Projekti - čitanje" on public.projects;
create policy "Projekti - čitanje" on public.projects for select using (owner_id = auth.uid() or public.ys_can_access_project(id));
drop policy if exists "Projekti - unos" on public.projects;
create policy "Projekti - unos" on public.projects for insert with check (owner_id = auth.uid());
drop policy if exists "Projekti - izmjena" on public.projects;
create policy "Projekti - izmjena" on public.projects for update
  using (owner_id = auth.uid() or public.ys_can_access_project(id)) with check (owner_id = auth.uid() or public.ys_can_access_project(id));
drop policy if exists "Projekti - brisanje" on public.projects;
create policy "Projekti - brisanje" on public.projects for delete using (owner_id = auth.uid());

drop policy if exists "Članovi - čitanje" on public.project_members;
create policy "Članovi - čitanje" on public.project_members for select using (public.ys_can_access_project(project_id));
drop policy if exists "Članovi - poziv" on public.project_members;
create policy "Članovi - poziv" on public.project_members for insert with check (public.ys_is_project_owner(project_id));
drop policy if exists "Članovi - uklanjanje" on public.project_members;
create policy "Članovi - uklanjanje" on public.project_members for delete
  using (public.ys_is_project_owner(project_id) or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- Dizajni: vlastiti ILI dizajni projekta kojem imaš pristup
drop policy if exists "Vlastiti dizajni - čitanje" on public.designs;
create policy "Vlastiti dizajni - čitanje" on public.designs for select
  using (auth.uid() = user_id or (project_id is not null and public.ys_can_access_project(project_id)));
drop policy if exists "Vlastiti dizajni - unos" on public.designs;
create policy "Vlastiti dizajni - unos" on public.designs for insert
  with check (auth.uid() = user_id and (project_id is null or public.ys_can_access_project(project_id)));
drop policy if exists "Vlastiti dizajni - izmjena" on public.designs;
create policy "Vlastiti dizajni - izmjena" on public.designs for update
  using (auth.uid() = user_id or (project_id is not null and public.ys_can_access_project(project_id)))
  with check ((project_id is null and auth.uid() = user_id) or (project_id is not null and public.ys_can_access_project(project_id)));
drop policy if exists "Vlastiti dizajni - brisanje" on public.designs;
create policy "Vlastiti dizajni - brisanje" on public.designs for delete
  using (auth.uid() = user_id or (project_id is not null and public.ys_is_project_owner(project_id)));

-- Brend povezan s projektom smiju čitati (ne mijenjati) svi članovi projekta
drop policy if exists "Brendovi projekata - čitanje" on public.brands;
create policy "Brendovi projekata - čitanje" on public.brands for select
  using (exists (select 1 from public.projects p
                 where p.data ->> 'brandId' = brands.id::text and public.ys_can_access_project(p.id)));

grant select, insert, update, delete on table public.projects to authenticated;
grant select, insert, update, delete on table public.project_members to authenticated;
