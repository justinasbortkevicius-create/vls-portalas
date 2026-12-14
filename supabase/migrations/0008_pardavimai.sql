-- Skilčių prieiga pagal žmogų + Pardavimų savaitės momentinės kopijos.
-- Supabase → SQL Editor → įklijuoti visą tekstą → Run. Galima paleisti pakartotinai.

-- 1. Kurias portalo skiltis žmogus mato. Nėra įrašo – mato pagal rolę. Yra įrašas – mato TIK išvardintas.
create table if not exists user_pages (
  user_id uuid primary key references auth.users on delete cascade,
  pages text[] not null default '{}',          -- pvz. {'/pardavimai'}
  updated_by uuid references auth.users default auth.uid(),
  updated_at timestamptz not null default now()
);

-- 2. Pardavimų savaitės pradžios būsena (stadijos, vertės, užduotys) – su ja lyginama penktadienį
create table if not exists sales_snapshots (
  week date primary key,                       -- savaitės pirmadienis
  taken_at timestamptz not null default now(),
  data jsonb not null
);

create or replace function is_sales() returns boolean language sql stable security definer set search_path = public as $$
  select has_role('owner','manager','shareholder')
      or exists (select 1 from user_pages where user_id = auth.uid() and '/pardavimai' = any(pages))
$$;

alter table user_pages enable row level security;
alter table sales_snapshots enable row level security;

drop policy if exists "up read" on user_pages;
create policy "up read" on user_pages for select using (user_id = auth.uid() or has_role('owner','facility_admin'));
drop policy if exists "up write" on user_pages;
create policy "up write" on user_pages for all using (has_role('owner')) with check (has_role('owner'));

drop policy if exists "ss read" on sales_snapshots;
create policy "ss read" on sales_snapshots for select using (is_sales());
drop policy if exists "ss insert" on sales_snapshots;
create policy "ss insert" on sales_snapshots for insert with check (is_sales());

grant select, insert, update, delete on user_pages, sales_snapshots to authenticated;
grant execute on function is_sales() to authenticated;
