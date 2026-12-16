// Shared by the installed-app scripts (install, update, server, status).
//
// The installed app is a separate clone of this repository that follows one branch (main), built
// and served by two launchd jobs, so editing or switching branches in the working copy never
// changes the app in use. Everything it owns lives in ~/Library/Application Support/LingoFlow:
//   config.json  { repo, branch, host, port }   written by install
//   state.json   { commit, distDir, ... }        written by update after a successful build
//   app/         the clone; each version is built into its own app/.next-<commit>
//   logs/        update.log, server.log
// The scripts are plain Node because launchd may not let bash or git read ~/Documents, while node
// (and what it starts) can.

import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ROOT = path.join(os.homedir(), 'Library', 'Application Support', 'LingoFlow');
export const APP_DIR = path.join(ROOT, 'app');
export const LOG_DIR = path.join(ROOT, 'logs');
export const CONFIG_FILE = path.join(ROOT, 'config.json');
export const STATE_FILE = path.join(ROOT, 'state.json');
export const LAUNCH_AGENTS = path.join(os.homedir(), 'Library', 'LaunchAgents');
export const SERVER_LABEL = 'com.lingoflow.server';
export const UPDATE_LABEL = 'com.lingoflow.update';
export const DEFAULT_PORT = 3000;

/** launchd starts jobs with a bare PATH; node, npm and git need more. */
export function childEnv(extra = {}) {
  const dirs = [path.dirname(process.execPath), '/opt/homebrew/bin', '/usr/local/bin'];
  return {
    ...process.env,
    PATH: [...dirs, process.env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin'].join(':'),
    NEXT_TELEMETRY_DISABLED: '1',
    ...extra,
  };
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export function readConfig() {
  const config = readJson(CONFIG_FILE);
  if (!config?.repo)
    throw new Error(`Not installed: ${CONFIG_FILE} is missing (npm run app:install)`);
  return { branch: 'main', host: '127.0.0.1', port: DEFAULT_PORT, ...config };
}

export function writeConfig(config) {
  mkdirSync(ROOT, { recursive: true });
  writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');
}

export function readState() {
  return readJson(STATE_FILE) ?? {};
}

export function writeState(state) {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n');
}

/** A timestamped line on stdout (launchd writes each job's output to logs/<job>.log). */
export function log(message) {
  console.log(`[${new Date().toISOString()}] ${message}`);
}

/** Keeps a log under ~5 MB: it moves to <file>.old (checked when a job starts). */
export function rotateLog(name) {
  const file = path.join(LOG_DIR, `${name}.log`);
  try {
    if (existsSync(file) && statSync(file).size > 5_000_000) renameSync(file, `${file}.old`);
  } catch {
    // Not worth failing over.
  }
}

/** The database the working copy uses, unless .env.local names another one. */
export function databaseEnv(repo) {
  try {
    const env = readFileSync(path.join(repo, '.env.local'), 'utf8');
    if (/^\s*LINGOFLOW_DB_URL\s*=/m.test(env)) return {};
  } catch {
    // No .env.local: use the default file.
  }
  return { LINGOFLOW_DB_URL: `file:${path.join(repo, '.local', 'lingoflow.db')}` };
}

/** Links the clone's .env.local to the working copy's: the app reads its settings (API keys). */
export function linkEnvFile(repo) {
  const link = path.join(APP_DIR, '.env.local');
  const source = path.join(repo, '.env.local');
  if (!existsSync(source)) return;
  try {
    if (lstatSync(link)) unlinkSync(link);
  } catch {
    // No link yet.
  }
  symlinkSync(source, link);
}
