import test from 'node:test';
import assert from 'node:assert/strict';
import { createAISuggestionsController } from '../src/controllers/aiController.js';
import { verifiedFactsFallback } from '../src/services/aiAnswerSafety.js';

function responseHarness() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function request(question, userId = 'authenticated-user') {
  return { body: { question }, user: { id: userId }, requestId: '00000000-0000-4000-8000-000000000001' };
}

test('deterministic monthly questions use backend facts without calling OpenRouter', async () => {
  let providerCalls = 0;
  let factRequest;
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => { providerCalls += 1; },
    getMonthlyFacts: async (...args) => {
      factRequest = args;
      return {
        currency: 'INR',
        period: { currentMonth: '2026-10', previousMonth: '2026-09' },
        currentMonth: { income: 1000, expenses: 250, netSavings: 750, savingsRatePercent: 75 },
        previousMonth: { income: 0, expenses: 0, netSavings: 0 },
      };
    },
  });
  const res = responseHarness();
  await handler(request('How much did I spend this month?'), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.answer, 'You recorded 250.00 INR in expenses for 2026-10.');
  assert.equal(res.body.answerVerified, true);
  assert.equal(res.body.source, 'deterministic-analytics');
  assert.equal(providerCalls, 0);
  assert.equal(factRequest[0], 'authenticated-user');
});

test('tool flow derives user identity from auth and rejects unsupported numeric claims', async () => {
  const calls = [];
  const toolExecutions = [];
  const toolResponse = { choices: [{ message: { tool_calls: [{
    id: 'call-monthly',
    type: 'function',
    function: { name: 'get_monthly_summary', arguments: '{}' },
  }] } }] };
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async (url, body, config) => {
      calls.push({ url, body, config });
      return { data: calls.length === 1 ? toolResponse : { choices: [{ message: { content: 'Your spending rose by 28% because of larger purchases.' } }], usage: { prompt_tokens: 120, completion_tokens: 20 } } };
    },
    runFinancialTool: async (...args) => { toolExecutions.push(args); return { currency: 'INR', currentMonth: { expenses: 900 }, previousMonth: { expenses: 600 } }; },
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase?', 'verified-owner-id'), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.source, 'backend-tool-explanation');
  assert.equal(res.body.answerVerified, false);
  assert.equal(res.body.answer, verifiedFactsFallback());
  assert.deepEqual(toolExecutions, [['get_monthly_summary', {}, 'verified-owner-id']]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(calls[0].config.timeout, 15_000);
  assert.equal(calls[0].config.headers.Authorization, 'Bearer test-only-key');
  assert.equal(calls[0].body.messages[1].content, JSON.stringify('Why did my spending increase?'));
  assert.equal(calls[1].body.messages.at(-1).role, 'tool');
  assert.deepEqual(JSON.parse(calls[1].body.messages.at(-1).content), { currency: 'INR', currentMonth: { expenses: 900 }, previousMonth: { expenses: 600 } });
});

test('malicious tool arguments are rejected before backend data access', async () => {
  let toolCalls = 0;
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => ({ data: { choices: [{ message: { tool_calls: [{ id: 'attack', function: { name: 'get_monthly_summary', arguments: '{"userId":"another-user"}' } }] } }] } }),
    runFinancialTool: async () => { toolCalls += 1; },
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase?'), res);
  assert.equal(res.statusCode, 502);
  assert.match(res.body.message, /unsupported financial data operation/i);
  assert.equal(toolCalls, 0);
});

test('unsupported personal ranges are refused without provider calls or database facts', async () => {
  let providerCalls = 0;
  let factCalls = 0;
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => { providerCalls += 1; },
    getMonthlyFacts: async () => { factCalls += 1; },
  });
  const res = responseHarness();
  await handler(request('Show my top expenses last year'), res);
  assert.equal(res.statusCode, 422);
  assert.equal(providerCalls, 0);
  assert.equal(factCalls, 0);
});

test('OpenRouter retries transient errors with exponential delay and stops on permanent errors', async () => {
  let calls = 0;
  const waits = [];
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    wait: async (ms) => waits.push(ms),
    post: async () => {
      calls += 1;
      if (calls <= 2) throw { response: { status: calls === 1 ? 429 : 503 } };
      return { data: { choices: [{ message: { content: 'Compound interest earns returns on prior returns.' } }], usage: { prompt_tokens: 10, completion_tokens: 10 } } };
    },
  });
  const res = responseHarness();
  await handler(request('What is compound interest?'), res);
  assert.equal(res.statusCode, 200);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [400, 800]);

  calls = 0;
  const permanentHandler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    wait: async () => assert.fail('permanent provider failures must not retry'),
    post: async () => { calls += 1; throw { response: { status: 401 } }; },
  });
  const permanentRes = responseHarness();
  await permanentHandler(request('What is compound interest?'), permanentRes);
  assert.equal(permanentRes.statusCode, 502);
  assert.equal(calls, 1);
  assert.equal(permanentRes.body.message, 'AI insights are temporarily unavailable.');
});

test('network timeouts retry up to the bounded maximum then return a timeout response', async () => {
  let calls = 0;
  const waits = [];
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    wait: async (ms) => waits.push(ms),
    post: async () => { calls += 1; throw Object.assign(new Error('request timed out'), { code: 'ECONNABORTED' }); },
  });
  const res = responseHarness();
  await handler(request('What is compound interest?'), res);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [400, 800]);
  assert.equal(res.statusCode, 504);
  assert.equal(res.body.message, 'AI response timed out. Please retry.');
});

test('provider retries share a strict total request-time budget', async () => {
  let clock = 0;
  let calls = 0;
  const waits = [];
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    now: () => clock,
    wait: async (ms) => { waits.push(ms); clock += ms; },
    post: async (_url, _body, config) => {
      calls += 1;
      assert.ok(config.timeout <= 15_000);
      clock += config.timeout;
      throw Object.assign(new Error('simulated timeout'), { code: 'ETIMEDOUT' });
    },
  });
  const res = responseHarness();
  await handler(request('What is compound interest?'), res);
  assert.equal(res.statusCode, 504);
  assert.equal(calls, 2, 'remaining budget is shared, so an extra attempt does not exceed the total deadline');
  assert.deepEqual(waits, [400]);
});
