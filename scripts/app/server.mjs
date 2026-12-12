// Serves the installed app's current build (state.json) with `next start`, on the database of the
// working copy. launchd runs it at login and keeps it running; update.mjs restarts it on a new
// build. Waits while there is no build yet (the first update is still running).

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  APP_DIR,
  childEnv,
  databaseEnv,
  log,
  readConfig,
  readState,
  rotateLog,
} from './common.mjs';

rotateLog('server');
const config = readConfig();
const state = readState();

if (!state.distDir || !existsSync(path.join(APP_DIR, state.distDir))) {
  log('no build yet; waiting for the update job');
  await sleep(30_000);
  process.exit(1); // launchd starts it again.
}

log(`serving ${state.commit?.slice(0, 7)} on ${config.host}:${config.port}`);
const nextBin = path.join(APP_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
const child = spawn(
  process.execPath,
  [nextBin, 'start', '--hostname', config.host, '--port', String(config.port)],
  {
    cwd: APP_DIR,
    stdio: 'inherit',
    env: childEnv({
      NODE_ENV: 'production',
      LINGOFLOW_DIST_DIR: state.distDir,
      ...databaseEnv(config.repo),
    }),
  },
);

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => child.kill(signal));
}
child.on('exit', (code, signal) => {
  log(`server exited (${signal ?? code})`);
  process.exit(code ?? 1);
});
