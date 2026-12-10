import 'server-only';

import { generateAIJson } from '@/lib/ai/client';
import { getLemmaCandidates, normalizeLemma } from '@/lib/lexicon/lemma';
import { alignExpression, describeSelection } from '@/lib/utils/selection-context';
import { getWordTokens, normalizeToken, type SelectedToken } from '@/lib/utils/subtitle-tokens';
import { cleanSubtitleFix, locateSubtitleFix, type SubtitleFix } from '@/lib/utils/subtitle-fix';
import { LOOKUP_KINDS, MAX_QUESTION_LENGTH, type LookupKind } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

const LANGUAGE_NAMES: Record<string, string> = {
  zh: 'Simplified Chinese (简体中文)',
  ja: 'Japanese (日本語)',
  en: 'English',
};

const LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    expression_words: { type: 'array', items: { type: 'string' } },
    canonical_form: { type: 'string' },
    kind: { type: 'string', enum: [...LOOKUP_KINDS] },
    part_of_speech: { type: 'string' },
    explanation: { type: 'string' },
    usage_note: { type: 'string' },
    components: { type: 'array', items: { type: 'string' } },
    subtitle_error: { type: 'string' },
    subtitle_correction: { type: 'string' },
  },
  required: [
    'expression_words',
    'canonical_form',
    'kind',
    'part_of_speech',
    'explanation',
    'usage_note',
    'components',
    'subtitle_error',
    'subtitle_correction',
  ],
  additionalProperties: false,
} as const;

interface LookupModelOutput {
  canonical_form: string;
  kind: string;
  part_of_speech: string;
  explanation: string;
  usage_note: string;
  components: string[];
  expression_words: string[];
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
}

export interface LookupResult {
  /** The words the lookup is about: the selection, or the AI's correction of it. */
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
  components: string[];
  /** A likely transcription error the AI noticed in the lookup's line(s). */
  subtitleFix: SubtitleFix | null;
  question: string | null;
  model: string;
  locale: string;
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
  return lines.join('\n');
}

function buildSystemPrompt(targetLanguage: string): string {
  return `You are an English vocabulary tutor for a learner whose native language is ${targetLanguage}. The learner is watching an English video and selected a word or expression in the subtitles. Subtitles may be auto-generated, so lines can be sentence fragments.

Explain what the selected expression means in THIS specific context. Return a JSON object with:
- expression_words: the words of the expression you explain, copied exactly as they appear in the subtitles, in order. Usually these are exactly the selected words. But if the selection is only part of a phrasal verb, idiom or fixed expression in this sentence (e.g. the learner selected "ran out" in "we ran out of time"), give all of its words (["ran", "out", "of"]) and explain that whole expression. If the selection includes words that do not belong to the main expression, leave them out. Never add ordinary neighbouring words that are not part of a fixed expression. All other fields describe the expression in expression_words.
- canonical_form: the dictionary form of the expression. For a single word, its lemma ("ran" → "run", "companies" → "company", "better" → "good" only if it is the comparative of good here). For a multi-word expression, its base form ("ran out of" → "run out of", "kicked the bucket" → "kick the bucket"). Lowercase unless it is a proper noun. When dictionary lemma candidates are given, pick the one that fits the context.
- kind: "word" for a single word; "phrasal_verb" for verb + particle(s); "idiom" for a fixed expression whose meaning is not literal; "phrase" for any other multi-word collocation.
- part_of_speech: the part of speech in this context, in English (e.g. "verb", "noun", "adjective"); for multi-word expressions describe the role (e.g. "verb phrase").
- explanation: 1–3 short sentences in ${targetLanguage}. Give the meaning in this context, then a natural ${targetLanguage} equivalent. Do not give unrelated dictionary senses. If the learner asked a question, the explanation must also answer it directly and specifically (it may then run to about 5 sentences); stay on this context.
- usage_note: optional, 1 short sentence in ${targetLanguage}: a useful collocation or note on register/tone. Use an empty string if there is nothing worth adding.
- components: the lemmas of the meaningful words in the expression, lowercase (e.g. "ran out of" → ["run", "out", "of"]; "running" → ["run"]).
- subtitle_error and subtitle_correction: only when you are confident the subtitle line(s) with the bold words contain a transcription mistake, i.e. words that were clearly misheard or misspelled by the captioning (e.g. "liazes" for "liaises", "quin tilions" for "quintillions", "their" for "there"). Put the wrong words in subtitle_error, copied exactly as they appear in that line, consecutive and as few as possible, and what was actually said in subtitle_correction. Do not report punctuation, capitalization, filler words, the speaker's own grammar, or style. When the mistake is in the selected expression, still explain what was actually said. Otherwise use empty strings for both.`;
}

function coerceKind(kind: string, selectedText: string): LookupKind {
  if ((LOOKUP_KINDS as readonly string[]).includes(kind)) return kind as LookupKind;
  return selectedText.includes(' ') ? 'phrase' : 'word';
}

/** Runs an AI lookup for selected subtitle words. Does not save anything. */
export async function lookupSelection(input: LookupInput): Promise<LookupResult> {
  const { segments, tokens } = input;
  if (tokens.length === 0) throw new Error('Nothing selected');

  const locale = input.locale ?? 'zh';
  const targetLanguage = LANGUAGE_NAMES[locale] ?? LANGUAGE_NAMES.zh;
  const selection = describeSelection(segments, tokens);
  const { selectedText } = selection;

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
      selectedText,
      markedSentence: selection.markedSentence,
      contextBefore: selection.contextBefore,
      contextAfter: selection.contextAfter,
      lemmaHints,
      videoTitle: input.videoTitle,
      channelName: input.channelName,
      question,
    }),
    {
      modelId: input.modelId,
      schema: LOOKUP_SCHEMA as unknown as Record<string, unknown>,
      systemPrompt: buildSystemPrompt(targetLanguage),
    },
  );

  const explanation = (data.explanation ?? '').trim();
  if (!explanation) throw new Error('The model returned an empty explanation');

  // The AI may correct the selection to the whole expression (or trim it).
  const words = Array.isArray(data.expression_words)
    ? data.expression_words.filter((w): w is string => typeof w === 'string')
    : [];
  const corrected = alignExpression(segments, tokens, words);
  const finalTokens = corrected ?? tokens;
  const final = corrected ? describeSelection(segments, corrected) : selection;

  const kind = coerceKind(data.kind, final.selectedText);
  const canonicalForm = (data.canonical_form ?? '').trim() || final.selectedText.toLowerCase();
  const components = Array.from(
    new Set(
      (Array.isArray(data.components) ? data.components : [])
        .map((c) => (typeof c === 'string' ? normalizeLemma(c) : ''))
        .filter(Boolean),
    ),
  );
  if (components.length === 0) {
    for (const word of getWordTokens(canonicalForm)) components.push(normalizeLemma(word));
  }

  // Keep a subtitle fix only when its wrong words really are in the lookup's line(s).
  const fix = cleanSubtitleFix(data.subtitle_error, data.subtitle_correction);
  const subtitleFix = fix && locateSubtitleFix(segments, finalTokens, fix.wrong) ? fix : null;

  return {
    tokens: finalTokens,
    selectedText: final.selectedText,
    sentence: final.sentence,
    contextBefore: final.contextBefore,
    contextAfter: final.contextAfter,
    startTime: final.startTime,
    endTime: final.endTime,
    canonicalForm,
    kind,
    partOfSpeech: data.part_of_speech?.trim() || null,
    explanation,
    usageNote: data.usage_note?.trim() || null,
    components,
    subtitleFix,
    question,
    model,
    locale,
  };
}
