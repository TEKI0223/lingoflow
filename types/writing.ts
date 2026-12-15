/** A writing topic in the list. */
export interface WritingTopicSummary {
  id: string;
  title: string;
  brief: string;
  /** Oldest first. */
  versions: { id: string; number: number; updatedAt: string }[];
  /** When the topic or any of its versions last changed. */
  updatedAt: string;
}

/** An expression suggested before writing: one of the learner's senses, or a common one. */
export interface WordBankItem {
  expression: string;
  /** In simple English (a sense's own definition when it comes from the dictionary). */
  definition: string;
  /** Short, in the learner's language. */
  meaning: string;
  /** How it could be used for this topic: a short English phrase. */
  hint: string;
  /** The learner's sense it comes from, or null for a common expression the AI added. */
  senseId: string | null;
}

export interface WordBank {
  generatedAt: string;
  items: WordBankItem[];
}

export interface WritingVersion {
  id: string;
  number: number;
  body: string;
  wordBank: WordBank | null;
  /** Indexes of the word bank items found in the body. */
  used: number[];
  revision: Revision | null;
  createdAt: string;
  updatedAt: string;
}

export interface WritingTopic {
  id: string;
  title: string;
  brief: string;
  /** Oldest first. */
  versions: WritingVersion[];
}

/** Creating a topic: the new one, or the existing topic the AI thinks it is. */
export type CreateTopicResult =
  | { topicId: string; duplicate?: undefined }
  | { topicId?: undefined; duplicate: { id: string; title: string } };

/** What a change from the AI's revision does. */
export type RevisionKind = 'fix' | 'chinese' | 'recall';
export type RevisionStatus = 'pending' | 'accepted' | 'rejected';

/** One change the AI suggests, at a place in the text as it was revised. */
export interface RevisionChange {
  id: string;
  start: number;
  end: number;
  original: string;
  replacement: string;
  kind: RevisionKind;
  /** The expression the definition is about (or the point of a correction). */
  expression: string;
  /** In simple English. */
  definition: string;
  /** Why, in the learner's language. */
  reason: string;
  /** The learner's sense the replacement uses, if any. */
  senseId: string | null;
  status: RevisionStatus;
}

/** A sense the learner used rightly in the text (confirmed by the AI). */
export interface RevisionUse {
  senseId: string;
  expression: string;
  definition: string;
  start: number;
  end: number;
  /** It was in the version's word bank. */
  hinted: boolean;
}

/** The AI's last revision of a version, kept with it. */
export interface Revision {
  generatedAt: string;
  /** The text that was revised; the changes' positions are in it. */
  body: string;
  changes: RevisionChange[];
  used: RevisionUse[];
  /** When the learner saved it (applied the accepted changes); null while being reviewed. */
  savedAt: string | null;
  /** Senses the AI's accepted changes put into this version (never credited as the learner's). */
  inserted: string[];
}
