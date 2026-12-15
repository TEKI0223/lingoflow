import 'server-only';

import { parseJson, queryAll, run } from '@/lib/db/client';
import { requireUserId } from '@/lib/db/lookups';
import {
  familiarityScore,
  orderForQuiz,
  quizDueAt,
  type FamiliarityEvent,
} from '@/lib/dictionary/familiarity';
import type { SelectedToken } from '@/lib/utils/subtitle-tokens';
import type { QuizItem } from '@/types/quiz';

/**
 * Quiz questions: the current user's senses (with an English definition and an example in a
 * video), the due ones first and the least known of those first (`lib/dictionary/familiarity.ts`).
 */

interface SenseRow {
  id: string;
  definition: string;
  part_of_speech: string | null;
  expression: string;
}

interface ExampleRow {
  id: string;
  sense_id: string;
  created_at: string;
  tokens: string;
  sentence: string;
  start_time: number;
  end_time: number;
  explanation: string;
  video_ext_id: string;
  url: string;
  title: string | null;
}

interface EventRow {
  sense_id: string;
  kind: FamiliarityEvent['kind'];
  created_at: string;
  lookup_id: string | null;
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(key(row));
    if (list) list.push(row);
    else map.set(key(row), [row]);
  }
  return map;
}

const pickOne = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** Every sense that can be asked, with how well it is known and when it is due. */
export async function loadQuizCandidates(userId: string) {
  const [senses, examples, events] = await Promise.all([
    queryAll<SenseRow>(
      `SELECT s.id, s.definition, s.part_of_speech, v.canonical_form AS expression
       FROM user_senses s JOIN user_vocabulary v ON v.id = s.vocabulary_id
       WHERE s.user_id = ? AND trim(s.definition) <> ''`,
      [userId],
    ),
    queryAll<ExampleRow>(
      `SELECT l.id, l.sense_id, l.created_at, l.tokens, l.sentence, l.start_time, l.end_time,
              l.explanation, v.video_ext_id, v.url, v.title
       FROM user_lookups l JOIN videos v ON v.id = l.video_id
       WHERE l.user_id = ? AND l.sense_id IS NOT NULL`,
      [userId],
    ),
    queryAll<EventRow>(
      'SELECT sense_id, kind, created_at, lookup_id FROM user_sense_events WHERE user_id = ?',
      [userId],
    ),
  ]);
  const examplesBySense = groupBy(examples, (e) => e.sense_id);
  const eventsBySense = groupBy(events, (e) => e.sense_id);
  const now = Date.now();

  return senses
    .filter((sense) => examplesBySense.has(sense.id))
    .map((sense) => {
      const senseExamples = examplesBySense.get(sense.id) as ExampleRow[];
      const senseEvents = (eventsBySense.get(sense.id) ?? []).map((e) => ({
        kind: e.kind,
        at: e.created_at,
        lookupId: e.lookup_id,
      }));
      const byTime = senseExamples.map((e) => ({ id: e.id, at: e.created_at }));
      return {
        id: sense.id,
        sense,
        examples: senseExamples,
        score: familiarityScore(senseEvents, byTime, now),
        dueAt: quizDueAt(senseEvents, byTime),
      };
    });
}

/** Up to `limit` questions, leaving out the senses in `exclude` (asked already this round). */
export async function listQuizItems(limit: number, exclude: string[] = []): Promise<QuizItem[]> {
  const userId = await requireUserId();
  const skip = new Set(exclude);
  const candidates = (await loadQuizCandidates(userId)).filter((c) => !skip.has(c.id));
  return orderForQuiz(candidates, Date.now())
    .slice(0, limit)
    .map(({ sense, examples }) => {
      const example = pickOne(examples);
      return {
        senseId: sense.id,
        expression: sense.expression,
        partOfSpeech: sense.part_of_speech,
        definition: sense.definition,
        example: {
          lookupId: example.id,
          videoExtId: example.video_ext_id,
          videoUrl: example.url,
          videoTitle: example.title,
          startTime: example.start_time,
          endTime: example.end_time,
          sentence: example.sentence,
          tokens: parseJson<SelectedToken[]>(example.tokens, []),
          explanation: example.explanation,
        },
      };
    });
}

/** The machine's local date, YYYY-MM-DD. */
function localDate(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** True the first time it is asked on a day (and remembers that it was). */
export async function claimDailyQuiz(): Promise<boolean> {
  const userId = await requireUserId();
  const today = localDate();
  const changed = await run(
    `UPDATE users SET quiz_prompted_on = ?
     WHERE id = ? AND (quiz_prompted_on IS NULL OR quiz_prompted_on <> ?)`,
    [today, userId, today],
  );
  return changed > 0;
}
