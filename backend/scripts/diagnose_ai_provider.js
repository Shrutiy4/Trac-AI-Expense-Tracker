import dotenv from 'dotenv';
import axios from 'axios';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAIProvider, getAIEndpoint, getAIKey, getAIModel } from '../src/config/aiModel.js';

// Use the same configuration loading as the application. Never print values
// from the environment or provider error bodies.
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env'), quiet: true });
function reason(error) {
  const message = String(error?.response?.data?.error?.message || '').toLowerCase();
  if (/decommission|no longer supported/.test(message)) return 'model_decommissioned';
  if (/model.*(?:not found|does not exist|not available|not supported|unsupported|invalid)/.test(message)) return 'model_unavailable_or_invalid';
  if (/usage|include.*unsupported|unknown field|extra inputs|unexpected.*field/.test(message)) return 'unsupported_request_field';
  if (/max.tokens|temperature|parameter/.test(message)) return 'invalid_parameter';
  if (/organization|permission|unauthorized|api key/.test(message)) return 'authentication_or_access';
  if (error.code === 'ECONNABORTED') return 'timeout';
  return error.response ? 'unclassified_provider_rejection' : 'network_or_transport';
}
if (!process.argv.includes('--live')) throw new Error('Use --live to authorize a synthetic provider request.');
if (!getAIKey()) {
  console.log(JSON.stringify({ provider: getAIProvider(), configured: false }));
  process.exit(1);
}
if (getAIProvider() === 'groq') {
  try {
    const list = await axios.get('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${getAIKey()}` }, timeout: 15000,
    });
    const models = (list.data?.data || []).filter((m) => m.active !== false).map((m) => m.id);
    console.log(JSON.stringify({ provider: 'groq', availableModels: models }));
    console.log(JSON.stringify({ provider: 'groq', variant: 'model_catalog', status: list.status,
      configuredModelListed: models.includes(getAIModel()), activeModelCount: models.length }));
  } catch (error) {
    console.log(JSON.stringify({ provider: 'groq', variant: 'model_catalog',
      status: error.response?.status || null, category: reason(error) }));
  }
}
console.log(JSON.stringify({ provider: getAIProvider(), configured: true,
  modelFormat: getAIModel().includes('/') ? 'provider_prefixed' : 'provider_native' }));
for (const [variant, extra] of [
  ['application_payload', { temperature: 0.2, max_tokens: 400, usage: { include: true } }],
  ['without_usage', { temperature: 0.2, max_tokens: 400 }],
  ['minimal', {}],
  ...(getAIProvider() === 'groq' ? [['groq_default_model', { temperature: 0.2, max_tokens: 400 }]] : []),
]) {
  if (variant === 'groq_default_model') process.env.GROQ_MODEL = 'llama-3.3-70b-versatile';
  const start = performance.now();
  try {
    const response = await axios.post(getAIEndpoint(), {
      model: getAIModel(), messages: [{ role: 'user', content: 'Explain compound interest in one short sentence.' }], ...extra,
    }, { headers: { Authorization: `Bearer ${getAIKey()}` }, timeout: 15000 });
    console.log(JSON.stringify({ provider: getAIProvider(), variant, status: response.status,
      usable: typeof response.data?.choices?.[0]?.message?.content === 'string', ms: Math.round(performance.now() - start) }));
  } catch (error) {
    console.log(JSON.stringify({ provider: getAIProvider(), variant, status: error.response?.status || null,
      category: reason(error), ms: Math.round(performance.now() - start) }));
  }
}
