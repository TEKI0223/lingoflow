import type { TranscriptSegment } from '@/types/transcript';
import { generateAIText } from './client';
import { getEnhancementPrompt } from './prompts';
import { chunkSegmentsForEnhancement, reconstructSegmentsFromGroupings } from './enhance-format';

export interface EnhancementResult {
  segments: TranscriptSegment[];
  enhanced: boolean;
  error?: string;
}

export {
  chunkSegmentsForEnhancement,
  reconstructSegmentsFromGroupings,
  type Grouping,
} from './enhance-format';

function buildChunkPrompt(chunk: TranscriptSegment[], locale: string): string {
  const numbered = chunk.map((s, idx) => ({ id: idx + 1, text: s.text }));
  return `${getEnhancementPrompt(locale)}\n\nTranscript:\n${JSON.stringify(numbered, null, 2)}`;
}

/**
 * Business Service: Enhance raw subtitles for language learners using AI.
 *
 * The AI only decides sentence grouping & text cleanup. Timestamps are
 * reconstructed deterministically in code from the referenced source IDs.
 * For long inputs, segments are split into chunks (with sentence-aware
 * boundaries) and processed sequentially.
 */
const ENHANCE_CONCURRENCY = 5;

/**
 * Run an async fn over items with bounded concurrency. Preserves input order
 * in the result. If any worker throws, in-flight tasks finish but no new ones
 * start, then the rejection propagates.
 */
async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  let aborted = false;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!aborted) {
      const i = next++;
      if (i >= items.length) return;
      try {
        results[i] = await fn(items[i], i);
      } catch (err) {
        aborted = true;
        throw err;
      }
    }
  });
  await Promise.all(workers);
  return results;
}

export async function enhanceSubtitlesForLearners(
  segments: TranscriptSegment[],
  locale: string = 'en',
  modelId?: string,
): Promise<EnhancementResult> {
  if (segments.length === 0) {
    return { segments: [], enhanced: false };
  }

  try {
    const chunks = chunkSegmentsForEnhancement(segments);
    const t0 = Date.now();
    console.log(
      `[AI Service: Enhance] Starting ${chunks.length} chunk(s) with concurrency ${ENHANCE_CONCURRENCY}`,
    );

    const enhancedChunks = await runWithConcurrency(
      chunks,
      ENHANCE_CONCURRENCY,
      async (chunk, i) => {
        const cT0 = Date.now();
        const prompt = buildChunkPrompt(chunk, locale);
        const responseText = await generateAIText(prompt, { modelId });
        const parsed = reconstructSegmentsFromGroupings(chunk, responseText);
        if (!parsed.ok) {
          console.error(
            `[AI Service: Enhance] Chunk ${i + 1}/${chunks.length} failed in ${Date.now() - cT0}ms: ${parsed.error}`,
          );
          throw new Error(parsed.error);
        }
        console.log(
          `[AI Service: Enhance] Chunk ${i + 1}/${chunks.length} done in ${Date.now() - cT0}ms (${chunk.length} → ${parsed.segments.length})`,
        );
        return parsed.segments;
      },
    );

    console.log(`[AI Service: Enhance] All chunks done in ${Date.now() - t0}ms`);
    return { segments: enhancedChunks.flat(), enhanced: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[AI Service: Enhance] Failed:', message);
    return { segments, enhanced: false, error: message };
  }
}
