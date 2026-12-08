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
