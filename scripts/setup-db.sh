#!/bin/sh
# Idempotent setup for a pre-existing PostgreSQL 16 database. Does not drop data.
set -eu
: "${POSTGRES_USER:?}"
: "${POSTGRES_DB:?}"
: "${DB_USER:?}"
: "${DB_PASSWORD:?}"
psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<'SQL'
\getenv app_user DB_USER
\getenv app_password DB_PASSWORD
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'app_user', :'app_password')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user') \gexec
SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'app_user', :'app_password') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'app_user') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'app_user') \gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I.%I TO %I', schemaname, tablename, :'app_user')
  FROM pg_tables WHERE schemaname='public' AND tablename IN
  ('users','exams','questions','options','exam_questions','attempts','submitted_answers','sessions') \gexec
SQL
