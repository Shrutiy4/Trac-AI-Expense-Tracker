import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_AI_MODEL, getAIModel } from '../src/config/aiModel.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('AI model has the requested Mistral 7B default', () => {
  assert.equal(DEFAULT_AI_MODEL, 'mistralai/mistral-7b-instruct-v0.3');
  const existing = process.env.OPENROUTER_MODEL;
  const provider = process.env.AI_PROVIDER;
  process.env.AI_PROVIDER = 'openrouter';
  delete process.env.OPENROUTER_MODEL;
  assert.equal(getAIModel(), DEFAULT_AI_MODEL);
  process.env.OPENROUTER_MODEL = 'custom/provider-model';
  assert.equal(getAIModel(), 'custom/provider-model');
  if (existing === undefined) delete process.env.OPENROUTER_MODEL;
  else process.env.OPENROUTER_MODEL = existing;
  if (provider === undefined) delete process.env.AI_PROVIDER;
  else process.env.AI_PROVIDER = provider;
});

test('production and Compose defaults match the application Mistral 7B default', async () => {
  const [compose, productionExample] = await Promise.all([
    readFile(path.join(projectRoot, 'compose.yaml'), 'utf8'),
    readFile(path.join(projectRoot, '.env.production.example'), 'utf8'),
  ]);
  assert.match(compose, new RegExp(`OPENROUTER_MODEL:\\s+\\$\\{OPENROUTER_MODEL:-${DEFAULT_AI_MODEL.replaceAll('.', '\\.')}\\}`));
  assert.match(productionExample, new RegExp(`^OPENROUTER_MODEL=${DEFAULT_AI_MODEL.replaceAll('.', '\\.')}$`, 'm'));
});
