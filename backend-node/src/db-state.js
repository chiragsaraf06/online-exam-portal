import { readFileSync } from 'node:fs';
import { Client } from 'pg';

const vars = {};
for (const line of readFileSync(new URL('../../.env', import.meta.url), 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
  if (match) vars[match[1]] = match[2];
}
const db = new Client({ host: '127.0.0.1', port: Number(vars.DB_PORT || 5432),
  database: vars.POSTGRES_DB, user: vars.POSTGRES_USER, password: vars.POSTGRES_PASSWORD,
  options: '-c default_transaction_read_only=on' });
try {
  await db.connect();
  const version = await db.query('SHOW server_version');
  const tables = await db.query('SELECT count(*)::int AS count FROM pg_stat_user_tables');
  const roles = await db.query('SELECT count(*)::int AS count FROM pg_roles WHERE rolname IN ($1,$2)', ['app_user', 'app_owner']);
  console.log(JSON.stringify({ version: version.rows[0].server_version, userTables: tables.rows[0].count, applicationRoles: roles.rows[0].count }));
} catch (error) {
  console.error('Read-only database check failed:', error.code || error.name);
  process.exitCode = 1;
} finally {
  await db.end();
}
