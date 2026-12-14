import { emitLookupsChange } from '@/lib/dictionary/events';
import type { TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { SenseEventKind, WordLookup } from '@/types/lookup';

async function send<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

/** Records "forgot" / "remembered" on a sense, where the words were selected; returns its id. */
export async function recordSenseEvent(
  senseId: string,
  kind: SenseEventKind,
  place: { videoId: string; positions: TokenPosition[] },
): Promise<string> {
  const data = await send<{ id: string }>(
    `/api/senses/${encodeURIComponent(senseId)}/events`,
    'POST',
    { kind, videoId: place.videoId, positions: place.positions.map(({ s, w }) => ({ s, w })) },
  );
  return data.id;
}

export async function undoSenseEvent(eventId: string): Promise<void> {
  await send(`/api/sense-events/${encodeURIComponent(eventId)}`, 'DELETE');
}

/** Saves the selected words as an example of the sense (no AI); returns the new lookup. */
export async function addSenseExample(
  senseId: string,
  place: { videoId: string; positions: TokenPosition[] },
  eventId: string | null,
): Promise<WordLookup> {
  const data = await send<{ lookup: WordLookup }>(
    `/api/senses/${encodeURIComponent(senseId)}/examples`,
    'POST',
    { videoId: place.videoId, positions: place.positions.map(({ s, w }) => ({ s, w })), eventId },
  );
  emitLookupsChange({ type: 'created', lookup: data.lookup, videoExtId: place.videoId });
  return data.lookup;
}
