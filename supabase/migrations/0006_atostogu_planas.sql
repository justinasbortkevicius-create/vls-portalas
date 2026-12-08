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
