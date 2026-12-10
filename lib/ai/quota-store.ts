import { useEffect, useSyncExternalStore } from 'react';
import type { ClaudeQuota } from '@/lib/ai/claude-quota';

// The Claude subscription's usage, as the last lookup (or the server, on first use) reported it.
let latest: ClaudeQuota | null = null;
let fetched = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

/** Keeps the usage a lookup response carried (ignored when it has none). */
export function noteClaudeQuota(quota: unknown) {
  if (!quota || typeof quota !== 'object') return;
  const next = quota as ClaudeQuota;
  if (latest && next.checkedAt <= latest.checkedAt) return;
  latest = next;
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The latest known subscription usage; asks the server once for what it last saw. */
export function useClaudeQuota(): ClaudeQuota | null {
  const quota = useSyncExternalStore(
    subscribe,
    () => latest,
    () => null,
  );
  useEffect(() => {
    if (fetched) return;
    fetched = true;
    fetch('/api/ai/quota')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { quota?: unknown } | null) => noteClaudeQuota(data?.quota))
      .catch(() => {
        fetched = false;
      });
  }, []);
  return quota;
}
