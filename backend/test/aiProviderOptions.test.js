import test from 'node:test';
import assert from 'node:assert/strict';
import { getAIRequestOptions } from '../src/config/aiModel.js';
import { createAISuggestionsController } from '../src/controllers/aiController.js';

test('provider-specific request options omit OpenRouter usage for Groq', () => {
  const original = process.env.AI_PROVIDER;
  try {
    process.env.AI_PROVIDER = 'groq';
    assert.equal('usage' in getAIRequestOptions(), false);
    process.env.AI_PROVIDER = 'openrouter';
    assert.deepEqual(getAIRequestOptions().usage, { include: true });
  } finally {
    if (original === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = original;
  }
});

test('general education distinguishes provider rate limits from application failures', async () => {
  const handler = createAISuggestionsController({
    getApiKey: () => 'synthetic', wait: async () => {},
    post: async () => { throw Object.assign(new Error('synthetic'), { response: { status: 429 } }); },
  });
  const res = { statusCode: 200, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
  await handler({ body: { question: 'What is a balance sheet?' }, user: { id: 'synthetic' } }, res);
  assert.equal(res.statusCode, 503);
  assert.match(res.body.message, /provider/);
});
