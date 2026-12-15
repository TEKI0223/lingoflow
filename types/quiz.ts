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

/** One answer in the quiz history. */
export interface QuizAnswer {
  id: string;
  remembered: boolean;
  at: string;
  senseId: string;
  expression: string;
  definition: string;
  /** A sentence of the sense from the video the question used, if still there. */
  sentence: string | null;
  explanation: string | null;
  videoTitle: string | null;
}

/** Overall quiz progress, and the latest answers. */
export interface QuizOverview {
  /** Answers today (local day). */
  today: { answered: number; remembered: number; forgot: number };
  /** All answers so far; `repeated`: answers on a sense that had been asked before. */
  total: { answered: number; remembered: number; forgot: number; repeated: number };
  /** Senses that can be asked, and how many of them are due now. */
  senses: { total: number; due: number };
  history: QuizAnswer[];
}
