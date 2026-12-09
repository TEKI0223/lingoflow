import type { TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { LookupEditPayload, WordLookup } from '@/types/lookup';

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export async function requestLookup(params: {
  videoId: string;
  positions: TokenPosition[];
  locale: string;
  modelId?: string;
}): Promise<WordLookup> {
  const res = await fetch('/api/ai/lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await readJson<{ lookup: WordLookup }>(res, 'Lookup failed');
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
  return data.lookup;
}

export async function removeLookup(id: string): Promise<void> {
  const res = await fetch(`/api/lookups/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await readJson(res, 'Failed to delete lookup');
}
