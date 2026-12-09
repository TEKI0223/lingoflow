// Pure helpers for the subtitle-enhancement response format. No SDK or
// server-only imports, so client components (the manual paste flow) can use them.
import type { TranscriptSegment } from '@/types/transcript';

// ── Grouping format helpers ──────────────────────────────────────────────

export interface Grouping {
  ids: number[];
  text: string;
}

const ENHANCE_CHUNK_SIZE = 200;
// When picking a chunk boundary, look back at most this many segments for a
// sentence-ending punctuation mark before falling back to a hard cut.
const BOUNDARY_LOOKBACK = 8;
const SENTENCE_END_RE = /[.!?。！？]["'""」』）)\]]?\s*$/;

/**
 * Split segments into chunks of ~ENHANCE_CHUNK_SIZE, preferring boundaries
 * where the last segment ends with sentence-ending punctuation so we don't
 * cut a sentence in half across chunks.
 */
export function chunkSegmentsForEnhancement(
  segments: TranscriptSegment[],
  chunkSize: number = ENHANCE_CHUNK_SIZE,
): TranscriptSegment[][] {
  if (segments.length <= chunkSize) return [segments];

  const chunks: TranscriptSegment[][] = [];
  let start = 0;
  while (start < segments.length) {
    let end = Math.min(start + chunkSize, segments.length);
    if (end < segments.length) {
      // Look back from the proposed cut for a sentence-ending segment.
      for (let i = 0; i < BOUNDARY_LOOKBACK; i++) {
        const probe = end - 1 - i;
        if (probe <= start) break;
        if (SENTENCE_END_RE.test(segments[probe].text)) {
          end = probe + 1;
          break;
        }
      }
    }
    chunks.push(segments.slice(start, end));
    start = end;
  }
  return chunks;
}

export function stripJsonFences(text: string): string {
  return text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

/**
 * Parse the AI grouping response and reconstruct TranscriptSegments using
 * timestamps from the original input segments (referenced by id).
 *
 * Validation rules:
 *  - Output is a non-empty array of {ids: number[], text: string}
 *  - Every id referenced must exist in the source chunk
 *  - No id may appear in more than one group (duplicates rejected)
 *  - Segments dropped by the AI (e.g. [Music]) are allowed — they simply
 *    don't appear in any group.
 */
export function reconstructSegmentsFromGroupings(
  sourceSegments: TranscriptSegment[],
  responseText: string,
): { ok: true; segments: TranscriptSegment[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFences(responseText));
  } catch (err) {
    return { ok: false, error: `Invalid JSON: ${(err as Error).message}` };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return { ok: false, error: 'Empty or non-array response' };
  }

  const byId = new Map<number, TranscriptSegment>();
  sourceSegments.forEach((s, idx) => byId.set(idx + 1, s));

  const seenIds = new Set<number>();
  const out: TranscriptSegment[] = [];

  for (const item of parsed) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Group item is not an object' };
    }
    const { ids, text } = item as { ids?: unknown; text?: unknown };
    if (!Array.isArray(ids) || ids.length === 0) {
      return { ok: false, error: 'Group ids must be a non-empty array' };
    }
    if (typeof text !== 'string' || text.length === 0) {
      return { ok: false, error: 'Group text must be a non-empty string' };
    }

    const refs: TranscriptSegment[] = [];
    for (const id of ids) {
      if (typeof id !== 'number' || !Number.isInteger(id)) {
        return { ok: false, error: `Non-integer id: ${String(id)}` };
      }
      if (seenIds.has(id)) {
        return { ok: false, error: `Duplicate id: ${id}` };
      }
      const src = byId.get(id);
      if (!src) {
        return { ok: false, error: `Unknown id: ${id}` };
      }
      seenIds.add(id);
      refs.push(src);
    }

    const start_time = Math.min(...refs.map((r) => r.start_time));
    const end_time = Math.max(...refs.map((r) => r.end_time));
    out.push({ start_time, end_time, text });
  }

  return { ok: true, segments: out };
}
