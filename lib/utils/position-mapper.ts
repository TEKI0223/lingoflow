import type { TranscriptSegment } from '@/types/transcript';
import { getWordTokens, normalizeToken, type TokenPosition } from '@/lib/utils/subtitle-tokens';

/**
 * Maps word positions from one segmentation of a transcript to another one
 * built from (nearly) the same words — e.g. raw caption cues → word-timed
 * sentences. Both word streams are aligned in order; a word maps only when it
 * is matched exactly (ignoring case and punctuation), so a position is never
 * moved onto a different word.
 */
export type PositionMapper = (pos: TokenPosition) => TokenPosition | null;

/** How far ahead to look when the streams disagree before giving up on a word. */
const LOOKAHEAD = 40;
/** Consecutive equal words required to re-synchronise after a disagreement. */
const RESYNC_RUN = 3;

function flatten(segments: TranscriptSegment[]): { keys: string[]; pos: TokenPosition[] } {
  const keys: string[] = [];
  const pos: TokenPosition[] = [];
  segments.forEach((seg, s) => {
    getWordTokens(seg.text).forEach((token, w) => {
      keys.push(normalizeToken(token));
      pos.push({ s, w });
    });
  });
  return { keys, pos };
}

export function buildPositionMapper(
  from: TranscriptSegment[],
  to: TranscriptSegment[],
): PositionMapper {
  const a = flatten(from);
  const b = flatten(to);
  const matchAt = new Int32Array(a.keys.length).fill(-1);

  const runMatches = (i: number, j: number) => {
    for (let k = 0; k < RESYNC_RUN; k++) {
      if (i + k >= a.keys.length || j + k >= b.keys.length) return k > 0;
      if (a.keys[i + k] !== b.keys[j + k]) return false;
    }
    return true;
  };

  let i = 0;
  let j = 0;
  while (i < a.keys.length && j < b.keys.length) {
    if (a.keys[i] === b.keys[j]) {
      matchAt[i] = j;
      i++;
      j++;
      continue;
    }
    // Find the cheapest skip (in either stream) after which the streams agree again.
    let resynced = false;
    for (let d = 1; d <= LOOKAHEAD && !resynced; d++) {
      for (let skipA = 0; skipA <= d; skipA++) {
        if (runMatches(i + skipA, j + d - skipA)) {
          i += skipA;
          j += d - skipA;
          resynced = true;
          break;
        }
      }
    }
    if (!resynced) {
      i++;
      j++;
    }
  }

  const index = new Map<string, number>();
  a.pos.forEach((p, k) => index.set(`${p.s}-${p.w}`, k));

  return (pos) => {
    const k = index.get(`${pos.s}-${pos.w}`);
    if (k === undefined || matchAt[k] < 0) return null;
    return b.pos[matchAt[k]];
  };
}
