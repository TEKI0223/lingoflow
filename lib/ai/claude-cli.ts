import 'server-only';

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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
}

interface CliJsonOutput {
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  duration_ms?: number;
  modelUsage?: Record<string, { outputTokens?: number }>;
  subtype?: string;
}

export class ClaudeCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaudeCliError';
  }
}

let cachedBinary: string | null = null;

function resolveClaudeBinary(): string {
  if (cachedBinary) return cachedBinary;
  const fromEnv = process.env.CLAUDE_CLI_PATH;
  const candidates = [
    fromEnv,
    path.join(os.homedir(), '.local', 'bin', 'claude'),
    path.join(os.homedir(), '.claude', 'local', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
  ].filter((p): p is string => Boolean(p));

  cachedBinary = candidates.find((p) => existsSync(p)) ?? 'claude';
  return cachedBinary;
}

function buildEnv(): NodeJS.ProcessEnv {
  const env: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!shouldStripEnv(key)) env[key] = value;
  }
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
    '--output-format',
    'json',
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

  const binary = resolveClaudeBinary();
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
      // With --output-format json the CLI prints a JSON envelope even on most
      // failures, so prefer parsing stdout over the exit code.
      if (out.trim()) resolve(out);
      else reject(new ClaudeCliError(err.trim() || `Claude CLI exited with code ${code}`));
    });

    child.stdin.end(options.prompt);
  });

  let parsed: CliJsonOutput;
  try {
    parsed = JSON.parse(stdout) as CliJsonOutput;
  } catch {
    throw new ClaudeCliError(`Unexpected Claude CLI output: ${stdout.slice(0, 300)}`);
  }

  if (parsed.is_error) {
    throw new ClaudeCliError(parsed.result || `Claude CLI error (${parsed.subtype ?? 'unknown'})`);
  }

  return {
    text: parsed.result ?? '',
    structured: parsed.structured_output ?? null,
    model: pickMainModel(parsed.modelUsage),
    durationMs: parsed.duration_ms ?? null,
  };
}
