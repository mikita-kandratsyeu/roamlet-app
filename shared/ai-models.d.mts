export const AI_MODELS: {
  readonly openai: readonly ['gpt-6-luna', 'gpt-6-sol'];
  readonly openrouter: readonly [
    'openai/gpt-6-luna',
    'openai/gpt-6-sol',
    'google/gemini-3.1-flash-lite',
    'google/gemini-2.5-flash-lite',
    'xiaomi/mimo-v2.6-flash',
  ];
  readonly deepseek: readonly ['deepseek-flash', 'deepseek-v4-pro'];
};
export function isAllowedAiModel(provider: unknown, model: unknown): model is string;
