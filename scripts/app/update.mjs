// Brings the installed app up to date with its branch (main): fetches it into the app's clone,
// builds the new version into its own folder while the old one keeps serving, then restarts the
// server on it. A failed build leaves the old version running. launchd runs this at login, when
// the working copy's main moves, and every half hour; `--force` rebuilds even when up to date.

import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { lstatSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  APP_DIR,
  childEnv,
  log,
  rotateLog,
  readConfig,
  readState,
  ROOT,
  SERVER_LABEL,
  writeState,
} from './common.mjs';

const force = process.argv.includes('--force');
rotateLog('update');

function git(args, cwd = APP_DIR) {
  return execFileSync('/usr/bin/git', args, { cwd, encoding: 'utf8', env: childEnv() }).trim();
}

/** Runs a command with its output in update.log; true when it succeeded. */
function run(command, args, env = {}) {
  const result = spawnSync(command, args, {
    cwd: APP_DIR,
    env: childEnv(env),
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  return result.status === 0;
}

function fileHash(file) {
  try {
    return createHash('sha256').update(readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
}

/** Only one update at a time (a branch move and the timer can fire together). */
function takeLock() {
  const lock = path.join(ROOT, 'update.lock');
  try {
    const pid = Number(readFileSync(lock, 'utf8'));
    process.kill(pid, 0);
    return null; // Another update is running.
  } catch {
    writeFileSync(lock, String(process.pid));
    return () => rmSync(lock, { force: true });
  }
}

function restartServer() {
  try {
    execFileSync('/bin/launchctl', ['kickstart', '-k', `gui/${process.getuid()}/${SERVER_LABEL}`]);
    log('server restarted');
  } catch {
    log('server job not loaded; it will start on the new version when loaded');
  }
}

function main() {
  const config = readConfig();
  const release = takeLock();
  if (!release) return log('another update is running');
  try {
    if (!existsSync(path.join(APP_DIR, '.git'))) {
      log(`cloning ${config.repo}`);
      execFileSync('/usr/bin/git', ['clone', '--quiet', config.repo, APP_DIR], { env: childEnv() });
    }
    git(['fetch', '--quiet', 'origin', config.branch]);
    const commit = git(['rev-parse', 'FETCH_HEAD']);
    const short = commit.slice(0, 7);
    const state = readState();
    if (!force && state.commit === commit && existsSync(path.join(APP_DIR, state.distDir ?? ''))) {
      return;
    }
    if (!force && state.failedCommit === commit)
      return log(`${short} failed to build before; skipped`);

    log(`updating to ${config.branch} ${short}`);
    git(['reset', '--quiet', '--hard', commit]);
    git(['clean', '--quiet', '-fd']); // Ignored files stay: node_modules, builds, .env.local.

    // The app reads the working copy's settings (API keys, database location).
    const envLink = path.join(APP_DIR, '.env.local');
    const envSource = path.join(config.repo, '.env.local');
    if (existsSync(envSource)) {
      try {
        if (lstatSync(envLink)) unlinkSync(envLink);
      } catch {
        // No link yet.
      }
      symlinkSync(envSource, envLink);
    }

    const lockHash = fileHash(path.join(APP_DIR, 'package-lock.json'));
    if (lockHash !== state.lockHash || !existsSync(path.join(APP_DIR, 'node_modules'))) {
      log('installing dependencies');
      if (!run('npm', ['ci', '--no-audit', '--no-fund'])) throw new Error('npm ci failed');
    }

    const distDir = `.next-${short}`;
    log(`building into ${distDir}`);
    const nextBin = path.join(APP_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
    if (!run(process.execPath, [nextBin, 'build'], { LINGOFLOW_DIST_DIR: distDir })) {
      rmSync(path.join(APP_DIR, distDir), { recursive: true, force: true });
      writeState({ ...state, failedCommit: commit, failedAt: new Date().toISOString() });
      throw new Error(
        `build of ${short} failed; still serving ${state.commit?.slice(0, 7) ?? 'nothing'}`,
      );
    }

    writeState({ commit, distDir, lockHash, builtAt: new Date().toISOString() });
    log(`built ${short}`);
    restartServer();

    // Older builds are no longer served.
    for (const name of readdirSync(APP_DIR)) {
      if (name.startsWith('.next') && name !== distDir) {
        rmSync(path.join(APP_DIR, name), { recursive: true, force: true });
      }
    }
  } finally {
    release();
  }
}

try {
  main();
} catch (error) {
  log(`update failed: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
}
