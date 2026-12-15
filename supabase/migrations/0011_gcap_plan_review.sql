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

-- Įkėlimų priskyrimas atsakingam ir peržiūros žyma (CHECK) + follow-up terminas.
alter table gcap_uploads add column if not exists assignee text;           -- Tomas, Jonas, Eduardas, Svajūnas, Vidas
alter table gcap_uploads add column if not exists due date;                -- iki kada peržiūrėti
alter table gcap_uploads add column if not exists status text not null default 'laukia'; -- laukia | perziureta | veiksmas | info
alter table gcap_uploads add column if not exists review_note text;        -- išvada / kas daroma toliau
alter table gcap_uploads add column if not exists reviewed_at timestamptz;
alter table gcap_uploads add column if not exists reviewer text;
-- Peržiūrą žymėti gali visi, kurie mato G-CAP (ne tik savininkas).
drop policy if exists "gu review" on gcap_uploads;
create policy "gu review" on gcap_uploads for update using (is_gcap()) with check (is_gcap());

-- Kategorija pagal statybas: dokumento tipas · elementas (pvz. „Brėžinys · Perdangos“, „Ataskaita · Gaisrinė sauga“).
alter table gcap_uploads add column if not exists category text;
