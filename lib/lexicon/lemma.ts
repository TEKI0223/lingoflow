import 'server-only';

import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Inflected form ↔ lemma lookup backed by ECDICT's lemma list
 * (data/ecdict/lemma.en.txt). Loaded lazily, once per server process.
 */

// Pronoun groups in the source map possessives/plurals onto the base pronoun
// (e.g. "i -> my,me,we,is"), which is noise for vocabulary purposes.
const SKIPPED_LEMMAS = new Set(['i', 'it', 'he', 'she', 'they', 'you', 'we']);

interface LemmaIndex {
  formToLemmas: Map<string, string[]>;
  lemmaToForms: Map<string, string[]>;
}

let index: LemmaIndex | null = null;

function loadIndex(): LemmaIndex {
  if (index) return index;

  const formToLemmas = new Map<string, string[]>();
  const lemmaToForms = new Map<string, string[]>();

  try {
    const file = path.join(process.cwd(), 'data', 'ecdict', 'lemma.en.txt');
    const raw = readFileSync(file, 'utf8');
    for (const line of raw.split('\n')) {
      if (!line || line.startsWith(';')) continue;
      const arrow = line.indexOf(' -> ');
      if (arrow < 0) continue;
      const lemma = line.slice(0, arrow).split('/')[0].trim().toLowerCase();
      if (!lemma || SKIPPED_LEMMAS.has(lemma)) continue;
      const forms = line
        .slice(arrow + 4)
        .split(',')
        .map((f) => f.trim().toLowerCase())
        .filter((f) => f && f !== lemma && !f.startsWith("'"));

      lemmaToForms.set(lemma, forms);
      for (const form of forms) {
        const list = formToLemmas.get(form);
        if (list) {
          if (!list.includes(lemma)) list.push(lemma);
        } else {
          formToLemmas.set(form, [lemma]);
        }
      }
    }
  } catch (error) {
    console.warn('[Lexicon] Could not load ECDICT lemma list:', error);
  }

  index = { formToLemmas, lemmaToForms };
  return index;
}

/**
 * Possible lemmas for a single word, most frequent first. Includes the word
 * itself when it is a lemma in its own right (e.g. "left" → ["leave", "left"]).
 */
export function getLemmaCandidates(word: string): string[] {
  const w = word.trim().toLowerCase();
  if (!w) return [];
  const { formToLemmas, lemmaToForms } = loadIndex();
  const out = [...(formToLemmas.get(w) ?? [])];
  if (lemmaToForms.has(w) && !out.includes(w)) out.push(w);
  return out;
}

/** Inflected forms recorded for a lemma (e.g. "run" → ["running", "ran", "runs"]). */
export function getWordForms(lemma: string): string[] {
  return loadIndex().lemmaToForms.get(lemma.trim().toLowerCase()) ?? [];
}

/**
 * Best-effort lemma for a word with no context: the word itself if it is a
 * known lemma, the only candidate when unambiguous, otherwise the word as-is.
 */
export function normalizeLemma(word: string): string {
  const w = word.trim().toLowerCase();
  const { formToLemmas, lemmaToForms } = loadIndex();
  if (lemmaToForms.has(w)) return w;
  const candidates = formToLemmas.get(w);
  return candidates && candidates.length === 1 ? candidates[0] : w;
}
