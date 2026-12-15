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
