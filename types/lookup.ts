import type { Collocation } from '@/lib/utils/collocations';
import type { SubtitleFix } from '@/lib/utils/subtitle-fix';
import type { SelectedToken, TokenPosition } from '@/lib/utils/subtitle-tokens';

export const LOOKUP_KINDS = ['word', 'phrase', 'phrasal_verb', 'idiom'] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

/** A saved AI lookup of a word or expression at one place in a video. */
export interface WordLookup {
  id: string;
  /** Display text of what was selected, gaps shown as "…". */
  selectedText: string;
  /** The selected word positions (with token text) in the transcript. */
  tokens: SelectedToken[];
  startTime: number;
  endTime: number;
  /** Subtitle text spanning the selection, as it was when looked up. */
  sentence: string;
  canonicalForm: string;
  kind: LookupKind;
  partOfSpeech: string | null;
  explanation: string;
  usageNote: string | null;
  /** Common expressions built on it, given only when really common. */
  collocations: Collocation[];
  /** Lemmas of the words making up the expression. */
  components: string[];
  /** Known inflected forms of the canonical form (single words only). */
  forms: string[];
  model: string | null;
  userEdited: boolean;
  createdAt: string;
  /** A likely transcription error the AI noticed in this line, until applied or dismissed. */
  subtitleFix: SubtitleFix | null;
  /** The learner's question sent with the lookup (the explanation answers it). */
  question: string | null;
}

/** Longest question that can be sent with a lookup. */
export const MAX_QUESTION_LENGTH = 300;

export interface LookupEditPayload {
  canonicalForm?: string;
  kind?: LookupKind;
  partOfSpeech?: string | null;
  explanation?: string;
  usageNote?: string | null;
  collocations?: Collocation[];
  question?: string | null;
  /** Moves the lookup onto other words in the transcript (the explanation is kept). */
  positions?: TokenPosition[];
  /** Sets the suggested subtitle fix, or clears it with null (not counted as an edit). */
  subtitleFix?: SubtitleFix | null;
}

/** A re-query's result put in place of a saved lookup's content (`PATCH { replaceWith }`). */
export interface LookupReplacement {
  positions: TokenPosition[];
  canonicalForm: string;
  kind: LookupKind;
  partOfSpeech: string | null;
  explanation: string;
  usageNote: string | null;
  collocations: Collocation[];
  components: string[];
  model: string | null;
  subtitleFix: SubtitleFix | null;
}

/** A lookup listed in the pocket dictionary, with the video it came from. */
export interface DictionaryLookup extends WordLookup {
  /** The video's external id (route id), e.g. a YouTube id. */
  videoExtId: string;
  videoTitle: string | null;
}
