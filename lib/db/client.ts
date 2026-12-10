import 'server-only';

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createClient, type Client, type InArgs, type InStatement, type Row } from '@libsql/client';
import { migrate } from '@/lib/db/migrate';

/**
 * The app's database: a local SQLite file through libSQL (Turso's SQLite).
 * Set LINGOFLOW_DB_URL to use another file (`file:/path/to.db`) or a Turso
 * database (`libsql://…` with TURSO_AUTH_TOKEN).
 */
export const DEFAULT_DB_PATH = path.join(process.cwd(), '.local', 'lingoflow.db');

let clientPromise: Promise<Client> | null = null;

function databaseUrl(): string {
  const url = process.env.LINGOFLOW_DB_URL;
  if (url) return url;
  mkdirSync(path.dirname(DEFAULT_DB_PATH), { recursive: true });
  return `file:${DEFAULT_DB_PATH}`;
}

async function open(): Promise<Client> {
  const client = createClient({
    url: databaseUrl(),
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  if (client.protocol === 'file') {
    await client.execute('PRAGMA journal_mode = WAL');
    await client.execute('PRAGMA busy_timeout = 5000');
  }
  await client.execute('PRAGMA foreign_keys = ON');
  await migrate(client);
  return client;
}

export function getDb(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = open().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

/** Rows as plain objects. */
export async function queryAll<T>(sql: string, args: InArgs = []): Promise<T[]> {
  const db = await getDb();
  const result = await db.execute({ sql, args });
  return result.rows.map((row) => ({ ...row }) as unknown as T);
}

export async function queryOne<T>(sql: string, args: InArgs = []): Promise<T | null> {
  return (await queryAll<T>(sql, args))[0] ?? null;
}

/** Runs a write; returns the number of rows it changed. */
export async function run(sql: string, args: InArgs = []): Promise<number> {
  const db = await getDb();
  return (await db.execute({ sql, args })).rowsAffected;
}

/** Runs several writes in one transaction. */
export async function runBatch(statements: InStatement[]): Promise<void> {
  if (statements.length === 0) return;
  const db = await getDb();
  await db.batch(statements, 'write');
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}

/** JSON columns are stored as text. */
export function toJson(value: unknown): string | null {
  return value === undefined || value === null ? null : JSON.stringify(value);
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string' || value === '') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export type { Row };
