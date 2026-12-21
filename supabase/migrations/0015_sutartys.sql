-- Sutartys: atskira skiltis, kiekviena sutartis gali būti susieta su tiekėju (facility_contracts.supplier_id).
-- Galima paleisti pakartotinai.
alter table facility_contracts add column if not exists supplier_id uuid references suppliers on delete set null;
update facility_contracts c set supplier_id = s.id from suppliers s where s.contract_id = c.id and c.supplier_id is null;
