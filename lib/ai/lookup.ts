import 'server-only';

import { generateAIJson } from '@/lib/ai/client';
import { getLemmaCandidates, normalizeLemma } from '@/lib/lexicon/lemma';
import {
  buildSelectionText,
  getWordTokens,
  normalizeToken,
  positionKey,
  splitSegmentTokens,
  type SelectedToken,
} from '@/lib/utils/subtitle-tokens';
import { LOOKUP_KINDS, type LookupKind } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

const LANGUAGE_NAMES: Record<string, string> = {
  zh: 'Simplified Chinese (简体中文)',
  ja: 'Japanese (日本語)',
  en: 'English',
};

// Context gathered on each side of the selection: at least this many
// subtitle segments, extended until at least this many characters.
const CONTEXT_MIN_SEGMENTS = 2;
const CONTEXT_MIN_CHARS = 300;
const CONTEXT_MAX_SEGMENTS = 10;

const LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    canonical_form: { type: 'string' },
    kind: { type: 'string', enum: [...LOOKUP_KINDS] },
    part_of_speech: { type: 'string' },
    explanation: { type: 'string' },
    usage_note: { type: 'string' },
    components: { type: 'array', items: { type: 'string' } },
  },
  required: ['canonical_form', 'kind', 'part_of_speech', 'explanation', 'usage_note', 'components'],
  additionalProperties: false,
} as const;

interface LookupModelOutput {
  canonical_form: string;
  kind: string;
  part_of_speech: string;
  explanation: string;
  usage_note: string;
  components: string[];
}

export interface LookupInput {
  segments: TranscriptSegment[];
  tokens: SelectedToken[];
  videoTitle?: string | null;
  channelName?: string | null;
  locale?: string;
  modelId?: string;
}

export interface LookupResult {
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
  model: string;
  locale: string;
}

function collectContext(
  segments: TranscriptSegment[],
  from: number,
  step: 1 | -1,
): string {
  const parts: string[] = [];
  let chars = 0;
  for (
    let s = from;
    s >= 0 && s < segments.length && parts.length < CONTEXT_MAX_SEGMENTS;
    s += step
  ) {
    if (parts.length >= CONTEXT_MIN_SEGMENTS && chars >= CONTEXT_MIN_CHARS) break;
    const text = segments[s].text.trim();
    if (!text) continue;
    parts.push(text);
    chars += text.length;
  }
  return (step === -1 ? parts.reverse() : parts).join(' ');
}

/** The subtitle text covering the selection, with selected words wrapped in **bold**. */
function buildMarkedSentence(
  segments: TranscriptSegment[],
  tokens: SelectedToken[],
  firstSeg: number,
  lastSeg: number,
): { plain: string; marked: string } {
  const selected = new Set(tokens.map((t) => positionKey(t.s, t.w)));
  const plain: string[] = [];
  const marked: string[] = [];
  for (let s = firstSeg; s <= lastSeg; s++) {
    const text = segments[s].text.trim();
    plain.push(text);
    let w = 0;
    marked.push(
      splitSegmentTokens(text)
        .map((tok) => {
          if (/^\s*$/.test(tok)) return tok;
          const key = positionKey(s, w++);
          return selected.has(key) ? `**${tok}**` : tok;
        })
        .join(''),
    );
  }
  return { plain: plain.join(' '), marked: marked.join(' ') };
}

function buildPrompt(params: {
  selectedText: string;
  markedSentence: string;
  contextBefore: string;
  contextAfter: string;
  lemmaHints: string[];
  videoTitle?: string | null;
  channelName?: string | null;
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
  return lines.join('\n');
}

function buildSystemPrompt(targetLanguage: string): string {
  return `You are an English vocabulary tutor for a learner whose native language is ${targetLanguage}. The learner is watching an English video and selected a word or expression in the subtitles. Subtitles may be auto-generated, so lines can be sentence fragments.

Explain what the selected expression means in THIS specific context. Return a JSON object with:
- canonical_form: the dictionary form of the selection. For a single word, its lemma ("ran" → "run", "companies" → "company", "better" → "good" only if it is the comparative of good here). For a multi-word expression, its base form ("ran out of" → "run out of", "kicked the bucket" → "kick the bucket"). Lowercase unless it is a proper noun. When dictionary lemma candidates are given, pick the one that fits the context.
- kind: "word" for a single word; "phrasal_verb" for verb + particle(s); "idiom" for a fixed expression whose meaning is not literal; "phrase" for any other multi-word collocation.
- part_of_speech: the part of speech in this context, in English (e.g. "verb", "noun", "adjective"); for multi-word expressions describe the role (e.g. "verb phrase").
- explanation: 1–3 short sentences in ${targetLanguage}. Give the meaning in this context, then a natural ${targetLanguage} equivalent. Do not give unrelated dictionary senses.
- usage_note: optional, 1 short sentence in ${targetLanguage}: a useful collocation, register/tone, or — if the selection is part of a larger fixed expression in this sentence (e.g. the learner selected "ran" in "ran out of") — name that larger expression. Use an empty string if there is nothing worth adding.
- components: the lemmas of the meaningful words in the expression, lowercase (e.g. "ran out of" → ["run", "out", "of"]; "running" → ["run"]).`;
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
  const firstSeg = tokens[0].s;
  const lastSeg = tokens[tokens.length - 1].s;

  const selectedText = buildSelectionText(segments, tokens);
  const { plain, marked } = buildMarkedSentence(segments, tokens, firstSeg, lastSeg);
  const contextBefore = collectContext(segments, firstSeg - 1, -1);
  const contextAfter = collectContext(segments, lastSeg + 1, 1);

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
      markedSentence: marked,
      contextBefore,
      contextAfter,
      lemmaHints,
      videoTitle: input.videoTitle,
      channelName: input.channelName,
    }),
    {
      modelId: input.modelId,
      schema: LOOKUP_SCHEMA as unknown as Record<string, unknown>,
      systemPrompt: buildSystemPrompt(targetLanguage),
    },
  );

  const explanation = (data.explanation ?? '').trim();
  if (!explanation) throw new Error('The model returned an empty explanation');

  const kind = coerceKind(data.kind, selectedText);
  const canonicalForm = (data.canonical_form ?? '').trim() || selectedText.toLowerCase();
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

  return {
    selectedText,
    sentence: plain,
    contextBefore,
    contextAfter,
    startTime: segments[firstSeg].start_time,
    endTime: segments[lastSeg].end_time,
    canonicalForm,
    kind,
    partOfSpeech: data.part_of_speech?.trim() || null,
    explanation,
    usageNote: data.usage_note?.trim() || null,
    components,
    model,
    locale,
  };
}
