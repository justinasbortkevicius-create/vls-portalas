-- Administravimo aplinka: darbų grafikas, tiekėjai, inventorius, gedimai, paštas ir siuntos.
-- Supabase → SQL Editor → įklijuoti visą tekstą → Run. Galima paleisti pakartotinai.

-- 1. Administratoriaus darbai (šablonai) ir jų atlikimas pagal laikotarpį
create table if not exists admin_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  area text not null default 'Kita',          -- Biuras ir ūkis, Pastatas, Dokumentai ir paštas, Pirkimai, Inventorius, Darbuotojai, Sąskaitos, Kita
  frequency text not null default 'Pagal poreikį'
    check (frequency in ('Kasdien','Kas savaitę','Kas mėnesį','Kas ketvirtį','Kas metus','Pagal poreikį')),
  due_day int,                                 -- mėnesio diena (kas mėnesį) arba savaitės diena 1–5 (kas savaitę)
  minutes int,                                 -- apytikslė trukmė
  instructions text,                           -- kaip daryti (žingsniai)
  owner_note text,                             -- kas tvirtina / kam pranešti
  active boolean not null default true,
  sort int not null default 100,
  created_at timestamptz not null default now()
);
create table if not exists admin_task_done (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references admin_tasks on delete cascade,
  period text not null,                        -- 2026-12-14 / 2026-W51 / 2026-12 / 2026-Q4 / 2026
  done_by uuid references auth.users default auth.uid(),
  done_at timestamptz not null default now(),
  comment text,
  unique (task_id, period)
);

-- 2. Tiekėjai ir perkamos paslaugos (su kontaktais)
create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,                               -- Pastatas, Valymas, Apsauga, Komunalinės, Kava ir maistas, Higiena ir kanceliarija, IT, Automobiliai, Kurjeriai, Kita
  service text,                                -- ką perkame
  contact_person text,
  phone text,
  email text,
  website text,
  how_to_order text,                           -- kaip užsakoma
  invoice_method text,                         -- kaip ateina sąskaita
  price_note text,                             -- kaina / tarifas
  approver text,                               -- kas tvirtina
  contract_id uuid references facility_contracts on delete set null,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Sutarčių papildomi laukai
alter table facility_contracts add column if not exists supplier_id uuid references suppliers on delete set null;
alter table facility_contracts add column if not exists contact text;
alter table facility_contracts add column if not exists notice_days int;
alter table facility_contracts add column if not exists termination_terms text;
alter table facility_contracts add column if not exists payment_frequency text;

-- 3. Inventorius: kompiuteriai, telefonai, monitoriai, raktai, kortelės ir kt.
create table if not exists inventory_items (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'Kita',           -- Kompiuteris, Monitorius, Telefonas, Planšetė, SIM kortelė, Spausdintuvas, Raktas, Prieigos kortelė, Baldai, Kita
  name text not null,                          -- modelis / aprašymas
  serial_no text,
  inventory_no text,
  purchase_date date,
  price_eur numeric,
  warranty_to date,
  supplier text,
  status text not null default 'Naudojamas' check (status in ('Naudojamas','Sandėlyje','Remonte','Nurašytas')),
  assigned_user uuid references auth.users on delete set null,
  assigned_name text,                          -- jei žmogus neturi portalo paskyros
  assigned_at date,
  location text,
  notes text,
  created_at timestamptz not null default now()
);
create table if not exists inventory_history (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references inventory_items on delete cascade,
  action text not null,                        -- Priskirta, Grąžinta, Remontas, Nurašyta, Pakeista
  person text,
  note text,
  at timestamptz not null default now(),
  by_user uuid references auth.users default auth.uid()
);

-- 4. Darbuotojų prašymai ir bėdos (kavos trūksta, stalas sulūžo, kompiuteris neveikia...)
create table if not exists service_requests (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'Kita',       -- Biuro prekės, Baldai ir patalpos, Kompiuteris ir IT, Pastatas, Kita
  title text not null,
  description text,
  location text,
  urgent boolean not null default false,
  status text not null default 'Nauja' check (status in ('Nauja','Priimta','Perduota','Atlikta','Atmesta')),
  routed_to text,                              -- kam nukreipta (tiekėjas, IT, vadovas)
  admin_note text,
  item_id uuid references inventory_items on delete set null,
  created_by uuid references auth.users default auth.uid(),
  created_by_name text,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

-- 5. Paštas ir siuntos
create table if not exists mail_log (
  id uuid primary key default gen_random_uuid(),
  date date not null default current_date,
  direction text not null check (direction in ('Gautas','Išsiųstas')),
  kind text not null default 'Laiškas',        -- Laiškas, Siunta, Dokumentas
  counterparty text,
  subject text,
  tracking text,
  handed_to text,                              -- kam perduota / kas siuntė
  file_path text,
  created_by uuid references auth.users default auth.uid(),
  created_at timestamptz not null default now()
);

alter table admin_tasks enable row level security;
alter table admin_task_done enable row level security;
alter table suppliers enable row level security;
alter table inventory_items enable row level security;
alter table inventory_history enable row level security;
alter table service_requests enable row level security;
alter table mail_log enable row level security;

-- Savininkas ir ūkio administratorius – viskas. Vadovai – skaito. Darbuotojas mato savo inventorių.
drop policy if exists "at all" on admin_tasks;
create policy "at all" on admin_tasks for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
drop policy if exists "atd all" on admin_task_done;
create policy "atd all" on admin_task_done for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
drop policy if exists "sup read" on suppliers;
create policy "sup read" on suppliers for select using (has_role('owner','facility_admin','manager','accounting'));
drop policy if exists "sup write" on suppliers;
create policy "sup write" on suppliers for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
drop policy if exists "inv items read" on inventory_items;
create policy "inv items read" on inventory_items for select using (has_role('owner','facility_admin','manager') or assigned_user = auth.uid());
drop policy if exists "inv items write" on inventory_items;
create policy "inv items write" on inventory_items for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
drop policy if exists "inv hist all" on inventory_history;
create policy "inv hist all" on inventory_history for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
drop policy if exists "req read" on service_requests;
create policy "req read" on service_requests for select using (created_by = auth.uid() or has_role('owner','facility_admin','manager'));
drop policy if exists "req create" on service_requests;
create policy "req create" on service_requests for insert with check (my_role() is not null and created_by = auth.uid());
drop policy if exists "req manage" on service_requests;
create policy "req manage" on service_requests for update using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
drop policy if exists "mail all" on mail_log;
create policy "mail all" on mail_log for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));

grant select, insert, update, delete on admin_tasks, admin_task_done, suppliers, inventory_items, inventory_history, service_requests, mail_log to authenticated;
grant all on admin_tasks, admin_task_done, suppliers, inventory_items, inventory_history, service_requests, mail_log to service_role;

-- Pašto skenų failai (aplankas pastas/)
drop policy if exists "files pastas admin" on storage.objects;
create policy "files pastas admin" on storage.objects for all
  using (bucket_id = 'files' and (storage.foldername(name))[1] = 'pastas' and has_role('owner','facility_admin'))
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = 'pastas' and has_role('owner','facility_admin'));

-- 6. Pradiniai duomenys: darbai iš L. Kumašovienės sąrašo „Pagal faktą“ (A grupė) ir jos minėti tiekėjai.
-- Dažniai ir terminai – pasiūlymas; minutės ir kontaktai bus užpildyti.
insert into admin_tasks (title, area, frequency, due_day, instructions, sort)
select * from (values
  ('Gaunamo ir siunčiamo pašto tvarkymas: registruoti, skenuoti, perduoti', 'Dokumentai ir paštas', 'Kasdien', null::int, 'Kiekvieną gautą ir išsiųstą laišką ar siuntą įrašyti skiltyje „Paštas ir siuntos“. Dokumentą nuskenuoti ir perduoti adresatui.', 10),
  ('Dokumentų registravimas ir elektroninis archyvavimas', 'Dokumentai ir paštas', 'Kasdien', null, null, 20),
  ('Naujų darbuotojų prašymų ir užsakymų peržiūra ir nukreipimas', 'Biuras ir ūkis', 'Kasdien', null, 'Administravimas → Prašymai: kiekvieną naują priimti, nukreipti (tiekėjui, IT, vadovui) arba atlikti. Užsakymai: Ūkis ir biuras.', 30),
  ('Patalpų valymo kokybės patikra (Ainava)', 'Pastatas', 'Kas savaitę', 1, 'Apeiti biurą. Pastabas perduoti valymo įmonei. Pastabas registruoti kaip prašymą.', 40),
  ('Kavos, maisto, vandens, higienos ir kanceliarijos prekių likučių patikra ir užsakymas', 'Pirkimai', 'Kas savaitę', 1, null, 50),
  ('Komunalinių paslaugų rodmenys (elektra, šildymas, vanduo)', 'Pastatas', 'Kas mėnesį', 1, null, 60),
  ('Tiekėjų sąskaitų įkėlimas apmokėjimui (komunalinės, valymas, apsauga, prekės)', 'Sąskaitos', 'Kas mėnesį', 5, 'Skiltis „Sąskaitos apmokėjimui“: įkelti kiekvieną sąskaitą. Tvirtina direktorius, apmoka buhalterija.', 70),
  ('Apsaugos įmonės (Ekskomisarai) kontrolė: aktai, signalizacijos įvykiai', 'Pastatas', 'Kas mėnesį', 10, null, 80),
  ('Sutarčių terminų peržiūra: kas baigiasi per 60 d.', 'Dokumentai ir paštas', 'Kas mėnesį', 15, 'Skiltis „Sutartys“: raudonai pažymėtas sutartis aptarti su direktoriumi.', 90),
  ('Inventoriaus sąrašo atnaujinimas: kas kam priskirta', 'Inventorius', 'Kas mėnesį', 20, null, 100),
  ('Metinė baldų ir technikos inventorizacija', 'Inventorius', 'Kas metus', null, null, 110),
  ('Pastato reikalai su savininku DarnuGroup ir aptarnavimo įmone Civicity', 'Pastatas', 'Pagal poreikį', null, null, 120),
  ('Pastato gedimų registravimas, remonto ir avarinių tarnybų koordinavimas', 'Pastatas', 'Pagal poreikį', null, 'Gedimus darbuotojai registruoja skiltyje „Pranešti apie bėdą“. Administratorius nukreipia atsakingai įmonei ir seka iki sutvarkymo.', 130),
  ('Siuntų (kurjeriai, paštas) išsiuntimas ir priėmimas', 'Dokumentai ir paštas', 'Pagal poreikį', null, null, 140),
  ('Dokumentų paruošimas direktoriaus parašui; įgaliojimai, pažymos, kopijos', 'Dokumentai ir paštas', 'Pagal poreikį', null, null, 150),
  ('Naujas darbuotojas: darbo vieta, įranga, raktai ir kortelės, supažindinimas su biuru', 'Darbuotojai', 'Pagal poreikį', null, 'Priskirti įrangą skiltyje „Inventorius“. Išduoti raktą ar kortelę ir užregistruoti.', 160),
  ('Išeinantis darbuotojas: įrangos, raktų ir kortelių grąžinimas', 'Darbuotojai', 'Pagal poreikį', null, 'Skiltyje „Inventorius“ pažymėti „Grąžinta“ visiems darbuotojui priskirtiems daiktams.', 170),
  ('Renginių ir vizitų organizavimas', 'Kita', 'Pagal poreikį', null, null, 180)
) v(title, area, frequency, due_day, instructions, sort)
where not exists (select 1 from admin_tasks);

insert into suppliers (name, category, service)
select * from (values
  ('DarnuGroup', 'Pastatas', 'Pastato savininkas'),
  ('Civicity', 'Pastatas', 'Pastato aptarnavimas'),
  ('Ainava', 'Valymas', 'Patalpų valymas'),
  ('Ekskomisarai', 'Apsauga', 'Biuro apsauga')
) v(name, category, service)
where not exists (select 1 from suppliers);
