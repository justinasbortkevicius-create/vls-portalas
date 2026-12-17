-- G-CAP: SAGAX failų rodyklė pokalbio asistentui („ar yra toks dokumentas?“).
-- Supabase → SQL Editor → įklijuoti → Run. Galima paleisti pakartotinai.
-- Pildo savininkas (SAGAX tikrinimas), skaito visi, kurie mato G-CAP (is_gcap).
create table if not exists gcap_files (
  id bigserial primary key,
  project text not null,                 -- VOLK, ALT, NIEN, BASIS
  path text not null,                    -- aplanko kelias SAGAX'e, pvz. 3_Design / A_SWECO / 99_Abgabe / 02_LPH3+ / 03_TGA
  name text not null,                    -- failo pavadinimas su plėtiniu
  modified timestamptz,
  uploader text,
  version text,
  seen_at timestamptz not null default now(),
  unique (project, path, name)
);
create index if not exists gcap_files_name on gcap_files (lower(name));
create index if not exists gcap_files_path on gcap_files (lower(path));

alter table gcap_files enable row level security;
drop policy if exists "gf read" on gcap_files;
create policy "gf read" on gcap_files for select using (is_gcap());
drop policy if exists "gf write" on gcap_files;
create policy "gf write" on gcap_files for all using (has_role('owner')) with check (has_role('owner'));
grant select, insert, update, delete on gcap_files to authenticated;
grant usage, select on sequence gcap_files_id_seq to authenticated;
