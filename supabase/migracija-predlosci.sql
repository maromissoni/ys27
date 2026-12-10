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
