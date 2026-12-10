import { noteClaudeQuota } from '@/lib/ai/quota-store';
import { emitLookupsChange } from '@/lib/dictionary/events';
import type { TokenPosition } from '@/lib/utils/subtitle-tokens';
import type {
  DictionaryLookup,
  LookupEditPayload,
  LookupReplacement,
  WordLookup,
} from '@/types/lookup';

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  // AI lookups also report the Claude subscription's usage, failed ones included.
  noteClaudeQuota((data as { quota?: unknown }).quota);
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export async function requestLookup(params: {
  videoId: string;
  positions: TokenPosition[];
  locale: string;
  modelId?: string;
  question?: string | null;
  /** Explain the selection as one expression (the AI may otherwise split it). */
  single?: boolean;
}): Promise<WordLookup[]> {
  const res = await fetch('/api/ai/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await readJson<{ lookups: WordLookup[] }>(res, 'Lookup failed');
  for (const lookup of data.lookups) {
    emitLookupsChange({ type: 'created', lookup, videoExtId: params.videoId });
  }
  return data.lookups;
}

/** Looks words up again without saving: the result is shown next to the saved lookup. */
export async function previewLookup(params: {
  videoId: string;
  positions: TokenPosition[];
  locale: string;
  modelId?: string;
  question?: string | null;
}): Promise<WordLookup> {
  const res = await fetch('/api/ai/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...params, save: false }),
  });
  const data = await readJson<{ preview: WordLookup }>(res, 'Lookup failed');
  return data.preview;
}

/** Puts a re-query's result in place of a saved lookup. */
export async function replaceLookup(
  id: string,
  replaceWith: LookupReplacement,
): Promise<WordLookup> {
  const res = await fetch(`/api/lookups/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ replaceWith }),
  });
  const data = await readJson<{ lookup: WordLookup }>(res, 'Failed to save changes');
  emitLookupsChange({ type: 'updated', lookup: data.lookup });
  return data.lookup;
}

export async function fetchLookups(videoId: string): Promise<WordLookup[]> {
  const res = await fetch(`/api/lookups?videoId=${encodeURIComponent(videoId)}`);
  const data = await readJson<{ lookups: WordLookup[] }>(res, 'Failed to load lookups');
  return data.lookups;
}

export async function editLookup(id: string, payload: LookupEditPayload): Promise<WordLookup> {
  const res = await fetch(`/api/lookups/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await readJson<{ lookup: WordLookup }>(res, 'Failed to save changes');
  emitLookupsChange({ type: 'updated', lookup: data.lookup });
  return data.lookup;
}

export async function removeLookup(id: string): Promise<void> {
  const res = await fetch(`/api/lookups/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await readJson(res, 'Failed to delete lookup');
  emitLookupsChange({ type: 'deleted', id });
}

/** Every saved lookup across all videos (pocket dictionary). */
export async function fetchAllLookups(): Promise<DictionaryLookup[]> {
  const res = await fetch('/api/lookups');
  const data = await readJson<{ lookups: DictionaryLookup[] }>(res, 'Failed to load lookups');
  return data.lookups;
}
