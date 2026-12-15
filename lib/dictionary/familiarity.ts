/**
 * How well the learner knows each sense, worked out from what happened to it (nothing is stored):
 * "remembered" / "forgot" events (from the looked-up-before hint and the quiz), "used" /
 * "used_hinted" (from writing: written by the learner, or taken from the word bank) and lookups of the
 * same sense again. A lookup made by "add as example" is the same moment as its "forgot" event and
 * counts once. Recent signals count more. Also when to quiz the sense next (spaced repetition).
 */

export interface FamiliarityEvent {
  kind: 'forgot' | 'remembered' | 'used' | 'used_hinted';
  at: string;
  /** The example this event saved with "add as example", if any. */
  lookupId: string | null;
}

export interface FamiliarityExample {
  id: string;
  at: string;
}

/**
 * `remembered`: a good sign or a bad one. `spacing`: whether it moves the quiz schedule (using a
 * word from the word bank shows little about remembering it, so it only adds a little to the score).
 */
type Signal = { at: number; remembered: boolean; weight: number; spacing: boolean };

const DAY_MS = 24 * 60 * 60 * 1000;
/** A signal counts half as much after this many days. */
const HALF_LIFE_DAYS = 30;
/** Looking a sense up again weighs more than saying "forgot". */
const RELOOKUP_WEIGHT = 1.5;
/** Writing a sense yourself weighs more than "remembered"; using it from the word bank, less. */
const EVENT_WEIGHTS: Record<FamiliarityEvent['kind'], number> = {
  forgot: 1,
  remembered: 1,
  used: 1.5,
  used_hinted: 0.5,
};
/** After "forgot" (or a new lookup), quiz again after this many days. */
const AFTER_FORGOT_DAYS = 2;
/** After 1, 2, 3… "remembered" in a row, quiz again after this many days. */
const AFTER_REMEMBERED_DAYS = [3, 7, 16, 35, 75];

function signalsOf(events: FamiliarityEvent[], examples: FamiliarityExample[]): Signal[] {
  const fromEvents = new Set(events.map((e) => e.lookupId).filter(Boolean));
  const relookups = [...examples]
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
    .slice(1)
    .filter((example) => !fromEvents.has(example.id))
    .map((example) => ({
      at: Date.parse(example.at),
      remembered: false,
      weight: RELOOKUP_WEIGHT,
      spacing: true,
    }));
  return [
    ...events.map((e) => ({
      at: Date.parse(e.at),
      remembered: e.kind !== 'forgot',
      weight: EVENT_WEIGHTS[e.kind],
      spacing: e.kind !== 'used_hinted',
    })),
    ...relookups,
  ]
    .filter((s) => Number.isFinite(s.at))
    .sort((a, b) => a.at - b.at);
}

/** Higher is better known; 0 when nothing happened yet; negative when mostly forgotten. */
export function familiarityScore(
  events: FamiliarityEvent[],
  examples: FamiliarityExample[],
  now: number,
): number {
  return signalsOf(events, examples).reduce((sum, s) => {
    const ageDays = Math.max(0, (now - s.at) / DAY_MS);
    const decay = Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
    return sum + (s.remembered ? 1 : -1) * s.weight * decay;
  }, 0);
}

/**
 * When the sense is due for the quiz (ms). One that never came up again is due since it was looked
 * up, so among those the oldest come first.
 */
export function quizDueAt(events: FamiliarityEvent[], examples: FamiliarityExample[]): number {
  const signals = signalsOf(events, examples).filter((s) => s.spacing);
  const last = signals.at(-1);
  if (!last) {
    const lookedUp = examples.map((e) => Date.parse(e.at)).filter(Number.isFinite);
    return lookedUp.length ? Math.min(...lookedUp) : 0;
  }
  if (!last.remembered) return last.at + AFTER_FORGOT_DAYS * DAY_MS;
  let streak = 0;
  for (let i = signals.length - 1; i >= 0 && signals[i].remembered; i--) streak++;
  const days = AFTER_REMEMBERED_DAYS[Math.min(streak, AFTER_REMEMBERED_DAYS.length) - 1];
  return last.at + days * DAY_MS;
}

export interface QuizCandidate {
  id: string;
  score: number;
  dueAt: number;
}

/** Scores this close count as equally known (and come in random order). */
const SCORE_STEP = 0.25;

/**
 * Quiz order: the due ones first, least known first, and in random order among equally known
 * ones (so one video's words do not all come together); then the rest, soonest due first.
 */
export function orderForQuiz<T extends QuizCandidate>(
  candidates: T[],
  now: number,
  random: () => number = Math.random,
): T[] {
  const level = (c: QuizCandidate) => Math.round(c.score / SCORE_STEP);
  const due = candidates
    .filter((c) => c.dueAt <= now)
    .map((c) => ({ c, key: random() }))
    .sort((a, b) => level(a.c) - level(b.c) || a.key - b.key)
    .map(({ c }) => c);
  const later = candidates.filter((c) => c.dueAt > now).sort((a, b) => a.dueAt - b.dueAt);
  return [...due, ...later];
}
