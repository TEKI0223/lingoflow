// Model catalog shared by server and client code. Keep this file free of SDK
// imports so client components can read the options without bundling them.

export type AIProvider = 'gemini' | 'openai' | 'deepseek' | 'claude-cli';

export interface ModelOption {
  id: string; // unique key, e.g. "gemini-2.0-flash" or "claude-cli-sonnet"
  provider: AIProvider;
  model: string; // the provider-side model id (or CLI model alias)
  label: string;
  hint?: string;
}

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: 'claude-cli-sonnet',
    provider: 'claude-cli',
    model: 'sonnet',
    label: 'Claude Sonnet (subscription)',
    hint: 'Local Claude CLI, uses your Claude plan',
  },
  {
    id: 'claude-cli-haiku',
    provider: 'claude-cli',
    model: 'haiku',
    label: 'Claude Haiku (subscription)',
    hint: 'Fastest, lightest on plan usage',
  },
  {
    id: 'claude-cli-opus',
    provider: 'claude-cli',
    model: 'opus',
    label: 'Claude Opus (subscription)',
    hint: 'Best quality, slowest',
  },
  {
    id: 'gemini-2.0-flash',
    provider: 'gemini',
    model: 'gemini-2.0-flash',
    label: 'Gemini 2.0 Flash',
    hint: 'Cheapest API option',
  },
  {
    id: 'gpt-4o',
    provider: 'openai',
    model: 'gpt-4o',
    label: 'OpenAI GPT-4o',
    hint: 'No reasoning overhead, ~$0.05/video',
  },
  {
    id: 'gpt-5-mini',
    provider: 'openai',
    model: 'gpt-5-mini',
    label: 'OpenAI GPT-5 mini',
    hint: 'Minimal reasoning, ~$0.02/video',
  },
  {
    id: 'deepseek-v4-flash',
    provider: 'deepseek',
    model: 'deepseek-v4-flash',
    label: 'DeepSeek V4-flash',
    hint: 'Thinking disabled, ~$0.002/video',
  },
];

export const DEFAULT_MODEL_ID = 'claude-cli-sonnet';

export function resolveModel(id: string | undefined | null): ModelOption {
  const found = id ? MODEL_OPTIONS.find((m) => m.id === id) : null;
  return found ?? MODEL_OPTIONS.find((m) => m.id === DEFAULT_MODEL_ID)!;
}
