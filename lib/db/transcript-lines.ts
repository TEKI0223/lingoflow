import 'server-only';

import { getCurrentUserId } from '@/lib/auth/current-user';
import { nowIso, parseJson, queryAll, queryOne, runBatch, toJson } from '@/lib/db/client';
import { listLookupsForVideo } from '@/lib/db/lookups';
import { cleanLineText, MAX_LINE_LENGTH, migrateLineTokens } from '@/lib/utils/line-edit';
import { describeSelection } from '@/lib/utils/selection-context';
import { resolveTokenPositions, type SelectedToken } from '@/lib/utils/subtitle-tokens';
import type { WordLookup } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';
import type { InStatement } from '@libsql/client';

export type LineEditErrorCode = 'unauthorized' | 'not_found' | 'conflict' | 'invalid';

export class LineEditError extends Error {
  constructor(
    public code: LineEditErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LineEditError';
  }
}

export interface LineEditResult {
  segment: TranscriptSegment;
  /** The current user's lookups on this video whose words or sentence changed. */
  lookups: WordLookup[];
}

interface LookupPositionRow {
  id: string;
  user_id: string;
  tokens: string;
  start_time: number;
  end_time: number;
  selected_text: string;
  sentence: string;
  context_before: string | null;
  context_after: string | null;
}

/**
 * Changes the text of one subtitle line (shared by every user; timing stays). The first edit keeps
 * the line's original text so it can be shown and restored; saving the original text again clears
 * it. Every user's lookups on the video move with the words, and their saved sentence and context
 * are refreshed. `expectedText` must be the line's current text, so a stale page can't overwrite
 * someone else's edit.
 */
export async function editTranscriptLine(params: {
  videoExtId: string;
  index: number;
  expectedText: string;
  text: string;
}): Promise<LineEditResult> {
  if (!(await getCurrentUserId())) throw new LineEditError('unauthorized', 'No user selected');

  const text = cleanLineText(params.text);
  if (!text) throw new LineEditError('invalid', 'Subtitle text is empty');
  if (text.length > MAX_LINE_LENGTH)
    throw new LineEditError('invalid', 'Subtitle text is too long');

  const transcript = await queryOne<{ id: string; video_id: string; segments: string }>(
    `SELECT t.id, t.video_id, t.segments
     FROM transcripts t JOIN videos v ON v.id = t.video_id
     WHERE v.video_ext_id = ? AND t.language = 'en' AND t.status = 'completed'`,
    [params.videoExtId],
  );
  if (!transcript) throw new LineEditError('not_found', 'Transcript not found');

  const segments = parseJson<TranscriptSegment[]>(transcript.segments, []);
  const current = segments[params.index];
  if (!current) throw new LineEditError('not_found', 'Subtitle line not found');
  if (current.text !== params.expectedText) {
    throw new LineEditError('conflict', 'The line was changed in the meantime');
  }
  if (text === current.text) return { segment: current, lookups: [] };

  const original = current.original_text ?? current.text;
  const segment: TranscriptSegment = {
    start_time: current.start_time,
    end_time: current.end_time,
    text,
    ...(text === original ? {} : { original_text: original }),
  };
  const nextSegments = segments.map((s, i) => (i === params.index ? segment : s));

  const statements: InStatement[] = [
    {
      sql: 'UPDATE transcripts SET segments = ?, updated_at = ? WHERE id = ?',
      args: [toJson(nextSegments), nowIso(), transcript.id],
    },
  ];

  // Lookups of every user on this video: move the words on the edited line, refresh the saved
  // sentence and context (which may quote the edited line even when no word on it was selected).
  const rows = await queryAll<LookupPositionRow>(
    `SELECT id, user_id, tokens, start_time, end_time, selected_text, sentence,
            context_before, context_after
     FROM user_lookups WHERE video_id = ?`,
    [transcript.video_id],
  );
  const changedIds = new Set<string>();
  for (const row of rows) {
    const saved = parseJson<SelectedToken[]>(row.tokens, []);
    const located = resolveTokenPositions(segments, saved, {
      start: row.start_time,
      end: row.end_time,
    });
    if (!located) continue; // Already out of step with the transcript; leave it as it was.
    const tokens = migrateLineTokens(located, params.index, current.text, text);
    if (!tokens) continue; // Every selected word was deleted; keep the record untouched.
    const d = describeSelection(nextSegments, tokens);
    const tokensJson = toJson(tokens);
    if (
      tokensJson === row.tokens &&
      d.selectedText === row.selected_text &&
      d.sentence === row.sentence &&
      d.contextBefore === row.context_before &&
      d.contextAfter === row.context_after
    ) {
      continue;
    }
    changedIds.add(row.id);
    statements.push({
      sql: `UPDATE user_lookups
            SET tokens = ?, selected_text = ?, sentence = ?, context_before = ?,
                context_after = ?, updated_at = ?
            WHERE id = ?`,
      args: [
        tokensJson,
        d.selectedText,
        d.sentence,
        d.contextBefore,
        d.contextAfter,
        nowIso(),
        row.id,
      ],
    });
  }

  await runBatch(statements);

  const lookups = changedIds.size
    ? (await listLookupsForVideo(params.videoExtId)).filter((l) => changedIds.has(l.id))
    : [];
  return { segment, lookups };
}
