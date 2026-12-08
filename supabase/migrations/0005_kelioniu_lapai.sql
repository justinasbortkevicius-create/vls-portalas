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
