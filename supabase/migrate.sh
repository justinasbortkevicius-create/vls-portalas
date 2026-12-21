#!/usr/bin/env bash
# Paleidžia dar nepaleistas supabase/migrations/*.sql į DB ($SUPABASE_DB_URL).
# Paleistos įrašomos į lentelę schema_migrations. Pirmą kartą migracijos iki .baseline
# (jau paleistos rankiniu būdu per setup.sql) tik pažymimos, nevykdomos.
set -euo pipefail
: "${SUPABASE_DB_URL:?Nėra SUPABASE_DB_URL}"
cd "$(dirname "$0")/migrations"
PSQL=(psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q -X)

"${PSQL[@]}" -c "create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now());
revoke all on public.schema_migrations from anon, authenticated;"

count=$("${PSQL[@]}" -tAc "select count(*) from public.schema_migrations")
if [ "$count" = "0" ] && [ -f .baseline ]; then
  base=$(tr -d '[:space:]' < .baseline)
  for f in *.sql; do
    if [[ "${f%%_*}" < "$base" || "${f%%_*}" == "$base" ]]; then
      "${PSQL[@]}" -c "insert into public.schema_migrations(name) values ('$f') on conflict do nothing"
      echo "pažymėta kaip jau paleista: $f"
    fi
  done
fi

for f in *.sql; do
  done_=$("${PSQL[@]}" -tAc "select 1 from public.schema_migrations where name = '$f'")
  [ "$done_" = "1" ] && continue
  echo "paleidžiama: $f"
  "${PSQL[@]}" -1 -f "$f"
  "${PSQL[@]}" -c "insert into public.schema_migrations(name) values ('$f')"
done
echo "Migracijos atnaujintos."
