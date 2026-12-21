-- Sąskaitos: žymė „išankstinė“. Apmokėjimas (paid_at) gali būti pažymėtas ir prieš patvirtinimą (pvz. kortele).
-- Supabase → SQL Editor → Run. Galima paleisti pakartotinai.
alter table invoices add column if not exists is_prepayment boolean not null default false;
