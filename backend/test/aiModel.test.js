import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_AI_MODEL, getAIModel } from '../src/config/aiModel.js';

test('AI model has the requested Mistral 7B default', () => {
  assert.equal(DEFAULT_AI_MODEL, 'mistralai/mistral-7b-instruct-v0.3');
  const existing = process.env.OPENROUTER_MODEL;
  delete process.env.OPENROUTER_MODEL;
  assert.equal(getAIModel(), DEFAULT_AI_MODEL);
  process.env.OPENROUTER_MODEL = 'custom/provider-model';
  assert.equal(getAIModel(), 'custom/provider-model');
  if (existing === undefined) delete process.env.OPENROUTER_MODEL;
  else process.env.OPENROUTER_MODEL = existing;
});
