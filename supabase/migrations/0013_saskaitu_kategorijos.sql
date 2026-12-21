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
