-- G-CAP Inland: projekto būklė iš SAGAX (FEPS), įkėlimų žurnalas ir tikrinimų istorija.
-- Supabase → SQL Editor → įklijuoti visą tekstą → Run. Galima paleisti pakartotinai.
-- Mato: savininkas, vadovai ir žmonės, kuriems savininkas priskyrė skiltį '/gcap'. Keičia tik savininkas.

-- 1. Skilties būklė (objektai, LPH, Design Freeze matrica, komanda, klausimai, pokyčiai) – vienas JSON įrašas
create table if not exists gcap_state (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users default auth.uid()
);

-- 2. Kas naujo įkelta SAGAX (po vieną įrašą aplankui ir įkėlimo laikui)
create table if not exists gcap_uploads (
  id bigserial primary key,
  project text not null,                 -- VOLK, ALT, NIEN, BASIS
  folder text not null,
  uploaded_at timestamptz not null,
  uploader text,
  files int not null default 1,
  examples text,
  summary text,                          -- ką dokumentas keičia / kam aktualu
  audience text,                         -- statika, konstrukcijos/SEMA, kaina, visi
  seen_at timestamptz not null default now(),
  unique (project, folder, uploaded_at)
);
create index if not exists gcap_uploads_time on gcap_uploads (uploaded_at desc);

-- 3. Tikrinimų istorija (3 kartus per darbo dieną)
create table if not exists gcap_checks (
  id bigserial primary key,
  checked_at timestamptz not null default now(),
  new_items int not null default 0,
  summary text,
  ok boolean not null default true       -- false: SAGAX nepasiekiamas / reikia prisijungti
);

-- Skilčių prieiga pagal žmogų (tas pats kaip 0008; sukuriama, jei 0008 dar nepaleista)
create table if not exists user_pages (
  user_id uuid primary key references auth.users on delete cascade,
  pages text[] not null default '{}',
  updated_by uuid references auth.users default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table user_pages enable row level security;
drop policy if exists "up read" on user_pages;
create policy "up read" on user_pages for select using (user_id = auth.uid() or has_role('owner','facility_admin'));
drop policy if exists "up write" on user_pages;
create policy "up write" on user_pages for all using (has_role('owner')) with check (has_role('owner'));
grant select, insert, update, delete on user_pages to authenticated;

create or replace function is_gcap() returns boolean language sql stable security definer set search_path = public as $$
  select has_role('owner','manager')
      or exists (select 1 from user_pages where user_id = auth.uid() and '/gcap' = any(pages))
$$;

alter table gcap_state enable row level security;
alter table gcap_uploads enable row level security;
alter table gcap_checks enable row level security;

drop policy if exists "gs read" on gcap_state;
create policy "gs read" on gcap_state for select using (is_gcap());
drop policy if exists "gs write" on gcap_state;
create policy "gs write" on gcap_state for all using (has_role('owner')) with check (has_role('owner'));

drop policy if exists "gu read" on gcap_uploads;
create policy "gu read" on gcap_uploads for select using (is_gcap());
drop policy if exists "gu write" on gcap_uploads;
create policy "gu write" on gcap_uploads for all using (has_role('owner')) with check (has_role('owner'));

drop policy if exists "gc read" on gcap_checks;
create policy "gc read" on gcap_checks for select using (is_gcap());
drop policy if exists "gc write" on gcap_checks;
create policy "gc write" on gcap_checks for all using (has_role('owner')) with check (has_role('owner'));

grant select, insert, update, delete on gcap_state, gcap_uploads, gcap_checks to authenticated;
grant usage, select on sequence gcap_uploads_id_seq, gcap_checks_id_seq to authenticated;
grant execute on function is_gcap() to authenticated;
