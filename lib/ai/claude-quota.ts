// The Claude subscription's usage limits, as the Claude CLI reports them with each call, and the
// parsing of the CLI's stream output. Free of server-only imports so tests and client code can
// use the types.

/** One usage-limit window of the subscription. */
export interface QuotaWindow {
  /** Share of the window used, 0–1 (the CLI reports two decimals). */
  utilization: number;
  /** When the window resets (ISO), if reported. */
  resetsAt: string | null;
}

/**
 * The subscription's usage, shared by the whole account (Claude Code and claude.ai count too),
 * as of the last Claude CLI call this server made.
 */
export interface ClaudeQuota {
  fiveHour: QuotaWindow | null;
  sevenDay: QuotaWindow | null;
  /** When the CLI reported it (ISO). */
  checkedAt: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseWindow(value: unknown): QuotaWindow | null {
  const window = asRecord(value);
  const utilization = window?.utilization;
  if (typeof utilization !== 'number' || !Number.isFinite(utilization)) return null;
  const resetsAt = window?.resetsAt;
  return {
    utilization: Math.min(Math.max(utilization, 0), 1),
    resetsAt:
      typeof resetsAt === 'number' && Number.isFinite(resetsAt)
        ? new Date(resetsAt * 1000).toISOString()
        : null,
  };
}

/** The usage windows in a CLI `rate_limit_event`, or null when it has none we can read. */
export function parseRateLimitEvent(event: unknown, now = new Date()): ClaudeQuota | null {
  const windows = asRecord(asRecord(asRecord(event)?.rate_limit_info)?.unifiedWindows);
  if (!windows) return null;
  const fiveHour = parseWindow(windows.five_hour);
  const sevenDay = parseWindow(windows.seven_day);
  if (!fiveHour && !sevenDay) return null;
  return { fiveHour, sevenDay, checkedAt: now.toISOString() };
}

/**
 * Reads `claude -p --output-format stream-json --verbose` output (one JSON object per line): the
 * final `result` object, and the usage windows from the last `rate_limit_event`. Output that is a
 * single JSON object (plain `--output-format json`) is taken as the result.
 */
export function parseCliStream(
  stdout: string,
  now = new Date(),
): { result: Record<string, unknown> | null; quota: ClaudeQuota | null } {
  let result: Record<string, unknown> | null = null;
  let quota: ClaudeQuota | null = null;
  for (const line of stdout.split('\n')) {
    if (!line.trim()) continue;
    let message: Record<string, unknown> | null;
    try {
      message = asRecord(JSON.parse(line));
    } catch {
      continue;
    }
    if (message?.type === 'result') result = message;
    else if (message?.type === 'rate_limit_event')
      quota = parseRateLimitEvent(message, now) ?? quota;
  }
  if (!result) {
    try {
      result = asRecord(JSON.parse(stdout));
    } catch {
      result = null;
    }
  }
  return { result, quota };
}

/**
 * Whether the usage was reported by the call that produced something saved at `savedAt` (it is
 * saved within a minute after the call returns), i.e. it is the usage right after that lookup.
 */
export function reportedWith(quota: ClaudeQuota, savedAt: string): boolean {
  const gap = Date.parse(savedAt) - Date.parse(quota.checkedAt);
  return Number.isFinite(gap) && gap >= -1000 && gap <= 60_000;
}
