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
