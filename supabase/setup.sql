-- VLS valdymo portalas: VISA duomenų bazės sąranka vienu kartu (naujam projektui).
-- Supabase → SQL Editor → įklijuoti visą tekstą → Run.

-- VLS valdymo portalas: rolės, HR, ūkis, kuras, veiksmų žurnalas
-- Paleisti Supabase SQL Editor'iuje vieną kartą.

create type app_role as enum ('owner','facility_admin','manager','hr','employee','shareholder','accounting');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  email text not null,
  full_name text,
  role app_role not null default 'employee',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Naujas vartotojas automatiškai gauna profilį su role 'employee'.
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, full_name) values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create function my_role() returns app_role language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active
$$;
create function has_role(variadic roles app_role[]) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(my_role() = any(roles), false)
$$;

-- Veiksmų žurnalas: kas ką peržiūrėjo ir keitė.
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references auth.users,
  action text not null,       -- view / create / update / delete / role_change / invite
  object text not null,       -- pvz. hr_employees
  object_id text,
  details jsonb
);

-- HR
create table hr_employees (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users,
  full_name text not null,
  position text,
  level int,
  start_date date,
  email text,
  phone text,
  notes text,
  active boolean not null default true
);
create table hr_leave_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users default auth.uid(),
  type text not null default 'Kasmetinės atostogos',
  date_from date not null,
  date_to date not null,
  comment text,
  status text not null default 'Pateikta' check (status in ('Pateikta','Patvirtinta','Atmesta')),
  decided_by uuid references auth.users,
  created_at timestamptz not null default now()
);

-- Ūkis ir biuras
create table facility_contracts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  counterparty text,
  category text,              -- nuoma, komunalinės, valymas, IT, automobiliai, kita
  valid_from date,
  valid_to date,
  monthly_eur numeric,
  file_path text,
  notes text,
  created_at timestamptz not null default now()
);
create table facility_orders (
  id uuid primary key default gen_random_uuid(),
  item text not null,          -- pvz. kava
  quantity text,
  supplier text,
  requested_by uuid references auth.users default auth.uid(),
  status text not null default 'Reikia užsakyti' check (status in ('Reikia užsakyti','Užsakyta','Gauta','Atšaukta')),
  amount_eur numeric,
  created_at timestamptz not null default now()
);

-- Kuras
create table fuel_reports (
  id uuid primary key default gen_random_uuid(),
  period text not null,        -- pvz. 2026-11
  vehicle text,
  driver text,
  liters numeric,
  amount_eur numeric,
  km numeric,
  file_path text,
  uploaded_by uuid references auth.users default auth.uid(),
  created_at timestamptz not null default now()
);

alter table profiles enable row level security;
alter table audit_log enable row level security;
alter table hr_employees enable row level security;
alter table hr_leave_requests enable row level security;
alter table facility_contracts enable row level security;
alter table facility_orders enable row level security;
alter table fuel_reports enable row level security;

-- profiles: kiekvienas mato save; savininkas ir ūkio admin mato visus; roles keičia tik savininkas (per serverį).
create policy "profiles self" on profiles for select using (id = auth.uid() or has_role('owner','facility_admin','hr'));
create policy "profiles owner write" on profiles for update using (has_role('owner'));

-- audit_log: rašo bet kuris prisijungęs (tik savo vardu), skaito tik savininkas.
create policy "audit insert" on audit_log for insert with check (user_id = auth.uid());
create policy "audit read" on audit_log for select using (has_role('owner'));

-- HR: tik HR ir savininkas; darbuotojas mato savo kortelę.
create policy "hr emp read" on hr_employees for select using (has_role('owner','hr') or user_id = auth.uid());
create policy "hr emp write" on hr_employees for all using (has_role('owner','hr')) with check (has_role('owner','hr'));
create policy "leave read" on hr_leave_requests for select using (has_role('owner','hr','manager') or user_id = auth.uid());
create policy "leave create" on hr_leave_requests for insert with check (user_id = auth.uid());
create policy "leave decide" on hr_leave_requests for update using (has_role('owner','hr'));

-- Ūkis: savininkas ir ūkio admin rašo; vadovai skaito; užsakymą (pvz. kavos) gali pateikti visi darbuotojai.
create policy "contracts read" on facility_contracts for select using (has_role('owner','facility_admin','manager'));
create policy "contracts write" on facility_contracts for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
create policy "orders read" on facility_orders for select using (has_role('owner','facility_admin','manager','hr','employee'));
create policy "orders create" on facility_orders for insert with check (has_role('owner','facility_admin','manager','hr','employee'));
create policy "orders manage" on facility_orders for update using (has_role('owner','facility_admin'));

-- Kuras: savininkas ir ūkio admin rašo ir skaito; vadovai skaito.
create policy "fuel read" on fuel_reports for select using (has_role('owner','facility_admin','manager'));
create policy "fuel write" on fuel_reports for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));

-- Failų saugykla (privati): kuro ataskaitos ir ūkio sutartys.
insert into storage.buckets (id, name, public) values ('files', 'files', false) on conflict do nothing;
create policy "files fuel" on storage.objects for all
  using (bucket_id = 'files' and (storage.foldername(name))[1] in ('kuras','sutartys') and has_role('owner','facility_admin'))
  with check (bucket_id = 'files' and (storage.foldername(name))[1] in ('kuras','sutartys') and has_role('owner','facility_admin'));
create policy "files read managers" on storage.objects for select
  using (bucket_id = 'files' and (storage.foldername(name))[1] in ('kuras','sutartys') and has_role('manager'));


-- Buhalterijos rolė, sąskaitos apmokėjimui, buhalterija mato patvirtintas atostogas.
-- Paleisti po 0001_init.sql ir 0002a_role_accounting.sql (atskirai, nes nauja rolė turi būti įrašyta prieš ją naudojant).


create table invoices (
  id uuid primary key default gen_random_uuid(),
  uploaded_by uuid not null references auth.users default auth.uid(),
  supplier text not null,
  number text,
  amount_eur numeric,
  due_date date,
  purpose text,                 -- už ką / kuriam projektui
  file_path text,
  status text not null default 'Pateikta' check (status in ('Pateikta','Patvirtinta','Atmesta','Apmokėta')),
  approved_by uuid references auth.users,
  approved_at timestamptz,
  paid_at timestamptz,
  comment text,
  created_at timestamptz not null default now()
);
alter table invoices enable row level security;

-- Pateikti gali kiekvienas aktyvus vartotojas (savo vardu).
create policy "inv create" on invoices for insert with check (uploaded_by = auth.uid() and my_role() is not null);
-- Mato: pateikėjas savo; savininkas ir vadovai visas; buhalterija – patvirtintas ir apmokėtas.
create policy "inv read" on invoices for select using (
  uploaded_by = auth.uid() or has_role('owner','manager')
  or (has_role('accounting') and status in ('Patvirtinta','Apmokėta')));
-- Tvirtina savininkas ir vadovai; buhalterija pažymi apmokėtas.
create policy "inv approve" on invoices for update using (has_role('owner','manager') or (has_role('accounting') and status in ('Patvirtinta','Apmokėta')));

-- Buhalterija mato patvirtintus atostogų prašymus (darbo užmokesčiui).
create policy "leave accounting" on hr_leave_requests for select using (has_role('accounting') and status = 'Patvirtinta');
-- Buhalterija mato vartotojų vardus.
create policy "profiles accounting" on profiles for select using (has_role('accounting'));

-- Sąskaitų failai: įkelti gali visi aktyvūs, skaityti – savininkas, vadovai, buhalterija ir pats įkėlėjas.
create policy "files inv upload" on storage.objects for insert
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = 'saskaitos' and my_role() is not null);
create policy "files inv read" on storage.objects for select
  using (bucket_id = 'files' and (storage.foldername(name))[1] = 'saskaitos' and (has_role('owner','manager','accounting') or owner = auth.uid()));

-- Buhalterija mato ir gali pateikti biuro užsakymus.
create policy "orders accounting read" on facility_orders for select using (has_role('accounting'));
create policy "orders accounting create" on facility_orders for insert with check (has_role('accounting'));

-- Nauji Supabase projektai lentelių teisių automatiškai neduoda. Prieigą vis tiek riboja RLS taisyklės.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;

-- Projektų biudžetai (valandos ir EUR). Projektas identifikuojamas Monday įrašo ID.
create table if not exists project_budgets (
  monday_id text primary key,
  projektas text not null,
  biudzetas_val numeric,
  biudzetas_eur numeric,
  pastabos text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table project_budgets enable row level security;
create policy "budgets read" on project_budgets for select using (has_role('owner','manager','shareholder'));
create policy "budgets write" on project_budgets for all using (has_role('owner','manager')) with check (has_role('owner','manager'));
grant select, insert, update, delete on project_budgets to authenticated;
grant all on project_budgets to service_role;
-- Kuras: automobiliai, prieigos, kuro kvitai, kelionės, mėnesio kelionės lapai.
-- Prieiga: savininkas, ūkio admin ir buhalterija mato visus automobilius; kiti – tik tuos, prie kurių priskirti.

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique,          -- valst. nr.
  make text not null,                  -- markė, modelis
  fuel_type text,                      -- Benzinas / Dyzelinas / ...
  tank_l numeric,
  norm_l100 numeric,                   -- patvirtinta kuro norma l/100 km
  odo_start numeric,                   -- rida, nuo kurios pradedama skaičiuoti
  driver_name text,                    -- vairuotojas kelionės lape
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table vehicle_users (
  vehicle_id uuid not null references vehicles on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (vehicle_id, user_id)
);

create table fuel_receipts (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles on delete cascade,
  date date,
  doc_no text,
  fuel_type text,
  liters numeric,
  amount_eur numeric,
  station text,
  file_path text,
  checked boolean not null default false,   -- žmogus patikrino nuskaitytus duomenis
  ai_note text,
  created_by uuid references auth.users default auth.uid(),
  created_at timestamptz not null default now()
);

create table trips (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles on delete cascade,
  date date not null,
  route text not null,
  purpose text,
  km numeric not null,
  created_by uuid references auth.users default auth.uid(),
  created_at timestamptz not null default now()
);

create table trip_sheets (
  vehicle_id uuid not null references vehicles on delete cascade,
  period text not null,                 -- 2026-11
  fuel_start_l numeric,
  fuel_end_l numeric,
  odo_start numeric,                    -- jei reikia pataisyti ridą mėnesio pradžioje
  updated_at timestamptz not null default now(),
  primary key (vehicle_id, period)
);

create or replace function can_vehicle(v uuid) returns boolean language sql stable security definer set search_path = public as $$
  select has_role('owner','facility_admin','accounting')
      or exists (select 1 from vehicle_users where vehicle_id = v and user_id = auth.uid());
$$;

alter table vehicles enable row level security;
alter table vehicle_users enable row level security;
alter table fuel_receipts enable row level security;
alter table trips enable row level security;
alter table trip_sheets enable row level security;

create policy "veh read" on vehicles for select using (can_vehicle(id));
create policy "veh admin" on vehicles for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
create policy "vu read" on vehicle_users for select using (user_id = auth.uid() or has_role('owner','facility_admin','accounting'));
create policy "vu admin" on vehicle_users for all using (has_role('owner','facility_admin')) with check (has_role('owner','facility_admin'));
create policy "rcp all" on fuel_receipts for all using (can_vehicle(vehicle_id)) with check (can_vehicle(vehicle_id));
create policy "trip all" on trips for all using (can_vehicle(vehicle_id)) with check (can_vehicle(vehicle_id));
create policy "sheet all" on trip_sheets for all using (can_vehicle(vehicle_id)) with check (can_vehicle(vehicle_id));

-- Kvitų failai: kvitai/<automobilio id>/...
create policy "files kvitai" on storage.objects for all
  using (bucket_id = 'files' and (storage.foldername(name))[1] = 'kvitai' and can_vehicle(((storage.foldername(name))[2])::uuid))
  with check (bucket_id = 'files' and (storage.foldername(name))[1] = 'kvitai' and can_vehicle(((storage.foldername(name))[2])::uuid));

grant all on vehicles, vehicle_users, fuel_receipts, trips, trip_sheets to authenticated, service_role;
grant execute on function can_vehicle(uuid) to authenticated, service_role;

-- Pradiniai automobiliai (duomenys iš 2026-11 kelionės lapo; Golf duomenys – reikia nurodyti).
insert into vehicles (plate, make, fuel_type, tank_l, norm_l100, driver_name) values
  ('NYC 212', 'Mercedes Benz', 'Benzinas', 65, 9.5, 'Justinas Bortkevičius'),
  ('ED 0328', 'VW Golf', null, null, null, null)
on conflict (plate) do nothing;

-- 2026-11 NYC 212 duomenys iš įkelto kelionės lapo (kad gruodis tęstų ridą).
update vehicles set odo_start = 82079.9 where plate = 'NYC 212' and odo_start is null;
insert into fuel_receipts (vehicle_id, date, doc_no, fuel_type, liters, checked, ai_note)
select v.id, x.d::date, x.n, 'Benzinas', x.l, true, 'Perkelta iš 2026-11 Excel'
from vehicles v, (values ('2026-11-03','1139667',35.22),('2026-11-09','900076',36.15),('2026-11-12','502212',60.28),
  ('2026-11-16','1048016',58.45),('2026-11-20','364484',37.47),('2026-11-30','914511',24.3)) as x(d,n,l)
where v.plate = 'NYC 212' and not exists (select 1 from fuel_receipts r where r.vehicle_id = v.id and r.doc_no = x.n);
insert into trips (vehicle_id, date, route, km)
select v.id, x.d::date, x.r, x.k
from vehicles v, (values ('2026-11-03','Vilnius – Kaunas – Vilnius',198),('2026-11-09','Vilnius – Naujoji Akmenė – Vilnius',476),
  ('2026-11-12','Vilnius – Šiauliai – Vilnius',412),('2026-11-16','Vilnius – Klaipėda – Vilnius',614),
  ('2026-11-20','Vilnius – Naujoji Akmenė – Vilnius',476),('2026-11-30','Vilnius – Naujoji Akmenė – Vilnius',476)) as x(d,r,k)
where v.plate = 'NYC 212' and not exists (select 1 from trips t where t.vehicle_id = v.id and t.date = x.d::date);
insert into trip_sheets (vehicle_id, period, fuel_start_l, fuel_end_l)
select id, '2026-11', 0, 0 from vehicles where plate = 'NYC 212' on conflict do nothing;

-- Atostogų planavimas (pagal Google Sheets „2027 m. atostogų grafikas“).
-- Darbuotojas planuoja savo atostogas (pagrindinės ≥10 d.d. + kitos), pasirenka pavaduojantį;
-- vadovas/HR mato suvestinę, konfliktus ir tvirtina.

alter table hr_employees add column if not exists grupe text;
alter table hr_employees add column if not exists eil int;

create table if not exists leave_groups (name text primary key, min_working int not null default 0, eil int);
create table if not exists holidays (date date primary key, name text not null);
create table if not exists leave_settings (key text primary key, value text);

create table if not exists leave_plan (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references hr_employees on delete cascade,
  part int not null check (part in (1,2,3)),     -- 1 pagrindinės, 2 kitos, 3 dar vienos
  date_from date not null,
  date_to date not null check (date_to >= date_from),
  substitute_id uuid references hr_employees on delete set null,
  status text not null default 'Pateikta' check (status in ('Pateikta','Patvirtinta','Atmesta')),
  comment text,
  updated_by uuid references auth.users default auth.uid(),
  updated_at timestamptz not null default now()
);
create index if not exists leave_plan_emp on leave_plan(employee_id);

-- Ar prisijungęs vartotojas yra šis darbuotojas (pagal susiejimą arba el. paštą).
create or replace function is_me_employee(e uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from hr_employees h left join profiles p on p.id = auth.uid()
    where h.id = e and (h.user_id = auth.uid() or (h.email is not null and lower(h.email) = lower(p.email))));
$$;
-- Sąrašas be asmens kontaktų: vardas, grupė, pareigybė – visiems (pavaduojančio pasirinkimui ir grafikui).
create or replace function leave_people() returns table (id uuid, full_name text, grupe text, pareigybe text, eil int, user_id uuid, email text)
language sql stable security definer set search_path = public as $$
  select h.id, h.full_name, h.grupe, h.position, h.eil, h.user_id,
    case when has_role('owner','hr','manager') then h.email end
  from hr_employees h where h.active and my_role() is not null order by h.eil nulls last, h.full_name;
$$;

alter table leave_groups enable row level security;
alter table holidays enable row level security;
alter table leave_settings enable row level security;
alter table leave_plan enable row level security;

create policy "lg read" on leave_groups for select using (my_role() is not null);
create policy "lg write" on leave_groups for all using (has_role('owner','hr')) with check (has_role('owner','hr'));
create policy "hol read" on holidays for select using (my_role() is not null);
create policy "hol write" on holidays for all using (has_role('owner','hr')) with check (has_role('owner','hr'));
create policy "ls read" on leave_settings for select using (my_role() is not null);
create policy "ls write" on leave_settings for all using (has_role('owner','hr')) with check (has_role('owner','hr'));
-- Grafiką (tik datas) mato visi darbuotojai – kaip bendrame Google lape.
create policy "lp read" on leave_plan for select using (my_role() is not null);
create policy "lp own" on leave_plan for all using (is_me_employee(employee_id) and status <> 'Patvirtinta') with check (is_me_employee(employee_id) and status = 'Pateikta');
create policy "lp admin" on leave_plan for all using (has_role('owner','hr','manager')) with check (has_role('owner','hr','manager'));

grant all on leave_groups, holidays, leave_settings, leave_plan to authenticated, service_role;
grant execute on function is_me_employee(uuid), leave_people() to authenticated, service_role;

insert into leave_settings values ('min_main_days','10'), ('deadline','2026-12-23') on conflict do nothing;
-- Minimumai – PRIELAIDA (laukia Justino patvirtinimo), keičiami portale.
insert into leave_groups values ('Vadovybė',0,1), ('Projektinė grupė',1,2), ('Konstruktoriai',1,3) on conflict do nothing;
insert into holidays values
  ('2026-12-24', 'Kūčios'),
  ('2026-12-25', 'Kalėdos'),
  ('2026-12-26', 'Kalėdos'),
  ('2027-01-01', 'Naujieji metai'),
  ('2027-02-16', 'Valstybės atkūrimo diena'),
  ('2027-03-11', 'Nepriklausomybės atkūrimo diena'),
  ('2027-03-28', 'Velykos'),
  ('2027-03-29', 'Velykų antroji diena'),
  ('2027-05-01', 'Tarptautinė darbo diena'),
  ('2027-05-02', 'Motinos diena'),
  ('2027-06-06', 'Tėvo diena'),
  ('2027-06-24', 'Joninės'),
  ('2027-07-06', 'Valstybės diena'),
  ('2027-08-15', 'Žolinė'),
  ('2027-11-01', 'Visų šventųjų diena'),
  ('2027-11-02', 'Vėlinės'),
  ('2027-12-24', 'Kūčios'),
  ('2027-12-25', 'Kalėdos'),
  ('2027-12-26', 'Kalėdos')
on conflict do nothing;

-- Darbuotojai ir 2026-12-08 Google lape suvesti planai.
insert into hr_employees (full_name, position, grupe, eil) select 'Justinas Bortkevičius', 'Direktorius', 'Vadovybė', 1 where not exists (select 1 from hr_employees where full_name = 'Justinas Bortkevičius');
update hr_employees set grupe = coalesce(grupe, 'Vadovybė'), eil = coalesce(eil, 1) where full_name = 'Justinas Bortkevičius';
insert into hr_employees (full_name, position, grupe, eil) select 'Tomas Gečys', 'Projektų vadovas', 'Projektinė grupė', 2 where not exists (select 1 from hr_employees where full_name = 'Tomas Gečys');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 2) where full_name = 'Tomas Gečys';
insert into hr_employees (full_name, position, grupe, eil) select 'Rūta Mosteikytė', 'Projektų vadovas', 'Projektinė grupė', 3 where not exists (select 1 from hr_employees where full_name = 'Rūta Mosteikytė');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 3) where full_name = 'Rūta Mosteikytė';
insert into hr_employees (full_name, position, grupe, eil) select 'Gediminas Meškauskas', 'Projektų vadovas', 'Projektinė grupė', 4 where not exists (select 1 from hr_employees where full_name = 'Gediminas Meškauskas');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 4) where full_name = 'Gediminas Meškauskas';
insert into hr_employees (full_name, position, grupe, eil) select 'Vidas Turauskis', 'Projektų vadovas', 'Projektinė grupė', 5 where not exists (select 1 from hr_employees where full_name = 'Vidas Turauskis');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 5) where full_name = 'Vidas Turauskis';
insert into hr_employees (full_name, position, grupe, eil) select 'Jurgita Stanienė', 'Projektų vadovas', 'Projektinė grupė', 6 where not exists (select 1 from hr_employees where full_name = 'Jurgita Stanienė');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 6) where full_name = 'Jurgita Stanienė';
insert into hr_employees (full_name, position, grupe, eil) select 'Gabrielė Kanapeckaitė', 'Projektų vadovas', 'Projektinė grupė', 7 where not exists (select 1 from hr_employees where full_name = 'Gabrielė Kanapeckaitė');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 7) where full_name = 'Gabrielė Kanapeckaitė';
insert into hr_employees (full_name, position, grupe, eil) select 'Emilis Garsdal', 'Projektų vadovas', 'Projektinė grupė', 8 where not exists (select 1 from hr_employees where full_name = 'Emilis Garsdal');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 8) where full_name = 'Emilis Garsdal';
insert into hr_employees (full_name, position, grupe, eil) select 'Larisa Kumašovienė', 'Projektų vadybininkas', 'Projektinė grupė', 9 where not exists (select 1 from hr_employees where full_name = 'Larisa Kumašovienė');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 9) where full_name = 'Larisa Kumašovienė';
insert into hr_employees (full_name, position, grupe, eil) select 'Svajūnas Sandaras', 'Projektavimo grupės vadovas', 'Projektinė grupė', 10 where not exists (select 1 from hr_employees where full_name = 'Svajūnas Sandaras');
update hr_employees set grupe = coalesce(grupe, 'Projektinė grupė'), eil = coalesce(eil, 10) where full_name = 'Svajūnas Sandaras';
insert into hr_employees (full_name, position, grupe, eil) select 'Jonas Putrimas', 'Inžinierius-konstruktorius', 'Konstruktoriai', 11 where not exists (select 1 from hr_employees where full_name = 'Jonas Putrimas');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 11) where full_name = 'Jonas Putrimas';
insert into hr_employees (full_name, position, grupe, eil) select 'Irmantas Pipiras', 'Inžinierius-konstruktorius', 'Konstruktoriai', 12 where not exists (select 1 from hr_employees where full_name = 'Irmantas Pipiras');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 12) where full_name = 'Irmantas Pipiras';
insert into hr_employees (full_name, position, grupe, eil) select 'Eduardas Banuševičius', 'Inžinierius-konstruktorius', 'Konstruktoriai', 13 where not exists (select 1 from hr_employees where full_name = 'Eduardas Banuševičius');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 13) where full_name = 'Eduardas Banuševičius';
insert into hr_employees (full_name, position, grupe, eil) select 'Titas Misevičius', 'Inžinierius-konstruktorius', 'Konstruktoriai', 14 where not exists (select 1 from hr_employees where full_name = 'Titas Misevičius');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 14) where full_name = 'Titas Misevičius';
insert into hr_employees (full_name, position, grupe, eil) select 'Orestas Matevičius', 'Inžinierius-konstruktorius', 'Konstruktoriai', 15 where not exists (select 1 from hr_employees where full_name = 'Orestas Matevičius');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 15) where full_name = 'Orestas Matevičius';
insert into hr_employees (full_name, position, grupe, eil) select 'Eglė Lūžienė', 'Inžinierius-konstruktorius', 'Konstruktoriai', 16 where not exists (select 1 from hr_employees where full_name = 'Eglė Lūžienė');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 16) where full_name = 'Eglė Lūžienė';
insert into hr_employees (full_name, position, grupe, eil) select 'Liudas Jurevičius', 'Inžinierius-konstruktorius', 'Konstruktoriai', 17 where not exists (select 1 from hr_employees where full_name = 'Liudas Jurevičius');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 17) where full_name = 'Liudas Jurevičius';
insert into hr_employees (full_name, position, grupe, eil) select 'Mantas Kėbla', 'Inžinierius-konstruktorius', 'Konstruktoriai', 18 where not exists (select 1 from hr_employees where full_name = 'Mantas Kėbla');
update hr_employees set grupe = coalesce(grupe, 'Konstruktoriai'), eil = coalesce(eil, 18) where full_name = 'Mantas Kėbla';
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-06-13', '2027-06-30', (select id from hr_employees where full_name = 'Tomas Gečys' limit 1) from hr_employees e where e.full_name = 'Justinas Bortkevičius' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 2, '2026-12-27', '2026-12-31', (select id from hr_employees where full_name = 'Tomas Gečys' limit 1) from hr_employees e where e.full_name = 'Justinas Bortkevičius' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 2);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-07-26', '2027-08-06', (select id from hr_employees where full_name = 'Jonas Putrimas' limit 1) from hr_employees e where e.full_name = 'Tomas Gečys' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-09-13', '2027-09-27', (select id from hr_employees where full_name = 'Gediminas Meškauskas' limit 1) from hr_employees e where e.full_name = 'Rūta Mosteikytė' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-05-03', '2027-05-15', (select id from hr_employees where full_name = 'Jurgita Stanienė' limit 1) from hr_employees e where e.full_name = 'Gediminas Meškauskas' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-05-17', '2027-05-28', (select id from hr_employees where full_name = 'Gediminas Meškauskas' limit 1) from hr_employees e where e.full_name = 'Jurgita Stanienė' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 2, '2027-09-20', '2027-10-01', (select id from hr_employees where full_name = 'Gediminas Meškauskas' limit 1) from hr_employees e where e.full_name = 'Jurgita Stanienė' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 2);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 2, '2026-12-14', '2026-12-16', (select id from hr_employees where full_name = 'Svajūnas Sandaras' limit 1) from hr_employees e where e.full_name = 'Gabrielė Kanapeckaitė' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 2);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-10-05', '2027-10-26', (select id from hr_employees where full_name = 'Gediminas Meškauskas' limit 1) from hr_employees e where e.full_name = 'Emilis Garsdal' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-08-09', '2027-08-20', (select id from hr_employees where full_name = 'Eduardas Banuševičius' limit 1) from hr_employees e where e.full_name = 'Jonas Putrimas' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 2, '2026-12-21', '2026-12-31', (select id from hr_employees where full_name = 'Eduardas Banuševičius' limit 1) from hr_employees e where e.full_name = 'Jonas Putrimas' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 2);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-04-16', '2027-04-29', (select id from hr_employees where full_name = 'Titas Misevičius' limit 1) from hr_employees e where e.full_name = 'Irmantas Pipiras' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 2, '2027-08-16', '2027-08-20', (select id from hr_employees where full_name = 'Titas Misevičius' limit 1) from hr_employees e where e.full_name = 'Irmantas Pipiras' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 2);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-07-05', '2027-07-19', (select id from hr_employees where full_name = 'Jonas Putrimas' limit 1) from hr_employees e where e.full_name = 'Eduardas Banuševičius' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-08-02', '2027-08-13', (select id from hr_employees where full_name = 'Irmantas Pipiras' limit 1) from hr_employees e where e.full_name = 'Titas Misevičius' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 2, '2027-03-15', '2027-03-19', (select id from hr_employees where full_name = 'Irmantas Pipiras' limit 1) from hr_employees e where e.full_name = 'Titas Misevičius' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 2);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-07-19', '2027-07-30', (select id from hr_employees where full_name = 'Liudas Jurevičius' limit 1) from hr_employees e where e.full_name = 'Orestas Matevičius' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);
insert into leave_plan (employee_id, part, date_from, date_to, substitute_id) select e.id, 1, '2027-07-05', '2027-07-20', (select id from hr_employees where full_name = 'Mantas Kėbla' limit 1) from hr_employees e where e.full_name = 'Eglė Lūžienė' and not exists (select 1 from leave_plan l where l.employee_id = e.id and l.part = 1);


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


-- ===== 0008_pardavimai.sql =====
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


-- ===== G-CAP (0009_gcap.sql) =====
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


-- ===== G-CAP planas ir peržiūra (0011_gcap_plan_review.sql) =====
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

-- ===== G-CAP failų rodyklė pokalbiui (0012_gcap_chat.sql) =====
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

-- ===== 0013_saskaitu_kategorijos.sql =====
-- Sąskaitos: kategorijos ir projektas, tvirtintojai (vienas ar keli), apmokėjimo būdas, ūkio administratoriaus prieiga.
-- Supabase → SQL Editor → įklijuoti visą tekstą → Run. Galima paleisti pakartotinai.

-- 1. Nauji sąskaitos laukai
alter table invoices add column if not exists category text;          -- žr. src/lib/invoiceCategories.ts
alter table invoices add column if not exists project text;           -- kai kategorija – projektas
alter table invoices add column if not exists paid_method text;       -- Pavedimu / Kortele
alter table invoices add column if not exists paid_by uuid references auth.users;
alter table invoices drop constraint if exists invoices_paid_method_check;
alter table invoices add constraint invoices_paid_method_check check (paid_method is null or paid_method in ('Pavedimu','Kortele'));

-- 2. Kas tvirtina sąskaitas (savininkas pažymi žmones skiltyje Finansai)
alter table profiles add column if not exists invoice_approver boolean not null default false;
-- Pradžiai: savininkas (Justinas) ir Ingrida, jei jau turi paskyrą. Vėliau keičiama portale.
update profiles set invoice_approver = true where not invoice_approver
  and not exists (select 1 from profiles where invoice_approver and role <> 'owner')
  and (role = 'owner' or full_name ilike 'ingrid%' or email ilike 'ingrid%');

create or replace function is_invoice_approver() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select invoice_approver from profiles where id = auth.uid() and active), false)
$$;

-- Kiekvieno tvirtintojo patvirtinimas atskirai
create table if not exists invoice_approvals (
  invoice_id uuid not null references invoices on delete cascade,
  user_id uuid not null references auth.users default auth.uid(),
  approved_at timestamptz not null default now(),
  primary key (invoice_id, user_id)
);
alter table invoice_approvals enable row level security;
drop policy if exists "ia read" on invoice_approvals;
create policy "ia read" on invoice_approvals for select using (my_role() is not null);
drop policy if exists "ia write" on invoice_approvals;
create policy "ia write" on invoice_approvals for all using (user_id = auth.uid() and is_invoice_approver()) with check (user_id = auth.uid() and is_invoice_approver());
grant select, insert, delete on invoice_approvals to authenticated;
grant all on invoice_approvals to service_role;

-- Taisyklė: 'all' – reikia visų tvirtintojų, 'any' – pakanka vieno
create table if not exists finance_settings (
  id int primary key default 1 check (id = 1),
  approval_rule text not null default 'all' check (approval_rule in ('all','any')),
  updated_at timestamptz not null default now()
);
insert into finance_settings (id) values (1) on conflict do nothing;
alter table finance_settings enable row level security;
drop policy if exists "fs read" on finance_settings;
create policy "fs read" on finance_settings for select using (my_role() is not null);
drop policy if exists "fs write" on finance_settings;
create policy "fs write" on finance_settings for update using (has_role('owner'));
grant select, update on finance_settings to authenticated;
grant all on finance_settings to service_role;

-- Savininkas gali pažymėti tvirtintojus (profiles owner write jau leidžia). Tvirtintojų vardus mato visi.
drop policy if exists "profiles approvers" on profiles;
create policy "profiles approvers" on profiles for select using (invoice_approver and my_role() is not null);

-- 3. Sąskaitų matomumas ir keitimas: + ūkio administratorius ir tvirtintojai
drop policy if exists "inv read" on invoices;
create policy "inv read" on invoices for select using (
  uploaded_by = auth.uid() or has_role('owner','manager','facility_admin') or is_invoice_approver()
  or (has_role('accounting') and status in ('Patvirtinta','Apmokėta')));
drop policy if exists "inv approve" on invoices;
create policy "inv approve" on invoices for update using (
  has_role('owner','facility_admin') or is_invoice_approver()
  or (has_role('accounting') and status in ('Patvirtinta','Apmokėta'))
  or (uploaded_by = auth.uid() and status = 'Pateikta'))
  with check (
  has_role('owner','facility_admin','accounting') or is_invoice_approver()
  or (uploaded_by = auth.uid() and status = 'Pateikta'));

drop policy if exists "files inv read" on storage.objects;
create policy "files inv read" on storage.objects for select
  using (bucket_id = 'files' and (storage.foldername(name))[1] = 'saskaitos'
    and (has_role('owner','manager','accounting','facility_admin') or is_invoice_approver() or owner = auth.uid()));

-- ===== 0014_isankstines.sql =====
-- Sąskaitos: žymė „išankstinė“. Apmokėjimas (paid_at) gali būti pažymėtas ir prieš patvirtinimą (pvz. kortele).
-- Supabase → SQL Editor → Run. Galima paleisti pakartotinai.
alter table invoices add column if not exists is_prepayment boolean not null default false;

-- ===== 0015_sutartys.sql =====
-- Sutartys: atskira skiltis, kiekviena sutartis gali būti susieta su tiekėju (facility_contracts.supplier_id).
-- Galima paleisti pakartotinai.
alter table facility_contracts add column if not exists supplier_id uuid references suppliers on delete set null;
update facility_contracts c set supplier_id = s.id from suppliers s where s.contract_id = c.id and c.supplier_id is null;
