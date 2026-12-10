import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { databaseFilePath } from './location';

/**
 * Daily copies of the local database, by default into iCloud Drive
 * ("LingoFlow Backups"). Each copy is made with `VACUUM INTO`: a consistent
 * snapshot taken while the app keeps running (WAL mode, so writes are not
 * blocked), written under a temporary name and renamed when complete, so
 * iCloud never syncs a half-written file.
 *
 * LINGOFLOW_BACKUP_DIR: another folder, or `off` to disable.
 */

const KEEP = 14;
const MIN_INTERVAL_MS = 24 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const FIRST_CHECK_AFTER_MS = 2 * 60 * 1000;
const NAME = /^lingoflow-\d{4}-\d{2}-\d{2}-\d{4}\.db$/;

export function backupDir(): string | null {
  const configured = process.env.LINGOFLOW_BACKUP_DIR?.trim();
  if (configured === 'off') return null;
  if (configured) return path.resolve(configured.replace(/^~(?=$|\/)/, homedir()));
  const iCloud = path.join(homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
  return existsSync(iCloud) ? path.join(iCloud, 'LingoFlow Backups') : null;
}

function listBackups(dir: string): { file: string; mtime: number }[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => NAME.test(f))
    .map((f) => ({ file: path.join(dir, f), mtime: statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}

function lastModified(dbFile: string): number {
  return Math.max(
    ...[dbFile, `${dbFile}-wal`].map((f) => (existsSync(f) ? statSync(f).mtimeMs : 0)),
  );
}

function stamp(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
}

export type BackupResult =
  | { status: 'created'; file: string; bytes: number; ms: number }
  | { status: 'skipped'; reason: string };

/**
 * Writes a backup if one is due: the newest is over a day old and the
 * database changed since. `force` skips both checks.
 */
export async function backupDatabase({ force = false } = {}): Promise<BackupResult> {
  const dbFile = databaseFilePath();
  if (!dbFile) return { status: 'skipped', reason: 'database is not a local file' };
  if (!existsSync(dbFile)) return { status: 'skipped', reason: 'database file does not exist yet' };
  const dir = backupDir();
  if (!dir)
    return {
      status: 'skipped',
      reason: 'backups are off (no iCloud Drive or LINGOFLOW_BACKUP_DIR=off)',
    };

  const newest = listBackups(dir)[0];
  if (!force && newest) {
    if (Date.now() - newest.mtime < MIN_INTERVAL_MS) {
      return { status: 'skipped', reason: 'backed up within the last day' };
    }
    if (lastModified(dbFile) <= newest.mtime) {
      return { status: 'skipped', reason: 'no changes since the last backup' };
    }
  }

  mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `lingoflow-${stamp()}.db`);
  const temp = `${target}.partial`;
  rmSync(temp, { force: true });

  const started = Date.now();
  const client = createClient({ url: `file:${dbFile}` });
  try {
    await client.execute('PRAGMA busy_timeout = 5000');
    await client.execute({ sql: 'VACUUM INTO ?', args: [temp] });
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  } finally {
    client.close();
  }
  rmSync(target, { force: true });
  renameSync(temp, target);

  for (const old of listBackups(dir).slice(KEEP)) rmSync(old.file, { force: true });
  return {
    status: 'created',
    file: target,
    bytes: statSync(target).size,
    ms: Date.now() - started,
  };
}

const SCHEDULED = Symbol.for('lingoflow.backupScheduled');

/** Checks once shortly after startup, then hourly; does the work at most once a day. */
export function scheduleBackups() {
  const g = globalThis as { [SCHEDULED]?: boolean };
  if (g[SCHEDULED]) return;
  g[SCHEDULED] = true;

  const run = () =>
    backupDatabase()
      .then((result) => {
        if (result.status === 'created') {
          console.log(
            `[DB backup] ${path.basename(result.file)} (${(result.bytes / 1e6).toFixed(1)} MB, ${result.ms} ms)`,
          );
        }
      })
      .catch((err) => console.error('[DB backup] Failed:', err));

  setTimeout(run, FIRST_CHECK_AFTER_MS).unref();
  setInterval(run, CHECK_EVERY_MS).unref();
}
