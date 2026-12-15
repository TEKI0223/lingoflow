import 'server-only';

import { newId, queryOne, run, toJson } from '@/lib/db/client';
import { getLookupRow, getVideoLookupContext, requireUserId, toWordLookup } from '@/lib/db/lookups';
import { describeSelection, MAX_SELECTION_SEGMENT_SPAN } from '@/lib/utils/selection-context';
import { attachTokenText, type TokenPosition } from '@/lib/utils/subtitle-tokens';
import { SENSE_EVENT_KINDS, type SenseEventKind, type WordLookup } from '@/types/lookup';

/**
 * Familiarity events on a sense (wip/topics/2026-12-14-senses.md): the learner saw a word they had
 * looked up before and either needed the old definition ("forgot") or knew it ("remembered").
 * Familiarity is computed from these and from repeated lookups; no score is stored.
 */

export class SenseEventError extends Error {}

async function requireSense(userId: string, senseId: string) {
  const sense = await queryOne<{ id: string }>(
    'SELECT id FROM user_senses WHERE id = ? AND user_id = ?',
    [senseId, userId],
  );
  if (!sense) throw new SenseEventError('Sense not found');
}

/** Records an event where the learner met the sense: a video and the words selected there. */
export async function recordSenseEvent(params: {
  senseId: string;
  kind: SenseEventKind;
  videoExtId: string | null;
  positions: TokenPosition[] | null;
  /** Where it was recorded: the looked-up-before hint (default) or the quiz. */
  source?: 'hint' | 'quiz';
}): Promise<string> {
  const userId = await requireUserId();
  if (!SENSE_EVENT_KINDS.includes(params.kind)) throw new SenseEventError('Unknown event kind');
  await requireSense(userId, params.senseId);
  const video = params.videoExtId
    ? await queryOne<{ id: string }>('SELECT id FROM videos WHERE video_ext_id = ? LIMIT 1', [
        params.videoExtId,
      ])
    : null;
  const id = newId();
  await run(
    `INSERT INTO user_sense_events (id, user_id, sense_id, kind, video_id, tokens, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      params.senseId,
      params.kind,
      video?.id ?? null,
      params.positions?.length ? toJson(params.positions.map(({ s, w }) => ({ s, w }))) : null,
      params.source ?? 'hint',
    ],
  );
  return id;
}

/** Takes an event back (the button was pressed by mistake). */
export async function deleteSenseEvent(id: string): Promise<void> {
  const userId = await requireUserId();
  await run('DELETE FROM user_sense_events WHERE id = ? AND user_id = ?', [id, userId]);
}

/**
 * Saves the selected words as one more example of a sense, without the AI: no explanation (the
 * learner may write one), the sense's entry and part of speech. Links the event, if given.
 */
export async function addSenseExample(params: {
  senseId: string;
  videoExtId: string;
  positions: TokenPosition[];
  eventId: string | null;
}): Promise<WordLookup> {
  const userId = await requireUserId();
  const sense = await queryOne<{
    vocabulary_id: string;
    part_of_speech: string | null;
    canonical_form: string;
    kind: string;
    components: string;
  }>(
    `SELECT s.vocabulary_id, s.part_of_speech, v.canonical_form, v.kind, v.components
     FROM user_senses s JOIN user_vocabulary v ON v.id = s.vocabulary_id
     WHERE s.id = ? AND s.user_id = ?`,
    [params.senseId, userId],
  );
  if (!sense) throw new SenseEventError('Sense not found');

  const context = await getVideoLookupContext(params.videoExtId);
  if (!context || context.segments.length === 0) throw new SenseEventError('No transcript found');
  const tokens = attachTokenText(context.segments, params.positions);
  if (!tokens) throw new SenseEventError('Selection does not match the saved transcript');
  if (tokens[tokens.length - 1].s - tokens[0].s >= MAX_SELECTION_SEGMENT_SPAN) {
    throw new SenseEventError('Selection spans too many subtitle lines');
  }
  const d = describeSelection(context.segments, tokens);

  const id = newId();
  await run(
    `INSERT INTO user_lookups (
       id, user_id, video_id, transcript_id, vocabulary_id, sense_id, selected_text, tokens,
       start_time, end_time, sentence, context_before, context_after, canonical_form, kind,
       part_of_speech, explanation, components, locale)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 'zh')`,
    [
      id,
      userId,
      context.videoId,
      context.transcriptId,
      sense.vocabulary_id,
      params.senseId,
      d.selectedText,
      toJson(tokens),
      d.startTime,
      d.endTime,
      d.sentence,
      d.contextBefore,
      d.contextAfter,
      sense.canonical_form,
      sense.kind,
      sense.part_of_speech,
      sense.components,
    ],
  );
  if (params.eventId) {
    await run(
      `UPDATE user_sense_events SET lookup_id = ? WHERE id = ? AND user_id = ? AND sense_id = ?`,
      [id, params.eventId, userId, params.senseId],
    );
  }
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Failed to save the example');
  return toWordLookup(row);
}
