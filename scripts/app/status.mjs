// `npm run app:status`: which version the installed app serves, where, and the latest log lines.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LOG_DIR, readConfig, readState, SERVER_LABEL, UPDATE_LABEL } from './common.mjs';

const config = readConfig();
const state = readState();

function jobState(label) {
  try {
    const out = execFileSync('/bin/launchctl', ['print', `gui/${process.getuid()}/${label}`], {
      encoding: 'utf8',
    });
    return out.match(/^\s*state = (.+)$/m)?.[1] ?? 'loaded';
  } catch {
    return 'not loaded';
  }
}

function tail(name, lines = 5) {
  try {
    return readFileSync(path.join(LOG_DIR, `${name}.log`), 'utf8')
      .trimEnd()
      .split('\n')
      .slice(-lines);
  } catch {
    return ['(no log)'];
  }
}

console.log(`Following:  ${config.branch} of ${config.repo}`);
console.log(`Address:    http://${config.host}:${config.port}`);
console.log(
  `Serving:    ${state.commit?.slice(0, 7) ?? '(not built yet)'}${state.builtAt ? `, built ${state.builtAt}` : ''}`,
);
if (state.failedCommit)
  console.log(`Last failed build: ${state.failedCommit.slice(0, 7)} at ${state.failedAt}`);
console.log(`Jobs:       server ${jobState(SERVER_LABEL)}, update ${jobState(UPDATE_LABEL)}`);
console.log('\nupdate.log:\n  ' + tail('update').join('\n  '));
console.log('\nserver.log:\n  ' + tail('server').join('\n  '));
