import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';

import { runClaudeCli } from './claude-cli';
import { resolveModel } from './models';

export { DEFAULT_MODEL_ID, MODEL_OPTIONS, resolveModel } from './models';
export type { AIProvider, ModelOption } from './models';

// ── Provider clients (lazy) ───────────────────────────────────────────────

let genAI: GoogleGenerativeAI | null = null;
let openaiClient: OpenAI | null = null;
let deepseekClient: OpenAI | null = null;

function getGeminiClient(): GoogleGenerativeAI {
  if (!genAI) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is not set');
    }
    genAI = new GoogleGenerativeAI(apiKey);
  }
  return genAI;
}

function getOpenAIClient(): OpenAI {
  if (!openaiClient) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      throw new Error('OPENAI_API_KEY environment variable is not set');
    }
    openaiClient = new OpenAI({ apiKey });
  }
  return openaiClient;
}

function getDeepSeekClient(): OpenAI {
  if (!deepseekClient) {
    const apiKey = process.env.DEEPSEEK_API_KEY;
    if (!apiKey) {
      throw new Error('DEEPSEEK_API_KEY environment variable is not set');
    }
    deepseekClient = new OpenAI({
      apiKey,
      baseURL: 'https://api.deepseek.com/v1',
    });
  }
  return deepseekClient;
}

// ── Unified text generation ───────────────────────────────────────────────

export interface GenerateOptions {
  modelId?: string;
}

/**
 * Unified text generation across providers. Returns the model's response as
 * plain text. Callers should strip any markdown fencing themselves.
 */
export async function generateAIText(
  prompt: string | string[],
  options: GenerateOptions = {},
): Promise<string> {
  const { provider, model } = resolveModel(options.modelId);
  const promptText = Array.isArray(prompt) ? prompt.join('\n') : prompt;

  if (provider === 'claude-cli') {
    const result = await runClaudeCli({ prompt: promptText, model, effort: 'low' });
    return result.text;
  }

  if (provider === 'gemini') {
    const client = getGeminiClient();
    const m = client.getGenerativeModel({ model });
    const result = await m.generateContent(promptText);
    return result.response.text();
  }

  // openai / deepseek (DeepSeek is OpenAI-compatible — same SDK, different baseURL)
  const client = provider === 'deepseek' ? getDeepSeekClient() : getOpenAIClient();
  // For GPT-5 family models, default to minimal reasoning effort. The
  // grouping/cleanup task is mechanical and doesn't benefit from reasoning,
  // which is billed at output token rates and can multiply cost 5-10x.
  const isGpt5 = provider === 'openai' && model.startsWith('gpt-5');

  const params: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
    model,
    messages: [{ role: 'user', content: promptText }],
  };
  if (isGpt5) {
    (
      params as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
        reasoning_effort: string;
      }
    ).reasoning_effort = 'minimal';
  }
  // DeepSeek V4 defaults to thinking enabled — disable it for the same reason.
  if (provider === 'deepseek') {
    (
      params as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
        thinking: { type: string };
      }
    ).thinking = { type: 'disabled' };
  }

  const response = await client.chat.completions.create(params);
  return response.choices[0]?.message?.content ?? '';
}

// ── Structured (JSON) generation ──────────────────────────────────────────

export interface GenerateJsonOptions extends GenerateOptions {
  /** JSON Schema describing the expected object. */
  schema: Record<string, unknown>;
  systemPrompt?: string;
}

export interface GenerateJsonResult<T> {
  data: T;
  /** Model name as reported by the provider when known, else the catalog model id. */
  model: string;
}

function stripJsonFences(text: string): string {
  return text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

/**
 * Asks the model for a JSON object matching `schema`. The Claude CLI validates
 * against the schema itself; other providers get the schema in the prompt and
 * their reply is parsed leniently.
 */
export async function generateAIJson<T>(
  prompt: string,
  options: GenerateJsonOptions,
): Promise<GenerateJsonResult<T>> {
  const resolved = resolveModel(options.modelId);

  if (resolved.provider === 'claude-cli') {
    const result = await runClaudeCli({
      prompt,
      model: resolved.model,
      systemPrompt: options.systemPrompt,
      effort: 'low',
      jsonSchema: options.schema,
      timeoutMs: 90_000,
    });
    const data = (result.structured ?? JSON.parse(stripJsonFences(result.text))) as T;
    return { data, model: result.model ?? resolved.id };
  }

  const fullPrompt = [
    options.systemPrompt ?? '',
    prompt,
    'Return ONLY a raw JSON object (no Markdown fences, no extra text) matching this JSON Schema:',
    JSON.stringify(options.schema),
  ]
    .filter(Boolean)
    .join('\n\n');
  const text = await generateAIText(fullPrompt, { modelId: resolved.id });
  return { data: JSON.parse(stripJsonFences(text)) as T, model: resolved.id };
}

// ── Back-compat shim (used by callers that still want a Gemini model) ────

export function getGemini2_0FlashModel() {
  const client = getGeminiClient();
  return client.getGenerativeModel({ model: 'gemini-2.0-flash' });
}

/**
 * Legacy helper. Prefer generateAIText.
 */
export async function generateText(prompt: string | string[]): Promise<string> {
  return generateAIText(prompt);
}
