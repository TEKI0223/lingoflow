import type { Client } from '@libsql/client';
import { MIGRATIONS } from './schema';

/** Applies schema migrations the database has not seen yet, each in one transaction. */
export async function migrate(client: Client) {
  await client.execute(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version INTEGER PRIMARY KEY,
       name TEXT NOT NULL,
       applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
     )`,
  );
  const applied = new Set(
    (await client.execute('SELECT version FROM schema_migrations')).rows.map((r) =>
      Number(r.version),
    ),
  );
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    await client.batch(
      [
        ...migration.statements,
        {
          sql: 'INSERT INTO schema_migrations (version, name) VALUES (?, ?)',
          args: [migration.version, migration.name],
        },
      ],
      'write',
    );
    console.log(`[DB] Applied migration ${migration.version} ${migration.name}`);
  }
}
