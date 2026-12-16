// Installs LingoFlow as an always-on local app: two launchd jobs that keep a separate clone of
// this repository built from main and served at login (see common.mjs).
//
//   npm run app:install                 serve on 127.0.0.1:3000 (this Mac only)
//   npm run app:install -- --lan        serve on the local network too (not on public Wi-Fi)
//   npm run app:install -- --branch x   follow another branch (to try the setup before merging)
//   npm run app:uninstall               remove the jobs (keeps the clone, builds and logs)

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  APP_DIR,
  CONFIG_FILE,
  DEFAULT_PORT,
  LAUNCH_AGENTS,
  linkEnvFile,
  LOG_DIR,
  readConfig,
  ROOT,
  SERVER_LABEL,
  UPDATE_LABEL,
  writeConfig,
} from './common.mjs';

const args = process.argv.slice(2);
const repo = path.resolve(import.meta.dirname, '..', '..');
const domain = `gui/${process.getuid()}`;
const plistPath = (label) => path.join(LAUNCH_AGENTS, `${label}.plist`);

function option(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function escapeXml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function plist(label, script, extra) {
  const node = existsSync('/opt/homebrew/bin/node') ? '/opt/homebrew/bin/node' : process.execPath;
  const log = path.join(LOG_DIR, `${label === SERVER_LABEL ? 'server' : 'update'}.log`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${escapeXml(node)}</string>
    <string>${escapeXml(path.join(APP_DIR, 'scripts', 'app', script))}</string>
  </array>
  <key>WorkingDirectory</key><string>${escapeXml(ROOT)}</string>
  <key>StandardOutPath</key><string>${escapeXml(log)}</string>
  <key>StandardErrorPath</key><string>${escapeXml(log)}</string>
  <key>ProcessType</key><string>Background</string>
${extra}
</dict>
</plist>
`;
}

function isLoaded(label) {
  try {
    execFileSync('/bin/launchctl', ['print', `${domain}/${label}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Removes a job and waits until it is gone: bootout returns before a running job has exited. */
function unload(label) {
  try {
    execFileSync('/bin/launchctl', ['bootout', `${domain}/${label}`], { stdio: 'ignore' });
  } catch {
    // Not loaded.
  }
  const deadline = Date.now() + 15_000;
  while (isLoaded(label) && Date.now() < deadline) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
}

function load(label) {
  execFileSync('/bin/launchctl', ['bootstrap', domain, plistPath(label)]);
}

if (args.includes('--uninstall')) {
  for (const label of [SERVER_LABEL, UPDATE_LABEL]) {
    unload(label);
    rmSync(plistPath(label), { force: true });
  }
  console.log(`Removed the launchd jobs. The clone, builds and logs stay in ${ROOT}.`);
  process.exit(0);
}

let previous = {};
try {
  previous = readConfig();
} catch {
  // First install.
}
const config = {
  repo,
  branch: option('--branch') ?? previous.branch ?? 'main',
  host: args.includes('--lan')
    ? '0.0.0.0'
    : args.includes('--local')
      ? '127.0.0.1'
      : (previous.host ?? '127.0.0.1'),
  port: Number(option('--port') ?? previous.port ?? DEFAULT_PORT),
};
writeConfig(config);
mkdirSync(LOG_DIR, { recursive: true });
mkdirSync(LAUNCH_AGENTS, { recursive: true });

// The jobs run the scripts from the clone (the branch's version), so clone it now.
if (!existsSync(path.join(APP_DIR, '.git'))) {
  execFileSync('/usr/bin/git', ['clone', '--quiet', '--branch', config.branch, repo, APP_DIR], {
    stdio: 'inherit',
  });
} else {
  // The working copy may have moved (say, out of a folder iCloud syncs): fetch from where it is now.
  execFileSync('/usr/bin/git', ['-C', APP_DIR, 'remote', 'set-url', 'origin', repo]);
}
linkEnvFile(repo);

const gitDir = path.join(repo, '.git');
writeFileSync(
  plistPath(UPDATE_LABEL),
  plist(
    UPDATE_LABEL,
    'update.mjs',
    `  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>1800</integer>
  <key>WatchPaths</key>
  <array>
    <string>${escapeXml(path.join(gitDir, 'refs', 'heads', ...config.branch.split('/')))}</string>
    <string>${escapeXml(path.join(gitDir, 'packed-refs'))}</string>
  </array>`,
  ),
);
writeFileSync(
  plistPath(SERVER_LABEL),
  plist(
    SERVER_LABEL,
    'server.mjs',
    `  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>`,
  ),
);

for (const label of [UPDATE_LABEL, SERVER_LABEL]) {
  unload(label);
  load(label);
}

console.log(`Installed. Following ${config.branch}, serving http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}
The first build takes a few minutes; progress: ${path.join(LOG_DIR, 'update.log')}
Settings: ${CONFIG_FILE}`);
