import 'server-only';

import { generateAIJson } from '@/lib/ai/client';
import { getLemmaCandidates, normalizeLemma } from '@/lib/lexicon/lemma';
import {
  describeSelection,
  MAX_LOOKUP_ITEMS,
  placeExpressions,
} from '@/lib/utils/selection-context';
import { getWordTokens, normalizeToken, type SelectedToken } from '@/lib/utils/subtitle-tokens';
import { cleanSubtitleFix, locateSubtitleFix, type SubtitleFix } from '@/lib/utils/subtitle-fix';
import { cleanCollocations, type Collocation } from '@/lib/utils/collocations';
import {
  formatSenseCandidates,
  resolveSenseRef,
  type SenseCandidate,
} from '@/lib/dictionary/senses';
import { LOOKUP_KINDS, MAX_QUESTION_LENGTH, type LookupKind } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

/** Most collocations asked of the AI per item. */
const MAX_AI_COLLOCATIONS = 3;

/** How a sense's English definition is written (lookups, and the backfill of old lookups). */
export const SENSE_DEFINITION_RULE =
  "one sentence in simple English, in the style of a learner's dictionary (Oxford Advanced Learner's, Longman): use only very common words (about the Longman Defining Vocabulary or the Oxford 3000) and never a word harder than the one defined; do not repeat the expression itself or give its part of speech. Define the meaning at the level of a dictionary sense, general enough to fit other sentences where it means the same, not this one sentence";

const LANGUAGE_NAMES: Record<string, string> = {
  zh: 'Simplified Chinese (简体中文)',
  ja: 'Japanese (日本語)',
  en: 'English',
};

const ITEM_SCHEMA = {
  type: 'object',
  properties: {
    expression_words: { type: 'array', items: { type: 'string' } },
    canonical_form: { type: 'string' },
    kind: { type: 'string', enum: [...LOOKUP_KINDS] },
    part_of_speech: { type: 'string' },
    explanation: { type: 'string' },
    usage_note: { type: 'string' },
    collocations: {
      type: 'array',
      items: {
        type: 'object',
        properties: { phrase: { type: 'string' }, meaning: { type: 'string' } },
        required: ['phrase', 'meaning'],
        additionalProperties: false,
      },
    },
    components: { type: 'array', items: { type: 'string' } },
    sense_ref: { type: 'string' },
    sense_definition: { type: 'string' },
  },
  required: [
    'expression_words',
    'canonical_form',
    'kind',
    'part_of_speech',
    'explanation',
    'usage_note',
    'collocations',
    'components',
    'sense_ref',
    'sense_definition',
  ],
  additionalProperties: false,
} as const;

const LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    items: { type: 'array', items: ITEM_SCHEMA },
    subtitle_error: { type: 'string' },
    subtitle_correction: { type: 'string' },
  },
  required: ['items', 'subtitle_error', 'subtitle_correction'],
  additionalProperties: false,
} as const;

interface LookupModelItem {
  canonical_form: string;
  kind: string;
  part_of_speech: string;
  explanation: string;
  usage_note: string;
  collocations: unknown;
  components: string[];
  expression_words: string[];
  sense_ref?: string;
  sense_definition?: string;
}

interface LookupModelOutput {
  items: LookupModelItem[];
  subtitle_error?: string;
  subtitle_correction?: string;
}

export interface LookupInput {
  segments: TranscriptSegment[];
  tokens: SelectedToken[];
  videoTitle?: string | null;
  channelName?: string | null;
  locale?: string;
  modelId?: string;
  /** The learner's own question about the selection; the explanation answers it. */
  question?: string | null;
  /** Explain the selection as one expression, never split (re-query, adjusted selection). */
  single?: boolean;
  /** The learner's senses of these words, for the AI to file each item under (or not). */
  senseCandidates?: SenseCandidate[];
}

export interface LookupResult {
  /** The words the lookup is about: the selection, the AI's correction of it, or part of it. */
  tokens: SelectedToken[];
  selectedText: string;
  sentence: string;
  contextBefore: string;
  contextAfter: string;
  startTime: number;
  endTime: number;
  canonicalForm: string;
  kind: LookupKind;
  partOfSpeech: string | null;
  explanation: string;
  usageNote: string | null;
  collocations: Collocation[];
  components: string[];
  /** A likely transcription error the AI noticed in the lookup's line(s). */
  subtitleFix: SubtitleFix | null;
  question: string | null;
  model: string;
  locale: string;
  /** The learner's sense the AI filed this under, or null for a new sense. */
  sense: SenseCandidate | null;
  /** A new sense's English definition; the chosen sense's when `sense` is set. */
  senseDefinition: string;
}

function buildPrompt(params: {
  selectedText: string;
  markedSentence: string;
  contextBefore: string;
  contextAfter: string;
  lemmaHints: string[];
  videoTitle?: string | null;
  channelName?: string | null;
  question: string | null;
  senseLines: string[];
}): string {
  const lines: string[] = [];
  if (params.videoTitle) lines.push(`Video title: ${params.videoTitle}`);
  if (params.channelName) lines.push(`Channel: ${params.channelName}`);
  if (lines.length) lines.push('');

  lines.push('Subtitles before:', params.contextBefore || '(start of video)', '');
  lines.push('Subtitle line(s) with the selected words in **bold**:', params.markedSentence, '');
  lines.push('Subtitles after:', params.contextAfter || '(end of video)', '');
  lines.push(`Selected expression: "${params.selectedText}"`);
  if (params.lemmaHints.length) {
    lines.push(`Dictionary lemma candidates: ${params.lemmaHints.join('; ')}`);
  }
  if (params.question) lines.push('', `The learner's question: ${params.question}`);
  if (params.senseLines.length) {
    lines.push('', "Senses already in the learner's dictionary:", ...params.senseLines);
  }
  return lines.join('\n');
}

function buildSystemPrompt(targetLanguage: string, single: boolean): string {
  const itemsRule = single
    ? 'Return exactly one item: the main expression of the selection.'
    : `Usually the selection is one word or one expression, and you return one item. If the selected words belong together — one phrasal verb, idiom, collocation or fixed expression, even when the selection skips words in between — return a single item for that expression. If they are separate words or expressions with their own meanings, return one item for each, in the order they appear (at most ${MAX_LOOKUP_ITEMS}). Do not make an item for a function word (article, preposition, auxiliary, pronoun, conjunction) on its own unless it is all the learner selected.`;
  return `You are an English vocabulary tutor for a learner whose native language is ${targetLanguage}. The learner is watching an English video and selected words in the subtitles. Subtitles may be auto-generated, so lines can be sentence fragments.

Explain the selected words in THIS specific context. Return a JSON object with:
- items: the expressions you explain. ${itemsRule} Each item has:
  - expression_words: the words of the expression this item explains, copied exactly as they appear in the subtitles, in order. Usually these are the selected words. But if a selected word is only part of a phrasal verb, idiom or fixed expression in this sentence (e.g. the learner selected "ran out" in "we ran out of time"), give all of its words (["ran", "out", "of"]) and explain that whole expression. Never add ordinary neighbouring words that are not part of a fixed expression. All other fields of the item describe the expression in its expression_words.
  - canonical_form: the dictionary form of the expression. For a single word, its lemma ("ran" → "run", "companies" → "company", "better" → "good" only if it is the comparative of good here). For a multi-word expression, its base form ("ran out of" → "run out of", "kicked the bucket" → "kick the bucket"). Lowercase unless it is a proper noun. When dictionary lemma candidates are given, pick the one that fits the context.
  - kind: "word" for a single word; "phrasal_verb" for verb + particle(s); "idiom" for a fixed expression whose meaning is not literal; "phrase" for any other multi-word collocation.
  - part_of_speech: the part of speech in this context, in English (e.g. "verb", "noun", "adjective"); for multi-word expressions describe the role (e.g. "verb phrase").
  - explanation: 1–3 short sentences in ${targetLanguage}. Give the meaning in this context, then a natural ${targetLanguage} equivalent. Do not give unrelated dictionary senses. If the learner asked a question, the explanation of the item it is about (of each item, if it is about several) must also answer it directly and specifically (it may then run to about 5 sentences); stay on this context.
  - usage_note: optional, 1 short sentence in ${targetLanguage} on register, tone or how it differs from a close synonym. Do not list collocations here. Use an empty string if there is nothing worth adding.
  - collocations: common expressions built on this word or expression that a learner would really meet, e.g. for "formidable": "a formidable opponent". At most ${MAX_AI_COLLOCATIONS}, most common first; each with phrase (English, in its usual form, with "sb"/"sth" for open slots) and meaning (a short ${targetLanguage} gloss, a few words). Only very frequent, useful ones: an empty array is the normal answer for most words and for idioms or phrasal verbs, and never pad the list. Do not repeat the expression this item explains.
  - components: the lemmas of the meaningful words in the expression, lowercase (e.g. "ran out of" → ["run", "out", "of"]; "running" → ["run"]).
  - sense_ref and sense_definition: which sense of the expression this is. When senses already in the learner's dictionary are listed and one of them is this expression (same canonical_form) with the same meaning as here, put its reference (e.g. "S2") in sense_ref and leave sense_definition empty: prefer an existing sense unless the meaning here is clearly different. Otherwise leave sense_ref empty and write sense_definition: ${SENSE_DEFINITION_RULE}. When you choose an existing sense, collocations must be an empty array (the sense already has its own).
- subtitle_error and subtitle_correction: only when you are confident the subtitle line(s) with the bold words contain a transcription mistake, i.e. words that were clearly misheard or misspelled by the captioning (e.g. "liazes" for "liaises", "quin tilions" for "quintillions", "their" for "there"). Put the wrong words in subtitle_error, copied exactly as they appear in that line, consecutive and as few as possible, and what was actually said in subtitle_correction. Do not report punctuation, capitalization, filler words, the speaker's own grammar, or style. When the mistake is in a selected expression, still explain what was actually said. Otherwise use empty strings for both.`;
}

function coerceKind(kind: string, selectedText: string): LookupKind {
  if ((LOOKUP_KINDS as readonly string[]).includes(kind)) return kind as LookupKind;
  return selectedText.includes(' ') ? 'phrase' : 'word';
}

/**
 * Runs an AI lookup for selected subtitle words: one result per expression the AI explained (one,
 * unless the selection held several separate expressions), in subtitle order. Saves nothing.
 */
export async function lookupSelection(input: LookupInput): Promise<LookupResult[]> {
  const { segments, tokens } = input;
  if (tokens.length === 0) throw new Error('Nothing selected');

  const locale = input.locale ?? 'zh';
  const targetLanguage = LANGUAGE_NAMES[locale] ?? LANGUAGE_NAMES.zh;
  const selection = describeSelection(segments, tokens);
  const question = input.question?.trim().slice(0, MAX_QUESTION_LENGTH) || null;
  const lemmaHints = tokens
    .map((tok) => normalizeToken(tok.t))
    .filter((word, i, all) => word && all.indexOf(word) === i)
    .map((word) => {
      const candidates = getLemmaCandidates(word);
      return candidates.length ? `${word} → ${candidates.join(' / ')}` : '';
    })
    .filter(Boolean);

  const { data, model } = await generateAIJson<LookupModelOutput>(
    buildPrompt({
      selectedText: selection.selectedText,
      markedSentence: selection.markedSentence,
      contextBefore: selection.contextBefore,
      contextAfter: selection.contextAfter,
      lemmaHints,
      videoTitle: input.videoTitle,
      channelName: input.channelName,
      question,
      senseLines: formatSenseCandidates(input.senseCandidates ?? []),
    }),
    {
      modelId: input.modelId,
      schema: LOOKUP_SCHEMA as unknown as Record<string, unknown>,
      systemPrompt: buildSystemPrompt(targetLanguage, Boolean(input.single)),
    },
  );

  const items = (Array.isArray(data.items) ? data.items : [])
    .filter((item) => item && typeof item.explanation === 'string' && item.explanation.trim())
    .slice(0, input.single ? 1 : MAX_LOOKUP_ITEMS);
  if (items.length === 0) throw new Error('The model returned an empty explanation');

  // Each item is placed on its words: the selection, corrected to the whole expression, or the
  // part of the selection it explains.
  const placed = placeExpressions(
    segments,
    tokens,
    items.map((item) =>
      (Array.isArray(item.expression_words) ? item.expression_words : []).filter(
        (w): w is string => typeof w === 'string',
      ),
    ),
  );
  const fix = cleanSubtitleFix(data.subtitle_error, data.subtitle_correction);

  return placed.map(({ index, tokens: itemTokens }) => {
    const item = items[index];
    const final = describeSelection(segments, itemTokens);
    const kind = coerceKind(item.kind, final.selectedText);
    const canonicalForm = (item.canonical_form ?? '').trim() || final.selectedText.toLowerCase();
    const components = Array.from(
      new Set(
        (Array.isArray(item.components) ? item.components : [])
          .map((c) => (typeof c === 'string' ? normalizeLemma(c) : ''))
          .filter(Boolean),
      ),
    );
    if (components.length === 0) {
      for (const word of getWordTokens(canonicalForm)) components.push(normalizeLemma(word));
    }
    // The sense the AI chose, if it is one offered for this very expression; else a new sense.
    const sense = resolveSenseRef(item.sense_ref, canonicalForm, input.senseCandidates ?? []);
    return {
      tokens: itemTokens,
      selectedText: final.selectedText,
      sentence: final.sentence,
      contextBefore: final.contextBefore,
      contextAfter: final.contextAfter,
      startTime: final.startTime,
      endTime: final.endTime,
      canonicalForm,
      kind,
      partOfSpeech: item.part_of_speech?.trim() || null,
      explanation: item.explanation.trim(),
      usageNote: item.usage_note?.trim() || null,
      // A chosen sense keeps the collocations it has; only a new sense gets the AI's.
      collocations: sense ? [] : cleanCollocations(item.collocations, MAX_AI_COLLOCATIONS),
      components,
      // Keep a subtitle fix only on results whose line(s) really contain its wrong words.
      subtitleFix: fix && locateSubtitleFix(segments, itemTokens, fix.wrong) ? fix : null,
      question,
      model,
      locale,
      sense,
      senseDefinition: sense ? sense.definition : (item.sense_definition ?? '').trim(),
    };
  });
}
