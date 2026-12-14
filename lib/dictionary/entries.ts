import { collocationKey, mergeCollocations, type Collocation } from '@/lib/utils/collocations';
import type { DictionaryLookup, LookupKind } from '@/types/lookup';

/** One headword in the pocket dictionary: every lookup sharing a canonical form. */
export interface DictionaryEntry {
  /** Normalized canonical form, used as the entry's id. */
  key: string;
  canonicalForm: string;
  kind: LookupKind;
  /** Known inflected forms of the canonical form. */
  forms: string[];
  /** Distinct texts actually selected, when they differ from the canonical form. */
  seenAs: string[];
  /** Lemmas of the words making up a multi-word expression. */
  components: string[];
  /** Collocations from every occurrence, newest first, each phrase once. */
  collocations: Collocation[];
  /** Newest first. */
  occurrences: DictionaryLookup[];
  latestAt: string;
  videoCount: number;
}

export type DictionaryGroupMode = 'recent' | 'alpha' | 'video';
export type RecentBucket = 'today' | 'week' | 'month' | 'earlier';

export interface DictionaryGroup {
  id: string;
  /** For recent: a bucket id to translate. For alpha: the letter. For video: the title. */
  label: string;
  entries: DictionaryEntry[];
}

/** Lowercase, straight apostrophes, punctuation trimmed from each word, single spaces. */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}…]+|[^\p{L}\p{N}…]+$/gu, ''))
    .filter(Boolean)
    .join(' ');
}

export function buildEntries(lookups: DictionaryLookup[]): DictionaryEntry[] {
  const byKey = new Map<string, DictionaryLookup[]>();
  for (const lookup of lookups) {
    const key = normalizeText(lookup.canonicalForm) || lookup.canonicalForm.toLowerCase();
    const list = byKey.get(key);
    if (list) list.push(lookup);
    else byKey.set(key, [lookup]);
  }

  const entries: DictionaryEntry[] = [];
  for (const [key, list] of byKey) {
    const occurrences = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latest = occurrences[0];
    const seenAs = new Set<string>();
    const forms = new Set<string>();
    const components = new Set<string>();
    for (const o of occurrences) {
      const seen = normalizeText(o.selectedText);
      if (seen && seen !== key) seenAs.add(seen);
      o.forms.forEach((f) => forms.add(f));
      o.components.forEach((c) => components.add(c.toLowerCase()));
    }
    entries.push({
      key,
      canonicalForm: latest.canonicalForm,
      kind: latest.kind,
      forms: [...forms],
      seenAs: [...seenAs],
      components: [...components],
      collocations: mergeCollocations(occurrences.map((o) => o.collocations ?? [])),
      occurrences,
      latestAt: latest.createdAt,
      videoCount: new Set(occurrences.map((o) => o.videoExtId)).size,
    });
  }
  return entries.sort((a, b) => b.latestAt.localeCompare(a.latestAt));
}

/**
 * Entries matching a search, best first: exact headword or form, then prefix, then substring of
 * headword/forms/selected text or a collocation, then a match in an explanation or meaning.
 */
export function searchEntries(entries: DictionaryEntry[], query: string): DictionaryEntry[] {
  const q = normalizeText(query);
  const raw = query.trim().toLowerCase();
  if (!q && !raw) return entries;

  const scored: { entry: DictionaryEntry; score: number }[] = [];
  for (const entry of entries) {
    const words = [entry.key, ...entry.forms, ...entry.seenAs];
    let score = 0;
    if (q && words.includes(q)) score = 4;
    else if (q && words.some((w) => w.startsWith(q))) score = 3;
    else if (q && words.some((w) => w.includes(q))) score = 2;
    else if (q && entry.collocations.some((c) => collocationKey(c.phrase).includes(q))) score = 2;
    else if (
      raw &&
      (entry.occurrences.some(
        (o) =>
          o.explanation.toLowerCase().includes(raw) ||
          (o.usageNote ?? '').toLowerCase().includes(raw),
      ) ||
        entry.collocations.some((c) => c.meaning.toLowerCase().includes(raw)))
    ) {
      score = 1;
    }
    if (score > 0) scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.entry.latestAt.localeCompare(a.entry.latestAt))
    .map((s) => s.entry);
}

export function recentBucket(iso: string, now = new Date()): RecentBucket {
  const date = new Date(iso);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;
  if (date.getTime() >= startOfToday) return 'today';
  if (date.getTime() >= startOfToday - 6 * day) return 'week';
  if (date.getTime() >= startOfToday - 29 * day) return 'month';
  return 'earlier';
}

export function groupEntries(
  entries: DictionaryEntry[],
  mode: DictionaryGroupMode,
): DictionaryGroup[] {
  if (mode === 'recent') {
    const order: RecentBucket[] = ['today', 'week', 'month', 'earlier'];
    const buckets = new Map<RecentBucket, DictionaryEntry[]>();
    for (const entry of entries) {
      const bucket = recentBucket(entry.latestAt);
      buckets.set(bucket, [...(buckets.get(bucket) ?? []), entry]);
    }
    return order
      .filter((b) => buckets.has(b))
      .map((b) => ({ id: b, label: b, entries: buckets.get(b)! }));
  }

  if (mode === 'alpha') {
    const groups = new Map<string, DictionaryEntry[]>();
    const sorted = [...entries].sort((a, b) => a.key.localeCompare(b.key));
    for (const entry of sorted) {
      const first = entry.key.charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(first) ? first : '#';
      groups.set(letter, [...(groups.get(letter) ?? []), entry]);
    }
    return [...groups.entries()].map(([letter, list]) => ({
      id: letter,
      label: letter,
      entries: list,
    }));
  }

  // By video: an entry is listed under every video it was looked up in,
  // videos ordered by their most recent lookup.
  const groups = new Map<string, { label: string; latest: string; entries: DictionaryEntry[] }>();
  for (const entry of entries) {
    const seen = new Set<string>();
    for (const o of entry.occurrences) {
      if (seen.has(o.videoExtId)) continue;
      seen.add(o.videoExtId);
      const group = groups.get(o.videoExtId);
      if (group) {
        group.entries.push(entry);
        if (o.createdAt > group.latest) group.latest = o.createdAt;
      } else {
        groups.set(o.videoExtId, {
          label: o.videoTitle ?? '',
          latest: o.createdAt,
          entries: [entry],
        });
      }
    }
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].latest.localeCompare(a[1].latest))
    .map(([id, g]) => ({ id, label: g.label, entries: g.entries }));
}

/**
 * For a word: the multi-word expressions that contain it. For an expression:
 * its component words that are themselves entries.
 */
export function relatedEntries(entry: DictionaryEntry, entries: DictionaryEntry[]) {
  const containedIn = entries.filter(
    (other) =>
      other.key !== entry.key && other.kind !== 'word' && other.components.includes(entry.key),
  );
  const parts =
    entry.kind === 'word'
      ? []
      : entries.filter((other) => other.key !== entry.key && entry.components.includes(other.key));
  return { containedIn, parts };
}

/**
 * Entries the current selection was looked up as before: same canonical form,
 * one of its inflected forms, or the same selected text.
 */
export function findEntriesForSelection(
  entries: DictionaryEntry[],
  selectionText: string,
): DictionaryEntry[] {
  const text = normalizeText(selectionText);
  if (!text) return [];
  return entries.filter(
    (entry) => entry.key === text || entry.forms.includes(text) || entry.seenAs.includes(text),
  );
}

// Words too common to point to an expression on their own (selecting "to" should not list every
// expression with "to" in it).
const FUNCTION_WORDS = new Set(
  (
    'a an the this that these those some any no every each ' +
    'be am is are was were been being have has had having do does did done ' +
    'will would shall should can could may might must ' +
    'i me my you your he him his she her it its we us our they them their ' +
    'one ones oneself someone something sb sth ' +
    'to of in on at by for with from up down out off over into onto about as than ' +
    'and or but if so not nor yet'
  ).split(' '),
);

/** True for words too common to point to an expression on their own ("to", "the", "is"). */
export function isFunctionWord(word: string): boolean {
  return FUNCTION_WORDS.has(word);
}

/**
 * For one selected word with no entry of its own: the multi-word expressions looked up before
 * that contain it (in their headword, the text selected then, or their component lemmas), newest
 * first. Function words find nothing.
 */
export function findExpressionsContaining(
  entries: DictionaryEntry[],
  selectionText: string,
): DictionaryEntry[] {
  const word = normalizeText(selectionText);
  if (!word || word.includes(' ') || FUNCTION_WORDS.has(word)) return [];
  return entries.filter(
    (entry) =>
      entry.kind !== 'word' &&
      entry.key !== word &&
      (entry.components.includes(word) ||
        [entry.key, ...entry.seenAs].some((text) => text.split(' ').includes(word))),
  );
}

/**
 * The entry to show when the window opens: the newest entry with lookups made since it was last
 * open, else the one that was open before (null shows the list).
 */
export function entryToShowOnOpen(
  entries: DictionaryEntry[],
  freshKeys: ReadonlySet<string>,
  selectedKey: string | null,
): string | null {
  let newest: DictionaryEntry | null = null;
  for (const entry of entries) {
    if (freshKeys.has(entry.key) && (!newest || entry.latestAt > newest.latestAt)) newest = entry;
  }
  return newest?.key ?? selectedKey;
}
