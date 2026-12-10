import 'server-only';

import { spawn } from 'node:child_process';
import os from 'node:os';
import { parseCliStream, type ClaudeQuota } from './claude-quota';

/**
 * Calls Claude through the locally installed Claude Code CLI (`claude -p`), so
 * requests run on the Claude subscription the user logged into with `claude`.
 * Only works when this Next.js server runs on the user's own machine.
 */

// Variables that would make the CLI bill an API key, talk to another endpoint,
// or behave as a child of another Claude Code session (e.g. when this server was
// started from inside Claude Code) instead of a plain subscription login.
// CLAUDE_CODE_OAUTH_TOKEN is kept: it is an explicit subscription credential.
const KEPT_ENV_VARS = new Set(['CLAUDE_CODE_OAUTH_TOKEN']);

function shouldStripEnv(key: string): boolean {
  if (KEPT_ENV_VARS.has(key)) return false;
  return key.startsWith('ANTHROPIC_') || key.startsWith('CLAUDE_CODE_') || key === 'CLAUDECODE';
}

const DEFAULT_TIMEOUT_MS = 180_000;

export interface ClaudeCliOptions {
  prompt: string;
  /** CLI model alias ("sonnet", "haiku", "opus") or full model name. */
  model: string;
  systemPrompt?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** JSON Schema object; when set, the CLI validates and returns structured output. */
  jsonSchema?: Record<string, unknown>;
  timeoutMs?: number;
}

export interface ClaudeCliResult {
  text: string;
  structured: unknown;
  /** The full model name the CLI reports having used, e.g. "claude-sonnet-5-5". */
  model: string | null;
  durationMs: number | null;
  /** The subscription's usage limits as of this call, when the CLI reported them. */
  quota: ClaudeQuota | null;
}

interface CliJsonOutput {
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  duration_ms?: number;
  modelUsage?: Record<string, { outputTokens?: number }>;
  subtype?: string;
}

// The usage the last call reported, so a page can show it without calling the CLI again.
let latestQuota: ClaudeQuota | null = null;

/** The subscription's usage as of the last Claude CLI call this server made, if any. */
export function getLatestClaudeQuota(): ClaudeQuota | null {
  return latestQuota;
}

export class ClaudeCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaudeCliError';
  }
}

// Where the Claude CLI is usually installed; added to the child's PATH because a
// server started from a GUI or service may not have the user's shell PATH.
function extraBinDirs(): string[] {
  const home = os.homedir();
  return [`${home}/.local/bin`, `${home}/.claude/local`, '/opt/homebrew/bin', '/usr/local/bin'];
}

function buildEnv(): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!shouldStripEnv(key)) env[key] = value;
  }
  env.PATH = [...extraBinDirs(), env.PATH ?? ''].filter(Boolean).join(':');
  return env as NodeJS.ProcessEnv;
}

/** The model that produced most of the output (the CLI may list helper models too). */
function pickMainModel(usage: CliJsonOutput['modelUsage']): string | null {
  if (!usage) return null;
  let best: string | null = null;
  let bestTokens = -1;
  for (const [model, stats] of Object.entries(usage)) {
    const tokens = stats?.outputTokens ?? 0;
    if (tokens > bestTokens) {
      best = model;
      bestTokens = tokens;
    }
  }
  return best;
}

export async function runClaudeCli(options: ClaudeCliOptions): Promise<ClaudeCliResult> {
  const args = [
    '-p',
    // Stream output (one JSON object per line) also carries the subscription's usage limits.
    '--output-format',
    'stream-json',
    '--verbose',
    '--model',
    options.model,
    // Keep each call lean: no tools, no settings/CLAUDE.md, no MCP servers,
    // no skills, and nothing written to the session history.
    '--tools',
    '',
    '--setting-sources',
    '',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-session-persistence',
  ];
  if (options.systemPrompt) args.push('--system-prompt', options.systemPrompt);
  if (options.effort) args.push('--effort', options.effort);
  if (options.jsonSchema) args.push('--json-schema', JSON.stringify(options.jsonSchema));

  const binary = process.env.CLAUDE_CLI_PATH || 'claude';
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const stdout = await new Promise<string>((resolve, reject) => {
    const child = spawn(binary, args, {
      // A neutral cwd so no project CLAUDE.md or settings get picked up.
      cwd: os.tmpdir(),
      env: buildEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new ClaudeCliError(`Claude CLI timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (err += chunk));
    child.on('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(
        new ClaudeCliError(
          error.code === 'ENOENT'
            ? 'Claude CLI not found. Install it and run `claude` once to log in, or set CLAUDE_CLI_PATH.'
            : `Failed to start Claude CLI: ${error.message}`,
        ),
      );
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      // The CLI prints its JSON result even on most failures, so prefer parsing
      // stdout over the exit code.
      if (out.trim()) resolve(out);
      else reject(new ClaudeCliError(err.trim() || `Claude CLI exited with code ${code}`));
    });

    child.stdin.end(options.prompt);
  });

  const { result, quota } = parseCliStream(stdout);
  if (quota) latestQuota = quota;
  if (!result) throw new ClaudeCliError(`Unexpected Claude CLI output: ${stdout.slice(0, 300)}`);
  const parsed = result as CliJsonOutput;

  if (parsed.is_error) {
    throw new ClaudeCliError(parsed.result || `Claude CLI error (${parsed.subtype ?? 'unknown'})`);
  }

  return {
    text: parsed.result ?? '',
    structured: parsed.structured_output ?? null,
    model: pickMainModel(parsed.modelUsage),
    durationMs: parsed.duration_ms ?? null,
    quota,
  };
}
