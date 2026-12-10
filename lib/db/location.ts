import { mkdirSync } from 'node:fs';
import path from 'node:path';

/** Where the database lives. Shared by the app, scripts and backups (no server-only imports). */
export const DEFAULT_DB_PATH = path.join(process.cwd(), '.local', 'lingoflow.db');

export function databaseUrl(): string {
  const url = process.env.LINGOFLOW_DB_URL;
  if (url) return url;
  mkdirSync(path.dirname(DEFAULT_DB_PATH), { recursive: true });
  return `file:${DEFAULT_DB_PATH}`;
}

/** The local file behind the database, or null for a remote (Turso) database. */
export function databaseFilePath(): string | null {
  const url = databaseUrl();
  if (!url.startsWith('file:')) return null;
  return path.resolve(decodeURIComponent(url.slice('file:'.length).replace(/^\/\/(?=\/)/, '')));
}
