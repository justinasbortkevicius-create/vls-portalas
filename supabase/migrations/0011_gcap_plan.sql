-- G-CAP: projektavimo darbų planas (HTML failas) – polapis /gcap/planas.
-- Supabase → SQL Editor → įklijuoti → Run. Galima paleisti pakartotinai.
-- Mato tie patys, kas mato G-CAP (is_gcap); keičia tik savininkas.
create table if not exists gcap_plan (
  id text primary key,                   -- 'ALT-NIEN' ir pan.
  title text not null,
  source text,                           -- iš kur (laiškas, autorius, data)
  revision text,
  html text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users default auth.uid()
);
alter table gcap_plan enable row level security;
drop policy if exists "gp read" on gcap_plan;
create policy "gp read" on gcap_plan for select using (is_gcap());
drop policy if exists "gp write" on gcap_plan;
create policy "gp write" on gcap_plan for all using (has_role('owner')) with check (has_role('owner'));
grant select, insert, update, delete on gcap_plan to authenticated;
