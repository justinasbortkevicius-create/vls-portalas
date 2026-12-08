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
