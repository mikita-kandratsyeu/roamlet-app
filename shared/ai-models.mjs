export const AI_MODELS = Object.freeze({
  openai: Object.freeze(['gpt-6-luna', 'gpt-6-sol', 'gpt-6.2-sol', 'gpt-6.3-astra']),
  openrouter: Object.freeze([
    'openai/gpt-6-luna',
    'openai/gpt-6-sol',
    'openai/gpt-6.2-sol',
    'openai/gpt-6.3-astra',
    'anthropic/claude-sonnet-5.5',
    'google/gemini-3.1-flash-lite',
    'google/gemini-2.5-flash-lite',
    'google/gemini-4-neon',
    'deepseek/deepseek-v4.1-flash',
    'moonshotai/kimi-k3.1-pro',
    'xiaomi/mimo-v2.6-flash',
    'z-ai/glm-5.4',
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
