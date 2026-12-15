import type { QuizItem, QuizOverview } from '@/types/quiz';

/** The next quiz questions, leaving out the senses already asked this round. */
export async function fetchQuizItems(limit: number, exclude: string[]): Promise<QuizItem[]> {
  const params = new URLSearchParams({ limit: String(limit), exclude: exclude.join(',') });
  const res = await fetch(`/api/quiz?${params}`);
  if (!res.ok) throw new Error(res.statusText);
  return ((await res.json()) as { items: QuizItem[] }).items;
}

/** On pressing play: questions for the first play of the day, or none. */
export async function claimDailyQuiz(): Promise<QuizItem[]> {
  const res = await fetch('/api/quiz/daily', { method: 'POST' });
  if (!res.ok) return [];
  return ((await res.json()) as { items: QuizItem[] }).items;
}

/** Records a quiz answer (a familiarity event). */
export async function sendQuizAnswer(item: QuizItem, remembered: boolean): Promise<void> {
  const res = await fetch('/api/quiz/answers', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      senseId: item.senseId,
      remembered,
      videoId: item.example.videoExtId,
      positions: item.example.tokens.map(({ s, w }) => ({ s, w })),
    }),
  });
  if (!res.ok) throw new Error(res.statusText);
}

export async function fetchQuizOverview(): Promise<QuizOverview> {
  const res = await fetch('/api/quiz/overview');
  if (!res.ok) throw new Error(res.statusText);
  return (await res.json()) as QuizOverview;
}
