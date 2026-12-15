-- service_role (portalo serverio raktas) teisės visoms lentelėms.
-- Be jų neišsaugomos skiltys (user_pages), neveikia kvietimai ir G-CAP įkėlimai.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;
