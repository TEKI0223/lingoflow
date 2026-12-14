import 'server-only';

import { nowIso, parseJson, queryOne, run, toJson } from '@/lib/db/client';
import {
  deleteVocabularyIfOrphaned,
  ensureVocabulary,
  getEnglishTranscript,
  getLookupRow,
  requireUserId,
  toWordLookup,
  type LookupRow,
} from '@/lib/db/lookups';
import {
  deleteSenseIfOrphaned,
  senseChosenByUser,
  senseForResult,
  updateSense,
} from '@/lib/db/senses';
import {
  describeSelection,
  MAX_SELECTION_SEGMENT_SPAN,
  MAX_SELECTION_WORDS,
} from '@/lib/utils/selection-context';
import { attachTokenText, parsePositions } from '@/lib/utils/subtitle-tokens';
import { cleanSubtitleFix } from '@/lib/utils/subtitle-fix';
import { cleanCollocations } from '@/lib/utils/collocations';
import {
  LOOKUP_KINDS,
  MAX_QUESTION_LENGTH,
  type LookupEditPayload,
  type LookupReplacement,
  type WordLookup,
} from '@/types/lookup';

/** Editing a saved lookup by hand, and replacing it with a re-query's result. */

/** Columns for a lookup moved onto other words of its video's transcript. */
async function relocateLookup(id: string, rawPositions: unknown): Promise<Record<string, unknown>> {
  const positions = parsePositions(rawPositions, MAX_SELECTION_WORDS);
  if (!positions) throw new Error(`Select 1–${MAX_SELECTION_WORDS} words`);

  const lookup = await queryOne<{ video_id: string }>(
    'SELECT video_id FROM user_lookups WHERE id = ?',
    [id],
  );
  const transcript = lookup ? await getEnglishTranscript(lookup.video_id) : null;
  const segments = transcript?.segments ?? [];

  const tokens = attachTokenText(segments, positions);
  if (!tokens) throw new Error('Selection does not match the saved transcript');
  if (tokens[tokens.length - 1].s - tokens[0].s >= MAX_SELECTION_SEGMENT_SPAN) {
    throw new Error('Selection spans too many subtitle lines');
  }
  const d = describeSelection(segments, tokens);
  return {
    tokens: toJson(tokens),
    transcript_id: transcript?.id ?? null,
    selected_text: d.selectedText,
    sentence: d.sentence,
    context_before: d.contextBefore,
    context_after: d.contextAfter,
    start_time: d.startTime,
    end_time: d.endTime,
  };
}

function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, max);
}

export async function updateLookup(id: string, payload: LookupEditPayload): Promise<WordLookup> {
  const userId = await requireUserId();
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Lookup not found');

  // The subtitle fix and the sense are not edits of the lookup's own text.
  const NOT_EDITS = new Set(['subtitleFix', 'senseId', 'senseDefinition']);
  const patch: Record<string, unknown> = { updated_at: nowIso() };
  if (Object.keys(payload).some((key) => !NOT_EDITS.has(key))) patch.user_edited = 1;
  if (payload.subtitleFix !== undefined)
    patch.subtitle_fix = subtitleFixColumn(payload.subtitleFix);

  const explanation = cleanText(payload.explanation, 4000);
  if (explanation !== undefined) {
    // An example saved without the AI starts with none; others must keep one.
    if (!explanation && row.explanation) throw new Error('Explanation cannot be empty');
    patch.explanation = explanation;
  }
  if (payload.usageNote !== undefined) {
    patch.usage_note = cleanText(payload.usageNote, 2000) || null;
  }
  if (payload.collocations !== undefined) {
    // Collocations belong to the sense once there is one.
    if (row.sense_id)
      await updateSense(userId, row.sense_id, { collocations: payload.collocations });
    else patch.collocations = toJson(cleanCollocations(payload.collocations));
  }
  const senseDefinition = cleanText(payload.senseDefinition, 600);
  if (senseDefinition !== undefined && row.sense_id) {
    await updateSense(userId, row.sense_id, { definition: senseDefinition });
  }
  if (payload.partOfSpeech !== undefined) {
    patch.part_of_speech = cleanText(payload.partOfSpeech, 80) || null;
  }
  if (payload.question !== undefined) {
    patch.question = cleanText(payload.question, MAX_QUESTION_LENGTH) || null;
  }
  if (payload.positions !== undefined) {
    Object.assign(patch, await relocateLookup(id, payload.positions));
  }

  const canonicalForm = cleanText(payload.canonicalForm, 200);
  const kind =
    payload.kind && (LOOKUP_KINDS as readonly string[]).includes(payload.kind)
      ? payload.kind
      : row.kind;
  if (canonicalForm === '') throw new Error('Canonical form cannot be empty');

  const nextCanonical = canonicalForm ?? row.canonical_form;
  if (nextCanonical !== row.canonical_form || kind !== row.kind) {
    patch.canonical_form = nextCanonical;
    patch.kind = kind;
    patch.vocabulary_id = await ensureVocabulary(userId, {
      canonicalForm: nextCanonical,
      kind,
      components: parseJson<string[]>(row.components, []),
      explanation: (patch.explanation as string | undefined) ?? row.explanation,
    });
  }
  // Another entry gets a new, empty sense to define (or to swap for one it has); otherwise the
  // user may move the lookup to another sense of its entry.
  const vocabularyId = (patch.vocabulary_id as string | null | undefined) ?? row.vocabulary_id;
  if (vocabularyId && (patch.vocabulary_id !== undefined || payload.senseId !== undefined)) {
    const wanted =
      patch.vocabulary_id !== undefined && patch.vocabulary_id !== row.vocabulary_id
        ? 'new'
        : payload.senseId;
    if (wanted && wanted !== row.sense_id) {
      patch.sense_id = await senseChosenByUser(
        userId,
        vocabularyId,
        wanted,
        (patch.part_of_speech as string | null | undefined) ?? row.part_of_speech,
      );
    }
  }

  const columns = Object.keys(patch);
  await run(
    `UPDATE user_lookups SET ${columns.map((c) => `${c} = ?`).join(', ')}
     WHERE id = ? AND user_id = ?`,
    [...columns.map((c) => patch[c] as string | number | null), id, userId],
  );

  await cleanUpAfterMove(userId, row, patch);
  const updated = await getLookupRow(id, userId);
  if (!updated) throw new Error('Lookup not found');
  return toWordLookup(updated);
}

/** Removes the sense and entry a lookup left, if nothing else uses them. */
async function cleanUpAfterMove(userId: string, row: LookupRow, patch: Record<string, unknown>) {
  if (row.sense_id && patch.sense_id && patch.sense_id !== row.sense_id) {
    await deleteSenseIfOrphaned(userId, row.sense_id);
  }
  if (row.vocabulary_id && patch.vocabulary_id && patch.vocabulary_id !== row.vocabulary_id) {
    await deleteVocabularyIfOrphaned(userId, row.vocabulary_id);
  }
}

/** The subtitle_fix column for a fix sent by the client (cleaned), or null. */
function subtitleFixColumn(fix: unknown): string | null {
  if (!fix || typeof fix !== 'object') return null;
  const { wrong, correct } = fix as Record<string, unknown>;
  const clean = cleanSubtitleFix(wrong, correct);
  return clean ? toJson(clean) : null;
}

/**
 * Puts a re-query's result in place of a saved lookup's content (the user chose it after
 * comparing). Keeps the id and creation time; it is the AI's text again, so not user-edited.
 */
export async function replaceLookupResult(
  id: string,
  replacement: LookupReplacement,
): Promise<WordLookup> {
  const userId = await requireUserId();
  const row = await getLookupRow(id, userId);
  if (!row) throw new Error('Lookup not found');

  const explanation = cleanText(replacement.explanation, 4000);
  const canonicalForm = cleanText(replacement.canonicalForm, 200);
  if (!explanation) throw new Error('Explanation cannot be empty');
  if (!canonicalForm) throw new Error('Canonical form cannot be empty');
  const kind = (LOOKUP_KINDS as readonly string[]).includes(replacement.kind)
    ? replacement.kind
    : row.kind;
  const components = Array.isArray(replacement.components)
    ? replacement.components.filter((c): c is string => typeof c === 'string').slice(0, 20)
    : [];

  const collocations = cleanCollocations(replacement.collocations);
  const vocabularyId = await ensureVocabulary(userId, {
    canonicalForm,
    kind,
    components,
    explanation,
  });
  const partOfSpeech = cleanText(replacement.partOfSpeech, 80) || null;
  const patch: Record<string, unknown> = {
    ...(await relocateLookup(id, replacement.positions)),
    canonical_form: canonicalForm,
    kind,
    part_of_speech: partOfSpeech,
    explanation,
    usage_note: cleanText(replacement.usageNote, 2000) || null,
    collocations: toJson(collocations),
    components: toJson(components),
    model: cleanText(replacement.model, 120) || null,
    subtitle_fix: subtitleFixColumn(replacement.subtitleFix),
    question: cleanText(replacement.question, MAX_QUESTION_LENGTH) || null,
    user_edited: 0,
    updated_at: nowIso(),
    vocabulary_id: vocabularyId,
    sense_id: vocabularyId
      ? await senseForResult(userId, vocabularyId, {
          senseId: replacement.senseId === 'new' ? null : replacement.senseId,
          senseDefinition: cleanText(replacement.senseDefinition, 600) ?? '',
          partOfSpeech,
          collocations,
        })
      : null,
  };

  const columns = Object.keys(patch);
  await run(
    `UPDATE user_lookups SET ${columns.map((c) => `${c} = ?`).join(', ')}
     WHERE id = ? AND user_id = ?`,
    [...columns.map((c) => patch[c] as string | number | null), id, userId],
  );
  await cleanUpAfterMove(userId, row, patch);
  const updated = await getLookupRow(id, userId);
  if (!updated) throw new Error('Lookup not found');
  return toWordLookup(updated);
}
