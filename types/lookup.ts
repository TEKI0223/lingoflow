import type { Collocation } from '@/lib/utils/collocations';
import type { SubtitleFix } from '@/lib/utils/subtitle-fix';
import type { SelectedToken, TokenPosition } from '@/lib/utils/subtitle-tokens';

export const LOOKUP_KINDS = ['word', 'phrase', 'phrasal_verb', 'idiom'] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

/** The sense a lookup is an example of (see wip/topics/2026-12-14-senses.md). */
export interface LookupSense {
  /** 'new' on a re-query preview that would make a new sense. */
  id: string;
  /** One English sentence, learner's-dictionary style; '' until written. */
  definition: string;
  partOfSpeech: string | null;
  userEdited: boolean;
  /** Lookups that are examples of this sense. */
  examples: number;
  /** This lookup's place among them, oldest first (1 = the sense was made by it). */
  ordinal: number;
  /** Senses its entry has. */
  entrySenses: number;
}

/** Familiarity events on a sense: needed the old definition again, or knew it on sight. */
export const SENSE_EVENT_KINDS = ['forgot', 'remembered'] as const;
export type SenseEventKind = (typeof SENSE_EVENT_KINDS)[number];

/** A sense of the lookup's entry, offered when moving the lookup to another sense. */
export interface EntrySense {
  id: string;
  definition: string;
  partOfSpeech: string | null;
  examples: number;
}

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
  /** Common expressions built on it (its sense's, once it has one), only when really common. */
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
  /** The sense this lookup is an example of; null for lookups made before senses. */
  sense: LookupSense | null;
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
  /** Makes the lookup an example of another sense of its entry, or of a new one ('new'). */
  senseId?: string;
  /** The English definition of the lookup's sense (shared by all its examples). */
  senseDefinition?: string;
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
  /** The question the re-query was asked with. */
  question: string | null;
  /** The sense the re-query chose (an existing one's id, or 'new' with its definition). */
  senseId: string;
  senseDefinition: string;
}

/** A lookup listed in the pocket dictionary, with the video it came from. */
export interface DictionaryLookup extends WordLookup {
  /** The video's external id (route id), e.g. a YouTube id. */
  videoExtId: string;
  videoTitle: string | null;
}
