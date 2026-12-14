/**
 * Files lookups made before senses existed under senses of their entries, with the AI writing each
 * new sense's English definition (wip/topics/2026-12-14-senses.md). Back up first.
 *
 *   npm run db:backfill-senses -- --dry-run      # show the first batch's prompt, change nothing
 *   npm run db:backfill-senses                   # run (Claude Sonnet, 25 entries per call)
 *   npm run db:backfill-senses -- --model claude-cli-haiku --batch 10 --limit 1
 *
 * Only lookups with no sense are touched, so an interrupted run can simply be run again.
 */
import { generateAIJson } from '../lib/ai/client';
import { SENSE_DEFINITION_RULE } from '../lib/ai/lookup';
import { parseJson, queryAll, run } from '../lib/db/client';
import { createSense } from '../lib/db/senses';
import {
  BACKFILL_SCHEMA,
  buildBackfillPrompt,
  readBackfillAnswer,
  type BackfillAnswer,
  type BackfillEntry,
} from '../lib/dictionary/sense-backfill';
import { mergeCollocations, type Collocation } from '../lib/utils/collocations';

process.loadEnvFile?.('.env.local');

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dryRun = args.includes('--dry-run');
const modelId = option('model') ?? 'claude-cli-sonnet';
const batchSize = Number(option('batch') ?? 25);
const limit = Number(option('limit') ?? Infinity);

const SYSTEM_PROMPT = `You organise a language learner's dictionary. Each entry below is an English word or expression the learner looked up while watching videos. Each example is one place it was looked up: the subtitle line, and the meaning noted then (often in Chinese, about that one sentence).

For every entry, file each of its examples under a sense:
- If an existing sense of the entry has the same meaning as the example, use it: put its reference (e.g. "E1.S1") in ref and leave definition empty.
- Otherwise make a new sense: ref empty, and definition: ${SENSE_DEFINITION_RULE}.
- Examples of one entry with the same meaning share one sense; make separate senses only for clearly different meanings, at the level of a learner's dictionary.
- part_of_speech: the sense's part of speech in English (e.g. "verb", "noun"; for multi-word expressions their role, e.g. "verb phrase").
- examples: the references of the examples filed under the sense (e.g. ["E1.x1"]). File every example exactly once.

Return {"entries": [{"entry": "E1", "senses": [...]}, ...]} with every entry.`;

interface Row {
  id: string;
  user_id: string;
  vocabulary_id: string;
  canonical_form: string;
  kind: string;
  selected_text: string;
  sentence: string;
  explanation: string;
  part_of_speech: string | null;
  collocations: string;
}

async function unfiledEntries(): Promise<(BackfillEntry & { userId: string })[]> {
  const rows = await queryAll<Row>(
    `SELECT l.id, l.user_id, l.vocabulary_id, v.canonical_form, v.kind, l.selected_text,
            l.sentence, l.explanation, l.part_of_speech, l.collocations
     FROM user_lookups l JOIN user_vocabulary v ON v.id = l.vocabulary_id
     WHERE l.sense_id IS NULL
     ORDER BY l.user_id, v.canonical_form, l.created_at`,
  );
  const byEntry = new Map<string, BackfillEntry & { userId: string }>();
  for (const r of rows) {
    let entry = byEntry.get(r.vocabulary_id);
    if (!entry) {
      const senses = await queryAll<{
        id: string;
        definition: string;
        part_of_speech: string | null;
      }>(
        'SELECT id, definition, part_of_speech FROM user_senses WHERE vocabulary_id = ? ORDER BY created_at',
        [r.vocabulary_id],
      );
      entry = {
        userId: r.user_id,
        vocabularyId: r.vocabulary_id,
        canonicalForm: r.canonical_form,
        kind: r.kind,
        senses: senses.map((s) => ({
          id: s.id,
          definition: s.definition,
          partOfSpeech: s.part_of_speech,
        })),
        examples: [],
      };
      byEntry.set(r.vocabulary_id, entry);
    }
    entry.examples.push({
      id: r.id,
      selectedText: r.selected_text,
      sentence: r.sentence,
      explanation: r.explanation,
      partOfSpeech: r.part_of_speech,
    });
  }
  return [...byEntry.values()];
}

async function main() {
  const entries = await unfiledEntries();
  const lookups = entries.reduce((n, e) => n + e.examples.length, 0);
  const batches: (typeof entries)[] = [];
  for (let i = 0; i < entries.length; i += batchSize) batches.push(entries.slice(i, i + batchSize));
  console.log(
    `${lookups} lookups without a sense in ${entries.length} entries: ${batches.length} call(s) of up to ${batchSize} entries (${modelId}).`,
  );
  if (dryRun) {
    if (batches[0]) console.log(`\n--- first batch ---\n${buildBackfillPrompt(batches[0])}`);
    return;
  }

  let filed = 0;
  for (const [n, batch] of batches.slice(0, limit).entries()) {
    const started = Date.now();
    const { data } = await generateAIJson<BackfillAnswer>(buildBackfillPrompt(batch), {
      modelId,
      schema: BACKFILL_SCHEMA as unknown as Record<string, unknown>,
      systemPrompt: SYSTEM_PROMPT,
    });
    const assignments = readBackfillAnswer(batch, data);
    for (const a of assignments) {
      const userId = batch.find((e) => e.vocabularyId === a.vocabularyId)!.userId;
      let senseId = a.senseId;
      if (!senseId) {
        // A new sense takes the collocations its examples were given.
        const lists = await queryAll<{ collocations: string }>(
          `SELECT collocations FROM user_lookups WHERE id IN (${a.lookupIds.map(() => '?').join(', ')})`,
          a.lookupIds,
        );
        senseId = await createSense(userId, a.vocabularyId, {
          definition: a.definition,
          partOfSpeech: a.partOfSpeech,
          collocations: mergeCollocations(
            lists.map((l) => parseJson<Collocation[]>(l.collocations, [])),
          ),
          source: 'ai',
        });
      }
      for (const id of a.lookupIds) {
        await run('UPDATE user_lookups SET sense_id = ? WHERE id = ? AND sense_id IS NULL', [
          senseId,
          id,
        ]);
        filed++;
      }
    }
    const sent = batch.reduce((k, e) => k + e.examples.length, 0);
    const done = assignments.reduce((k, a) => k + a.lookupIds.length, 0);
    console.log(
      `batch ${n + 1}/${batches.length}: filed ${done}/${sent} lookups in ${((Date.now() - started) / 1000).toFixed(0)} s`,
    );
  }
  console.log(`\nFiled ${filed} of ${lookups} lookups.`);
  await printDictionary();
}

/** Entry → sense → examples, for the user to look over. */
async function printDictionary() {
  const rows = await queryAll<{
    canonical_form: string;
    sense_id: string;
    definition: string;
    part_of_speech: string | null;
    selected_text: string;
  }>(
    `SELECT v.canonical_form, s.id AS sense_id, s.definition, s.part_of_speech, l.selected_text
     FROM user_lookups l
     JOIN user_senses s ON s.id = l.sense_id
     JOIN user_vocabulary v ON v.id = s.vocabulary_id
     ORDER BY v.canonical_form, s.created_at, l.created_at`,
  );
  let entry = '';
  let sense = '';
  for (const r of rows) {
    if (r.canonical_form !== entry) {
      entry = r.canonical_form;
      sense = '';
      console.log(`\n${entry}`);
    }
    if (r.sense_id !== sense) {
      sense = r.sense_id;
      console.log(`  - ${r.part_of_speech ? `(${r.part_of_speech}) ` : ''}${r.definition}`);
    }
    console.log(`      · ${r.selected_text}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
