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

-- 4) Korisnička imena i administratori
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text not null unique,
  is_admin    boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "Profili - čitanje" on public.profiles;
create policy "Profili - čitanje" on public.profiles for select to authenticated using (true);
grant select on table public.profiles to authenticated;
-- (profili se ne mijenjaju izravno: stvara ih okidač, a mijenjaju admin funkcije)

create or replace function public.ys_clean_username(raw text) returns text
language sql immutable as $$
  select regexp_replace(lower(coalesce(raw, '')), '[^a-z0-9._-]', '', 'g');
$$;

create or replace function public.ys_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- Je li korisničko ime slobodno (koristi se kod registracije, i bez prijave)
create or replace function public.ys_username_available(name text) returns boolean
language sql stable security definer set search_path = public as $$
  select length(public.ys_clean_username(name)) >= 3
     and not exists (select 1 from public.profiles where username = public.ys_clean_username(name));
$$;

-- Novi korisnik → profil. Prvi korisnik s imenom "missonimaro" postaje administrator.
create or replace function public.ys_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; uname text; i int := 1;
begin
  base := public.ys_clean_username(coalesce(nullif(new.raw_user_meta_data ->> 'username', ''), split_part(new.email, '@', 1)));
  if length(base) < 3 then base := base || 'korisnik'; end if;
  uname := base;
  while exists (select 1 from public.profiles where username = uname) loop
    i := i + 1; uname := base || i;
  end loop;
  insert into public.profiles (id, username, is_admin)
  values (new.id, uname, uname = 'missonimaro' and not exists (select 1 from public.profiles where is_admin));
  return new;
end $$;

drop trigger if exists ys_on_auth_user_created on auth.users;
create trigger ys_on_auth_user_created after insert on auth.users
  for each row execute function public.ys_handle_new_user();

-- Profili za korisnike koji su postojali prije korisničkih imena
do $$
declare u record; base text; uname text; i int;
begin
  for u in select * from auth.users where id not in (select id from public.profiles) order by created_at loop
    base := public.ys_clean_username(coalesce(nullif(u.raw_user_meta_data ->> 'username', ''), split_part(u.email, '@', 1)));
    if length(base) < 3 then base := base || 'korisnik'; end if;
    uname := base; i := 1;
    while exists (select 1 from public.profiles where username = uname) or uname = 'missonimaro' loop
      i := i + 1; uname := base || i;
    end loop;
    insert into public.profiles (id, username) values (u.id, uname);
  end loop;
end $$;

-- 5) Projekti (kampanje) i članovi tima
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
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        text not null default 'editor',
  invited_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (project_id, user_id)
);

alter table public.designs add column if not exists project_id uuid references public.projects(id) on delete set null;
alter table public.designs add column if not exists status text not null default 'draft';
alter table public.designs add column if not exists publish_at date;
alter table public.designs add column if not exists channel text;
create index if not exists designs_project_idx on public.designs (project_id);

-- Tko smije u projekt: vlasnik, pozvani član ili administrator
create or replace function public.ys_can_access_project(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = pid and p.owner_id = auth.uid())
      or exists (select 1 from public.project_members m where m.project_id = pid and m.user_id = auth.uid())
      or public.ys_is_admin();
$$;

create or replace function public.ys_is_project_owner(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p where p.id = pid and p.owner_id = auth.uid())
      or public.ys_is_admin();
$$;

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
create policy "Projekti - brisanje" on public.projects for delete using (owner_id = auth.uid() or public.ys_is_admin());

drop policy if exists "Članovi - čitanje" on public.project_members;
create policy "Članovi - čitanje" on public.project_members for select using (public.ys_can_access_project(project_id));
drop policy if exists "Članovi - poziv" on public.project_members;
create policy "Članovi - poziv" on public.project_members for insert with check (public.ys_is_project_owner(project_id));
drop policy if exists "Članovi - uklanjanje" on public.project_members;
create policy "Članovi - uklanjanje" on public.project_members for delete
  using (public.ys_is_project_owner(project_id) or user_id = auth.uid());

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
grant select, insert, delete on table public.project_members to authenticated;

-- 6) Administratorske funkcije (rade samo za administratore)
create or replace function public.ys_admin_users()
returns table (id uuid, username text, email text, is_admin boolean, created_at timestamptz,
               last_sign_in_at timestamptz, designs bigint, projects bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.ys_is_admin() then raise exception 'Samo za administratore'; end if;
  return query
    select u.id, p.username, u.email::text, coalesce(p.is_admin, false), u.created_at, u.last_sign_in_at,
           (select count(*) from public.designs d where d.user_id = u.id),
           (select count(*) from public.projects pr where pr.owner_id = u.id)
    from auth.users u left join public.profiles p on p.id = u.id
    order by u.created_at;
end $$;

create or replace function public.ys_admin_projects()
returns table (id uuid, name text, owner_username text, designs bigint, members bigint, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.ys_is_admin() then raise exception 'Samo za administratore'; end if;
  return query
    select pr.id, pr.name, p.username,
           (select count(*) from public.designs d where d.project_id = pr.id),
           (select count(*) from public.project_members m where m.project_id = pr.id),
           pr.updated_at
    from public.projects pr left join public.profiles p on p.id = pr.owner_id
    order by pr.updated_at desc;
end $$;

create or replace function public.ys_admin_set_password(uid uuid, new_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.ys_is_admin() then raise exception 'Samo za administratore'; end if;
  if length(coalesce(new_password, '')) < 6 then raise exception 'Lozinka mora imati barem 6 znakova'; end if;
  update auth.users set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now()
  where id = uid;
end $$;

create or replace function public.ys_admin_set_admin(uid uuid, make_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.ys_is_admin() then raise exception 'Samo za administratore'; end if;
  if not make_admin and uid = auth.uid() then raise exception 'Ne možeš sebi ukloniti administratorska prava'; end if;
  update public.profiles set is_admin = make_admin where id = uid;
end $$;

create or replace function public.ys_admin_delete_user(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.ys_is_admin() then raise exception 'Samo za administratore'; end if;
  if uid = auth.uid() then raise exception 'Ne možeš obrisati vlastiti račun'; end if;
  delete from auth.users where id = uid;
end $$;

revoke all on function public.ys_is_admin() from public, anon;
revoke all on function public.ys_can_access_project(uuid) from public, anon;
revoke all on function public.ys_is_project_owner(uuid) from public, anon;
revoke all on function public.ys_admin_users() from public, anon;
revoke all on function public.ys_admin_projects() from public, anon;
revoke all on function public.ys_admin_set_password(uuid, text) from public, anon;
revoke all on function public.ys_admin_set_admin(uuid, boolean) from public, anon;
revoke all on function public.ys_admin_delete_user(uuid) from public, anon;
revoke all on function public.ys_handle_new_user() from public, anon, authenticated;
grant execute on function public.ys_is_admin() to authenticated;
grant execute on function public.ys_can_access_project(uuid) to authenticated;
grant execute on function public.ys_is_project_owner(uuid) to authenticated;
grant execute on function public.ys_admin_users() to authenticated;
grant execute on function public.ys_admin_projects() to authenticated;
grant execute on function public.ys_admin_set_password(uuid, text) to authenticated;
grant execute on function public.ys_admin_set_admin(uuid, boolean) to authenticated;
grant execute on function public.ys_admin_delete_user(uuid) to authenticated;
grant execute on function public.ys_username_available(text) to anon, authenticated;
-- YS27 — predlošci koje uređuju administratori, a vide ih svi korisnici.
-- Pokreni jednom u Supabase SQL Editoru (sigurno je pokrenuti i više puta).

create table if not exists public.templates (
  id uuid primary key default gen_random_uuid(),
  builtin_id text unique,                 -- ako je postavljeno: izmjena ili skrivanje ugrađenog predloška
  name text not null default 'Predložak',
  size text,
  width int not null default 1080,
  height int not null default 1080,
  pages jsonb not null default '[]'::jsonb,
  thumbnail text,
  hidden boolean not null default false,
  sort int not null default 0,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.templates enable row level security;

drop policy if exists "Predlošci - čitanje" on public.templates;
create policy "Predlošci - čitanje" on public.templates for select to anon, authenticated using (true);

drop policy if exists "Predlošci - unos (admin)" on public.templates;
create policy "Predlošci - unos (admin)" on public.templates for insert to authenticated with check (public.ys_is_admin());

drop policy if exists "Predlošci - izmjena (admin)" on public.templates;
create policy "Predlošci - izmjena (admin)" on public.templates for update to authenticated
  using (public.ys_is_admin()) with check (public.ys_is_admin());

drop policy if exists "Predlošci - brisanje (admin)" on public.templates;
create policy "Predlošci - brisanje (admin)" on public.templates for delete to authenticated using (public.ys_is_admin());

grant select on public.templates to anon, authenticated;
grant insert, update, delete on public.templates to authenticated;
-- YS27 — javni link samo za prezentaciju (gledanje bez prijave, bez uređivanja).
-- Pokreni jednom u Supabase SQL Editoru (sigurno je pokrenuti i više puta).

create table if not exists public.design_shares (
  token       uuid primary key default gen_random_uuid(),
  design_id   uuid not null unique references public.designs(id) on delete cascade,
  created_by  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

alter table public.design_shares enable row level security;

-- link smije vidjeti, napraviti i ukloniti samo onaj tko vidi/uređuje dizajn (vrijede pravila tablice designs)
drop policy if exists "Dijeljenje - čitanje" on public.design_shares;
create policy "Dijeljenje - čitanje" on public.design_shares for select to authenticated
  using (exists (select 1 from public.designs d where d.id = design_id));

drop policy if exists "Dijeljenje - unos" on public.design_shares;
create policy "Dijeljenje - unos" on public.design_shares for insert to authenticated
  with check (created_by = auth.uid() and exists (select 1 from public.designs d where d.id = design_id));

drop policy if exists "Dijeljenje - brisanje" on public.design_shares;
create policy "Dijeljenje - brisanje" on public.design_shares for delete to authenticated
  using (exists (select 1 from public.designs d where d.id = design_id));

grant select, insert, delete on public.design_shares to authenticated;

-- javno čitanje prezentacije preko tokena (samo naslov, veličina, stranice i prilagođeni fontovi vlasnika)
create or replace function public.ys_shared_presentation(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'title',  d.title,
    'width',  d.width,
    'height', d.height,
    'pages',  d.pages,
    'fonts',  coalesce((
      select jsonb_agg(f)
      from public.brands b, jsonb_array_elements(coalesce(b.data->'customFonts', '[]'::jsonb)) f
      where b.user_id = d.user_id
    ), '[]'::jsonb)
  )
  from public.design_shares s
  join public.designs d on d.id = s.design_id
  where s.token = p_token
$$;

revoke all on function public.ys_shared_presentation(uuid) from public;
grant execute on function public.ys_shared_presentation(uuid) to anon, authenticated;
