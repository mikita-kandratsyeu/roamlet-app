export const AI_MODELS = Object.freeze({
  openai: Object.freeze(['gpt-6-luna', 'gpt-6-sol']),
  openrouter: Object.freeze([
    'openai/gpt-6-luna',
    'openai/gpt-6-sol',
    'google/gemini-3.1-flash-lite',
    'google/gemini-2.5-flash-lite',
    'xiaomi/mimo-v2.6-flash',
  ]),
  deepseek: Object.freeze(['deepseek-flash', 'deepseek-v4-pro']),
});

export function isAllowedAiModel(provider, model) {
  return (
    typeof provider === 'string' &&
    Object.hasOwn(AI_MODELS, provider) &&
    AI_MODELS[provider].includes(model)
  );
}
