/**
 * Filing lookups made before senses existed under senses of their entries, in batches the AI
 * answers (scripts/backfill-senses.ts). Pure: building the prompt and checking the answer.
 */

export interface BackfillExample {
  id: string;
  selectedText: string;
  sentence: string;
  explanation: string;
  partOfSpeech: string | null;
}

export interface BackfillEntry {
  vocabularyId: string;
  canonicalForm: string;
  kind: string;
  /** Senses the entry already has. */
  senses: { id: string; definition: string; partOfSpeech: string | null }[];
  /** Its lookups that have no sense yet. */
  examples: BackfillExample[];
}

export interface BackfillAnswer {
  entries: {
    entry: string;
    senses: { ref: string; definition: string; part_of_speech: string; examples: string[] }[];
  }[];
}

/** One sense to create (senseId null) or reuse, and the lookups to file under it. */
export interface BackfillAssignment {
  vocabularyId: string;
  senseId: string | null;
  definition: string;
  partOfSpeech: string | null;
  lookupIds: string[];
}

export const BACKFILL_SCHEMA = {
  type: 'object',
  properties: {
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          entry: { type: 'string' },
          senses: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                ref: { type: 'string' },
                definition: { type: 'string' },
                part_of_speech: { type: 'string' },
                examples: { type: 'array', items: { type: 'string' } },
              },
              required: ['ref', 'definition', 'part_of_speech', 'examples'],
              additionalProperties: false,
            },
          },
        },
        required: ['entry', 'senses'],
        additionalProperties: false,
      },
    },
  },
  required: ['entries'],
  additionalProperties: false,
} as const;

const entryRef = (i: number) => `E${i + 1}`;
const exampleRef = (i: number, j: number) => `E${i + 1}.x${j + 1}`;
const senseRef = (i: number, k: number) => `E${i + 1}.S${k + 1}`;

/** The batch as the prompt: each entry, its existing senses and its unfiled examples. */
export function buildBackfillPrompt(entries: BackfillEntry[]): string {
  const lines: string[] = [];
  entries.forEach((entry, i) => {
    lines.push(`## ${entryRef(i)}: ${entry.canonicalForm} (${entry.kind})`);
    entry.senses.forEach((s, k) => {
      const pos = s.partOfSpeech ? ` (${s.partOfSpeech})` : '';
      lines.push(`Existing sense [${senseRef(i, k)}]${pos}: ${s.definition || '(no definition)'}`);
    });
    entry.examples.forEach((ex, j) => {
      lines.push(
        `Example [${exampleRef(i, j)}] selected "${ex.selectedText}" in: ${ex.sentence}`,
        `  meaning noted then: ${ex.explanation}${ex.partOfSpeech ? ` (${ex.partOfSpeech})` : ''}`,
      );
    });
    lines.push('');
  });
  return lines.join('\n');
}

/**
 * The AI's answer as senses to create or reuse. Each example is filed at most once, only under an
 * entry it belongs to; references that do not exist are ignored, and so are new senses with no
 * definition. Examples left out stay unfiled for the next run.
 */
export function readBackfillAnswer(
  entries: BackfillEntry[],
  answer: BackfillAnswer,
): BackfillAssignment[] {
  const out: BackfillAssignment[] = [];
  const filed = new Set<string>();
  for (const item of Array.isArray(answer?.entries) ? answer.entries : []) {
    const i = entries.findIndex((_, n) => entryRef(n) === item?.entry?.trim());
    if (i < 0) continue;
    const entry = entries[i];
    for (const sense of Array.isArray(item.senses) ? item.senses : []) {
      const lookupIds: string[] = [];
      for (const ref of Array.isArray(sense?.examples) ? sense.examples : []) {
        const j = entry.examples.findIndex((_, n) => exampleRef(i, n) === String(ref).trim());
        const id = j >= 0 ? entry.examples[j].id : null;
        if (id && !filed.has(id)) {
          filed.add(id);
          lookupIds.push(id);
        }
      }
      if (lookupIds.length === 0) continue;
      const k = entry.senses.findIndex((_, n) => senseRef(i, n) === sense.ref?.trim());
      const definition = (sense.definition ?? '').trim();
      if (k < 0 && !definition) {
        for (const id of lookupIds) filed.delete(id);
        continue;
      }
      out.push({
        vocabularyId: entry.vocabularyId,
        senseId: k >= 0 ? entry.senses[k].id : null,
        definition,
        partOfSpeech: (sense.part_of_speech ?? '').trim() || null,
        lookupIds,
      });
    }
  }
  return out;
}
