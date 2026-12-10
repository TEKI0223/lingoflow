import type { WordLookup } from '@/types/lookup';

/**
 * Browser-wide notifications about saved lookups changing, so the pocket
 * dictionary and the watch-mode subtitles stay in step whichever one made the change.
 */
export type LookupsChange =
  | { type: 'created'; lookup: WordLookup; videoExtId: string }
  | { type: 'updated'; lookup: WordLookup }
  | { type: 'deleted'; id: string };

const EVENT_NAME = 'lingo:lookups-changed';

export function emitLookupsChange(change: LookupsChange) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<LookupsChange>(EVENT_NAME, { detail: change }));
}

/** Subscribes to lookup changes; returns the unsubscribe function. */
export function onLookupsChange(handler: (change: LookupsChange) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<LookupsChange>).detail);
  window.addEventListener(EVENT_NAME, listener);
  return () => window.removeEventListener(EVENT_NAME, listener);
}
