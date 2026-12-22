/** Central OpenRouter model configuration. Resolve at request time because dotenv loads after ESM imports. */
export const DEFAULT_AI_MODEL = 'mistralai/mistral-7b-instruct-v0.3';

export function getAIModel() {
  if (getAIProvider() === 'groq') return process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b';
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_AI_MODEL;
}

export function getAIProvider() {
  return process.env.AI_PROVIDER?.trim().toLowerCase() === 'groq' ? 'groq' : 'openrouter';
}

export function getAIEndpoint() {
  return getAIProvider() === 'groq'
    ? 'https://api.groq.com/openai/v1/chat/completions'
    : 'https://openrouter.ai/api/v1/chat/completions';
}

export function getAIKey() {
  return getAIProvider() === 'groq' ? process.env.GROQ_API_KEY : process.env.OPENROUTER_API_KEY;
}

export function getAIRequestOptions() {
  return { temperature: 0.2, max_tokens: 400, ...(getAIProvider() === 'openrouter' ? { usage: { include: true } } : {}) };
}
