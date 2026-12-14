-- Pardavimai: prieiga pardavimų vadybininkams ir savaitės momentinės kopijos progresui sekti.
-- Supabase → SQL Editor → įklijuoti visą tekstą → Run. Galima paleisti pakartotinai.

-- 1. Kas, be savininko / vadovo / akcininko, mato Pardavimų puslapį ir gali žymėti užduotis
create table if not exists sales_members (
  user_id uuid primary key references auth.users on delete cascade,
  added_by uuid references auth.users default auth.uid(),
  added_at timestamptz not null default now(),
  only_sales boolean not null default true   -- true: po prisijungimo mato TIK Pardavimų skiltį
);
alter table sales_members add column if not exists only_sales boolean not null default true;

-- 2. Savaitės pradžios būsena (sandorių stadijos, vertės, užduočių būsenos) – su ja lyginama penktadienį
create table if not exists sales_snapshots (
  week date primary key,                 -- savaitės pirmadienis
  taken_at timestamptz not null default now(),
  data jsonb not null
);

create or replace function is_sales() returns boolean language sql stable security definer set search_path = public as $$
  select has_role('owner','manager','shareholder') or exists (select 1 from sales_members where user_id = auth.uid())
$$;

alter table sales_members enable row level security;
alter table sales_snapshots enable row level security;

drop policy if exists "sm read" on sales_members;
create policy "sm read" on sales_members for select using (user_id = auth.uid() or has_role('owner'));
drop policy if exists "sm write" on sales_members;
create policy "sm write" on sales_members for all using (has_role('owner')) with check (has_role('owner'));

drop policy if exists "ss read" on sales_snapshots;
create policy "ss read" on sales_snapshots for select using (is_sales());
drop policy if exists "ss insert" on sales_snapshots;
create policy "ss insert" on sales_snapshots for insert with check (is_sales());

grant select, insert, update, delete on sales_members, sales_snapshots to authenticated;
grant execute on function is_sales() to authenticated;
