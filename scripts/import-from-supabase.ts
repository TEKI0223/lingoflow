/**
 * One-off: copy everything from the old Supabase project into the local
 * libSQL database. Reads Supabase only (never writes to it).
 *
 *   npm run db:import            # into .local/lingoflow.db (or LINGOFLOW_DB_URL)
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
 * Refuses to run if the target database already has users.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createClient as createLibsql, type InStatement } from '@libsql/client';
import { createClient as createSupabase } from '@supabase/supabase-js';
import { migrate } from '../lib/db/migrate';

process.loadEnvFile?.('.env.local');

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  process.exit(1);
}

const dbPath = path.join(process.cwd(), '.local', 'lingoflow.db');
const dbUrl = process.env.LINGOFLOW_DB_URL || `file:${dbPath}`;
if (!process.env.LINGOFLOW_DB_URL) mkdirSync(path.dirname(dbPath), { recursive: true });

const supabase = createSupabase(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = createLibsql({ url: dbUrl, authToken: process.env.TURSO_AUTH_TOKEN });

// Parents before children, so foreign keys hold.
const TABLES = [
  'videos',
  'transcripts',
  'user_vocabulary',
  'user_annotations',
  'user_progress',
  'user_dictations',
  'user_lookups',
] as const;

const PAGE = 1000;

async function fetchAll(table: string): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE) return rows;
  }
}

function toSqlite(column: string, value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'object') return JSON.stringify(value);
  const text = String(value);
  if (column.endsWith('_at')) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return text;
}

async function columnsOf(table: string): Promise<string[]> {
  const info = await db.execute(`PRAGMA table_info(${table})`);
  return info.rows.map((r) => String(r.name));
}

async function main() {
  await db.execute('PRAGMA foreign_keys = ON');
  await migrate(db);

  const existing = Number((await db.execute('SELECT COUNT(*) AS n FROM users')).rows[0].n);
  if (existing > 0) {
    console.error(`Target database already has ${existing} user(s); not importing again.`);
    process.exit(1);
  }

  // 1. Users: every Supabase account plus any user id the data refers to.
  const names = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`auth users: ${error.message}`);
    for (const u of data.users) {
      const meta = u.user_metadata as Record<string, unknown> | undefined;
      const name =
        (typeof meta?.name === 'string' && meta.name) ||
        (typeof meta?.full_name === 'string' && meta.full_name) ||
        u.email?.split('@')[0] ||
        'User';
      names.set(u.id, name);
    }
    if (data.users.length < 200) break;
  }

  const data = new Map<string, Record<string, unknown>[]>();
  for (const table of TABLES) data.set(table, await fetchAll(table));
  for (const rows of data.values()) {
    for (const row of rows) {
      const id = row.user_id;
      if (typeof id === 'string' && !names.has(id)) names.set(id, `User ${names.size + 1}`);
    }
  }

  const statements: InStatement[] = [...names].map(([id, name]) => ({
    sql: 'INSERT INTO users (id, name) VALUES (?, ?)',
    args: [id, name],
  }));

  // 2. Every table, same ids, only the columns the new schema has.
  const counts: string[] = [`users ${names.size}`];
  for (const table of TABLES) {
    const columns = await columnsOf(table);
    const rows = data.get(table) ?? [];
    for (const row of rows) {
      const present = columns.filter((c) => c in row);
      statements.push({
        sql: `INSERT INTO ${table} (${present.join(', ')}) VALUES (${present.map(() => '?').join(', ')})`,
        args: present.map((c) => toSqlite(c, row[c])),
      });
    }
    const skipped = rows[0] ? Object.keys(rows[0]).filter((c) => !columns.includes(c)) : [];
    counts.push(
      `${table} ${rows.length}` +
        (skipped.length ? ` (dropped columns: ${skipped.join(', ')})` : ''),
    );
  }

  // All or nothing.
  await db.batch(statements, 'write');
  console.log(`Imported into ${dbUrl.startsWith('file:') ? dbUrl : 'remote database'}:`);
  for (const line of counts) console.log(`  ${line}`);
  console.log(`Users: ${[...names.values()].join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
