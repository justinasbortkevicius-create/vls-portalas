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
