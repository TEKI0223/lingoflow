/**
 * Which in-app AI calls are switched on. A feature that is off has its API
 * route refuse requests and its entry point hidden in the UI. Flows that only
 * copy a prompt for the user to paste into their own chat app are not
 * affected (they make no AI call from the app).
 *
 * Safe to import from client components.
 */
export const AI_FEATURES = {
  /** Cinema mode: look up selected words and phrases (/api/ai/lookup). */
  lookup: true,
  /** "Enhance subtitles" → "Call API" mode (/api/ai/enhance). */
  enhance: false,
  /** Vocabulary explanations (/api/ai/explain); no UI calls it at the moment. */
  explain: false,
} as const;

export type AIFeature = keyof typeof AI_FEATURES;

export const AI_FEATURE_DISABLED_ERROR = 'ai_feature_disabled';
