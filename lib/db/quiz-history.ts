import 'server-only';

import { queryAll, queryOne } from '@/lib/db/client';
import { requireUserId } from '@/lib/db/lookups';
import { loadQuizCandidates } from '@/lib/db/quiz';
import { recordSenseEvent } from '@/lib/db/sense-events';
import type { TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { QuizOverview } from '@/types/quiz';

/** The quiz's own records: answers are familiarity events with source 'quiz'. */

const HISTORY_LIMIT = 200;

/** Records an answer as a familiarity event. */
export function recordQuizAnswer(params: {
  senseId: string;
  remembered: boolean;
  videoExtId: string | null;
  positions: TokenPosition[] | null;
}): Promise<string> {
  return recordSenseEvent({
    senseId: params.senseId,
    kind: params.remembered ? 'remembered' : 'forgot',
    videoExtId: params.videoExtId,
    positions: params.positions,
    source: 'quiz',
  });
}

/** The start of today on this machine, as an ISO time. */
function startOfToday(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

interface CountRow {
  answered: number;
  remembered: number | null;
  senses: number;
}

interface HistoryRow {
  id: string;
  kind: string;
  created_at: string;
  sense_id: string;
  expression: string | null;
  definition: string;
  sentence: string | null;
  explanation: string | null;
  title: string | null;
}

export async function getQuizOverview(): Promise<QuizOverview> {
  const userId = await requireUserId();
  const counts = (since: string) =>
    queryOne<CountRow>(
      `SELECT COUNT(*) AS answered, SUM(kind = 'remembered') AS remembered,
              COUNT(DISTINCT sense_id) AS senses
       FROM user_sense_events WHERE user_id = ? AND source = 'quiz' AND created_at >= ?`,
      [userId, since],
    );
  const [all, today, history, candidates] = await Promise.all([
    counts(''),
    counts(startOfToday()),
    queryAll<HistoryRow>(
      `SELECT e.id, e.kind, e.created_at, e.sense_id, voc.canonical_form AS expression,
              s.definition, l.sentence, l.explanation, v.title
       FROM user_sense_events e
       JOIN user_senses s ON s.id = e.sense_id
       LEFT JOIN user_vocabulary voc ON voc.id = s.vocabulary_id
       LEFT JOIN videos v ON v.id = e.video_id
       LEFT JOIN user_lookups l ON l.id = (
         SELECT x.id FROM user_lookups x
         WHERE x.sense_id = e.sense_id AND x.video_id = e.video_id LIMIT 1)
       WHERE e.user_id = ? AND e.source = 'quiz'
       ORDER BY e.created_at DESC LIMIT ?`,
      [userId, HISTORY_LIMIT],
    ),
    loadQuizCandidates(userId),
  ]);
  const tally = (row: CountRow | null) => {
    const answered = Number(row?.answered ?? 0);
    const remembered = Number(row?.remembered ?? 0);
    return { answered, remembered, forgot: answered - remembered };
  };
  const now = Date.now();
  return {
    today: tally(today),
    total: { ...tally(all), repeated: Number(all?.answered ?? 0) - Number(all?.senses ?? 0) },
    senses: {
      total: candidates.length,
      due: candidates.filter((c) => c.dueAt <= now).length,
    },
    history: history.map((row) => ({
      id: row.id,
      remembered: row.kind === 'remembered',
      at: row.created_at,
      senseId: row.sense_id,
      expression: row.expression ?? '',
      definition: row.definition,
      sentence: row.sentence,
      explanation: row.explanation,
      videoTitle: row.title,
    })),
  };
}
