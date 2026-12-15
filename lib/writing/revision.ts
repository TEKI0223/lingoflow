import type { Revision, RevisionChange, RevisionKind, RevisionUse } from '@/types/writing';

/** The AI's revision of a version: where its changes go, applying them, and what to credit. */

export const REVISION_KINDS: RevisionKind[] = ['fix', 'chinese', 'recall'];

export type ChangeDraft = Omit<RevisionChange, 'id' | 'start' | 'end' | 'status'>;

/**
 * Places each suggested change on its words: the first occurrence of its `original` that no
 * earlier change took. Changes that do not match the text, change nothing or overlap are dropped.
 * Returned in text order, all pending.
 */
export function locateChanges(body: string, drafts: ChangeDraft[]): RevisionChange[] {
  const taken: { start: number; end: number }[] = [];
  const placed: Omit<RevisionChange, 'id'>[] = [];
  for (const draft of drafts) {
    if (!draft.original || draft.original === draft.replacement) continue;
    for (
      let at = body.indexOf(draft.original);
      at >= 0;
      at = body.indexOf(draft.original, at + 1)
    ) {
      const end = at + draft.original.length;
      if (taken.some((t) => at < t.end && end > t.start)) continue;
      taken.push({ start: at, end });
      placed.push({ ...draft, start: at, end, status: 'pending' });
      break;
    }
  }
  return placed
    .sort((a, b) => a.start - b.start)
    .map((change, i) => ({ id: `c${i + 1}`, ...change }));
}

/** The text with the accepted changes made. */
export function applyChanges(body: string, changes: RevisionChange[]): string {
  return changes
    .filter((c) => c.status === 'accepted')
    .sort((a, b) => b.start - a.start)
    .reduce((text, c) => text.slice(0, c.start) + c.replacement + text.slice(c.end), body);
}

/** A piece of the revised text: plain, a change, or a sense the learner used. */
export interface TextSegment {
  text: string;
  changeId?: string;
  senseId?: string;
}

/** The text cut into pieces for showing the revision; a change wins over a use it overlaps. */
export function segmentText(
  body: string,
  changes: RevisionChange[],
  used: RevisionUse[],
): TextSegment[] {
  const marks = [
    ...changes.map((c) => ({ start: c.start, end: c.end, changeId: c.id })),
    ...used
      .filter((u) => !changes.some((c) => u.start < c.end && u.end > c.start))
      .map((u) => ({ start: u.start, end: u.end, senseId: u.senseId })),
  ]
    .sort((a, b) => a.start - b.start)
    .filter((m, i, all) => i === 0 || m.start >= all[i - 1].end);
  const segments: TextSegment[] = [];
  let at = 0;
  for (const mark of marks) {
    if (mark.start > at) segments.push({ text: body.slice(at, mark.start) });
    const { start, end, ...rest } = mark;
    segments.push({ text: body.slice(start, end), ...rest });
    at = end;
  }
  if (at < body.length) segments.push({ text: body.slice(at) });
  return segments;
}

/** The sentence a change is in (for its card). */
export function sentenceAround(body: string, start: number, end: number): string {
  const before = body.slice(0, start);
  const from =
    Math.max(...['.', '!', '?', '\n', '。', '！', '？'].map((p) => before.lastIndexOf(p))) + 1;
  const after = body.slice(end).search(/[.!?\n。！？]/);
  const to = after < 0 ? body.length : end + after + 1;
  return body.slice(from, to).trim();
}

/**
 * Senses the accepted changes put into the text. A change that only fixes the words around a sense
 * the learner already used themselves ("I dread to think what would happen" → "… would have
 * happened") does not count: that sense stays theirs.
 */
export function insertedBy(changes: RevisionChange[], used: RevisionUse[]): string[] {
  const theirs = new Set(used.map((u) => u.senseId));
  return changes
    .filter((c) => c.status === 'accepted' && c.senseId && !theirs.has(c.senseId))
    .map((c) => c.senseId!);
}

/**
 * The familiarity events a saved revision gives: each sense the learner used rightly, once —
 * "used_hinted" when it was in the word bank, else "used" — leaving out senses the AI put in.
 */
export function creditFor(
  used: RevisionUse[],
  excluded: Set<string>,
): { senseId: string; kind: 'used' | 'used_hinted' }[] {
  const seen = new Set<string>();
  return used.flatMap((u) => {
    if (excluded.has(u.senseId) || seen.has(u.senseId)) return [];
    seen.add(u.senseId);
    return [{ senseId: u.senseId, kind: u.hinted ? ('used_hinted' as const) : ('used' as const) }];
  });
}

/** A stored revision, or null when there is none or it cannot be read. */
export function parseRevision(json: string | null): Revision | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as Revision;
    return Array.isArray(value?.changes) && typeof value.body === 'string' ? value : null;
  } catch {
    return null;
  }
}
