import type { SelectedToken } from '@/lib/utils/subtitle-tokens';

/** One quiz question: a sense to recall, and one of its examples to listen to. */
export interface QuizItem {
  senseId: string;
  /** The word or expression (the entry's base form). */
  expression: string;
  partOfSpeech: string | null;
  /** The sense's English definition. */
  definition: string;
  example: {
    lookupId: string;
    videoExtId: string;
    videoUrl: string;
    videoTitle: string | null;
    startTime: number;
    endTime: number;
    sentence: string;
    tokens: SelectedToken[];
    /** The Chinese explanation written for this sentence (may be empty). */
    explanation: string;
  };
}
