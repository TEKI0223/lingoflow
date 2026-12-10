import 'server-only';

import type { InStatement } from '@libsql/client';
import { getCurrentUserId } from '@/lib/auth/current-user';
import { newId, queryAll, queryOne, runBatch } from '@/lib/db/client';
import type { VocabularyExplanation } from '@/lib/ai/services';
import type { CcSelection } from '@/types/transcript';

export async function getSavedVocabularyForTranscript(
  transcriptId: string,
): Promise<Record<string, VocabularyExplanation>> {
  const userId = await getCurrentUserId();
  if (!userId) return {};

  try {
    const rows = await queryAll<{
      selected_text: string;
      canonical_form: string;
      explanation: string;
    }>(
      `SELECT a.selected_text, v.canonical_form, v.explanation
       FROM user_annotations a JOIN user_vocabulary v ON v.id = a.vocabulary_id
       WHERE a.user_id = ? AND a.transcript_id = ?`,
      [userId, transcriptId],
    );
    const definitions: Record<string, VocabularyExplanation> = {};
    for (const row of rows) {
      if (!row.selected_text) continue;
      definitions[row.selected_text] = {
        original_text: row.selected_text,
        canonical_form: row.canonical_form,
        explanation: row.explanation,
      };
    }
    return definitions;
  } catch (err) {
    console.error('[DB: Vocabulary] Failed to fetch saved vocabulary:', err);
    return {};
  }
}

export async function getSavedCcSelectionsForTranscript(
  transcriptId: string,
): Promise<CcSelection[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];

  try {
    const rows = await queryAll<{
      selected_text: string;
      segment_index: number;
      start_word_index: number;
      end_word_index: number;
    }>(
      `SELECT selected_text, segment_index, start_word_index, end_word_index
       FROM user_annotations
       WHERE user_id = ? AND transcript_id = ? AND source_mode = 'cc'
         AND segment_index IS NOT NULL AND start_word_index IS NOT NULL AND end_word_index IS NOT NULL
       ORDER BY segment_index, start_word_index`,
      [userId, transcriptId],
    );

    const selections = new Map<string, CcSelection>();
    for (const row of rows) {
      if (row.selected_text == null) continue;
      const id =
        row.start_word_index === row.end_word_index
          ? `${row.segment_index}-${row.start_word_index}`
          : `${row.segment_index}-${row.start_word_index}-${row.end_word_index}`;
      selections.set(id, {
        id,
        segmentIndex: row.segment_index,
        startWordIndex: row.start_word_index,
        endWordIndex: row.end_word_index,
        text: row.selected_text,
      });
    }
    return Array.from(selections.values());
  } catch (err) {
    console.error('[DB: Vocabulary] Failed to fetch saved CC selections:', err);
    return [];
  }
}

/**
 * Saves the vocabulary definitions extracted by the AI and links them to the transcript as user_annotations.
 */
export async function saveVocabularyAndAnnotations(
  videoExtId: string,
  definitions: Record<string, VocabularyExplanation>,
  sourceMode: 'cc' | 'scribe' = 'scribe',
  ccSelections: CcSelection[] = [],
) {
  const definitionEntries = Object.values(definitions);
  if (definitionEntries.length === 0) return;

  try {
    const userId = await getCurrentUserId();
    if (!userId) {
      console.warn('[DB: Vocabulary] Skipping save because no user is selected.');
      return;
    }

    // 1. The video's transcript
    const transcript = await queryOne<{ id: string }>(
      `SELECT t.id FROM transcripts t JOIN videos v ON v.id = t.video_id
       WHERE v.video_ext_id = ? LIMIT 1`,
      [videoExtId],
    );
    if (!transcript) {
      console.warn('[DB: Vocabulary] Could not find transcript for video:', videoExtId);
      return;
    }

    // 2. Insert or update the canonical vocabulary (one row per canonical form)
    const vocab = new Map<string, string>();
    for (const def of definitionEntries) {
      const canonicalForm = def.canonical_form.trim();
      if (canonicalForm) vocab.set(canonicalForm, def.explanation);
    }
    if (vocab.size === 0) return;

    await runBatch(
      [...vocab].map(([canonicalForm, explanation]) => ({
        sql: `INSERT INTO user_vocabulary (id, user_id, canonical_form, explanation)
              VALUES (?, ?, ?, ?)
              ON CONFLICT (user_id, canonical_form) DO UPDATE SET explanation = excluded.explanation`,
        args: [newId(), userId, canonicalForm, explanation],
      })),
    );
    const forms = [...vocab.keys()];
    const vocabRows = await queryAll<{ id: string; canonical_form: string }>(
      `SELECT id, canonical_form FROM user_vocabulary
       WHERE user_id = ? AND canonical_form IN (${forms.map(() => '?').join(', ')})`,
      [userId, ...forms],
    );
    const vocabIdByCanonicalForm = new Map(vocabRows.map((v) => [v.canonical_form, v.id]));

    // 3. Annotations linking the highlighted words to the transcript and the vocabulary
    const definitionByText = new Map<string, VocabularyExplanation>();
    definitionEntries.forEach((def) => {
      definitionByText.set(def.original_text.trim(), def);
      definitionByText.set(def.original_text.trim().toLowerCase(), def);
    });

    if (sourceMode === 'cc' && ccSelections.length > 0) {
      const statements: InStatement[] = [];
      for (const sel of ccSelections) {
        const def =
          definitionByText.get(sel.text.trim()) ??
          definitionByText.get(sel.text.trim().toLowerCase());
        const vocabularyId = def
          ? (vocabIdByCanonicalForm.get(def.canonical_form.trim()) ?? null)
          : null;
        // Replace an existing row at the same position to avoid duplicates
        statements.push({
          sql: `DELETE FROM user_annotations
                WHERE user_id = ? AND transcript_id = ? AND source_mode = 'cc'
                  AND segment_index = ? AND start_word_index = ? AND end_word_index = ?`,
          args: [userId, transcript.id, sel.segmentIndex, sel.startWordIndex, sel.endWordIndex],
        });
        statements.push({
          sql: `INSERT INTO user_annotations
                  (id, user_id, transcript_id, vocabulary_id, selected_text, segment_index,
                   start_word_index, end_word_index, annotation_type, source_mode)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'note', 'cc')`,
          args: [
            newId(),
            userId,
            transcript.id,
            vocabularyId,
            sel.text,
            sel.segmentIndex,
            sel.startWordIndex,
            sel.endWordIndex,
          ],
        });
      }
      await runBatch(statements);
      return;
    }

    await runBatch(
      definitionEntries.map((def) => ({
        sql: `INSERT INTO user_annotations
                (id, user_id, transcript_id, vocabulary_id, selected_text, annotation_type, source_mode)
              VALUES (?, ?, ?, ?, ?, 'note', ?)`,
        args: [
          newId(),
          userId,
          transcript.id,
          vocabIdByCanonicalForm.get(def.canonical_form.trim()) ?? null,
          def.original_text,
          sourceMode,
        ],
      })),
    );
  } catch (error) {
    console.error('[DB: Vocabulary Flow] Unexpected error:', error);
  }
}
