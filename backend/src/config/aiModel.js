/** Central OpenRouter model configuration. Resolve at request time because dotenv loads after ESM imports. */
export const DEFAULT_AI_MODEL = 'mistralai/mistral-7b-instruct-v0.3';

export function getAIModel() {
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_AI_MODEL;
}
