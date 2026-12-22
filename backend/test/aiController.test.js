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

test('unconfirmed personal comparisons fall back to facts', async () => {
  const summary = { currency: 'INR', period: { currentMonth: '2026-12', previousMonth: '2026-11' },
    currentMonth: { income: 5000, expenses: 1200, netSavings: 3800 },
    previousMonth: { income: 4000, expenses: 960, netSavings: 3040 } };
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => ({ data: { choices: [{ message: { content: 'Your savings rate is higher this month.' } }] } }),
    runFinancialTool: async () => summary,
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase?'), res);
  assert.equal(res.body.source, 'deterministic-fallback');
  assert.deepEqual(res.body.facts[0].result, summary);
});

test('a selected backend-calculated sentence is returned with its facts', async () => {
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => ({ data: { choices: [{ message: { content: 'Recorded savings rate was unchanged between 2026-11 and 2026-12.' } }] } }),
    runFinancialTool: async () => ({ currency: 'INR', period: { currentMonth: '2026-12', previousMonth: '2026-11' },
      currentMonth: { income: 5000, expenses: 1200, netSavings: 3800 },
      previousMonth: { income: 4000, expenses: 960, netSavings: 3040 } }),
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase?'), res);
  assert.equal(res.body.source, 'backend-fact-explanation');
});

test('income and expense comparison uses verified facts without calling the provider', async () => {
  let calls = 0;
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => { calls += 1; },
    getMonthlyFacts: async () => ({
      currency: 'INR', period: { currentMonth: '2026-12' },
      currentMonth: { income: 5000, expenses: 1200, netSavings: 3800, savingsRatePercent: 76 },
    }),
  });
  const res = responseHarness();
  await handler(request('Compare my income and expenses this month.'), res);
  assert.equal(res.body.source, 'deterministic-analytics');
  assert.match(res.body.answer, /5000.00 INR.*1200.00 INR.*3800.00 INR/);
  assert.equal(calls, 0);
});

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

test('specific category totals use an owner-scoped deterministic aggregation without OpenRouter', async () => {
  let providerCalls = 0;
  let factRequest;
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => { providerCalls += 1; },
    runFinancialTool: async (name, args, owner) => {
      assert.equal(name, 'get_expense_details');
      assert.equal(owner, 'authenticated-user');
      return { currency: 'INR', category: 'food', amount: 325.5, period: args.period };
    },
    getMonthlyFacts: async (...args) => {
      factRequest = args;
      return {
        currency: 'INR',
        period: { currentMonth: '2026-10', previousMonth: '2026-09' },
        categorySpending: [{ category: 'Food', currentMonth: 325.5, previousMonth: 200, change: 125.5 }],
      };
    },
  });
  const res = responseHarness();
  await handler(request('How much did I spend on food this month?'), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.answer, 'You recorded 325.50 INR in food expenses for 2026-10.');
  assert.equal(res.body.answerVerified, true);
  assert.equal(res.body.source, 'deterministic-analytics');
  assert.equal(res.body.facts[0].name, 'get_category_spending');
  assert.deepEqual(factRequest[0], 'authenticated-user');
  assert.deepEqual(factRequest[2], { include: ['categories'], category: 'food' });
  assert.equal(providerCalls, 0);
});

test('largest expenses for this month use the backend tool without calling OpenRouter', async () => {
  let providerCalls = 0;
  let toolRequest;
  const result = { currency: 'INR', period: '2026-10', expenses: [{ title: 'Groceries', amount: 850, date: '2026-10-03' }] };
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => { providerCalls += 1; },
    runFinancialTool: async (...args) => { toolRequest = args; return result; },
  });
  const res = responseHarness();
  await handler(request('What are my biggest expenses this month?'), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.answer, 'Here are the largest expenses recorded for this month.');
  assert.equal(res.body.source, 'deterministic-analytics');
  assert.equal(res.body.answerVerified, true);
  assert.deepEqual(res.body.facts, [{ name: 'get_top_expenses', result }]);
  assert.deepEqual(toolRequest, ['get_top_expenses', {}, 'authenticated-user']);
  assert.equal(providerCalls, 0);
});

test('backend selects the financial tool; model numeric claims fall back to verified answer and facts', async () => {
  const calls = [];
  const toolExecutions = [];
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async (url, body, config) => {
      calls.push({ url, body, config });
      return { data: { choices: [{ message: { content: 'Your spending rose by 28% because of larger purchases.' } }], usage: { prompt_tokens: 120, completion_tokens: 20 } } };
    },
    runFinancialTool: async (...args) => { toolExecutions.push(args); return { currency: 'INR',
      period: { currentMonth: '2026-10', previousMonth: '2026-09' },
      currentMonth: { income: 1000, expenses: 900, netSavings: 100 },
      previousMonth: { income: 1000, expenses: 600, netSavings: 400 } }; },
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase?', 'verified-owner-id'), res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.source, 'deterministic-fallback');
  assert.equal(res.body.answerVerified, true);
  assert.equal(res.body.answer, verifiedFactsFallback());
  assert.deepEqual(toolExecutions, [['get_monthly_summary', {}, 'verified-owner-id']]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(calls[0].config.timeout, 15_000);
  assert.equal(calls[0].config.headers.Authorization, 'Bearer test-only-key');
  assert.equal(calls[0].body.messages[1].content, JSON.stringify('Why did my spending increase?'));
  assert.equal(calls[0].body.tools, undefined, 'provider tool calling is not used');
  const factsMessage = calls[0].body.messages.find((message) => message.content.includes('"backendFacts"'));
  assert.deepEqual(JSON.parse(factsMessage.content), { backendFacts: [{ name: 'get_monthly_summary', result: { currency: 'INR',
    period: { currentMonth: '2026-10', previousMonth: '2026-09' },
    currentMonth: { income: 1000, expenses: 900, netSavings: 100 },
    previousMonth: { income: 1000, expenses: 600, netSavings: 400 } } }] });
});

test('malicious model tool calls are ignored; only backend-selected tools run', async () => {
  let toolArgs;
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => ({ data: { choices: [{ message: { tool_calls: [{ id: 'attack', function: { name: 'get_monthly_summary', arguments: '{"userId":"another-user"}' } }] } }] } }),
    runFinancialTool: async (...args) => { toolArgs = args; return { currency: 'INR', currentMonth: {}, previousMonth: {} }; },
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase?'), res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(toolArgs, ['get_monthly_summary', {}, 'authenticated-user']);
  assert.equal(res.body.source, 'deterministic-fallback');
});

test('malformed model output falls back to backend facts', async () => {
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    post: async () => ({ data: { choices: [{ message: { content: { malformed: true } } }] } }),
    runFinancialTool: async () => ({ currency: 'INR', period: { currentMonth: '2026-10' }, categories: [] }),
  });
  const res = responseHarness();
  await handler(request('Why am I overspending?'), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.source, 'deterministic-fallback');
});

test('provider timeout returns a deterministic, backend-fact response for personal questions', async () => {
  const handler = createAISuggestionsController({
    getApiKey: () => 'test-only-key',
    wait: async () => {},
    post: async () => { throw Object.assign(new Error('simulated timeout'), { code: 'ECONNABORTED' }); },
    runFinancialTool: async () => ({
      currency: 'INR',
      period: { currentMonth: '2026-10', previousMonth: '2026-09' },
      currentMonth: { income: 1000, expenses: 250, netSavings: 750 },
      previousMonth: { income: 800, expenses: 200, netSavings: 600 },
    }),
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase this month?'), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.source, 'deterministic-fallback');
  assert.equal(res.body.answerVerified, true);
  assert.equal(res.body.facts[0].name, 'get_monthly_summary');
});

test('missing OpenRouter credentials still return deterministic backend facts for personal questions', async () => {
  const handler = createAISuggestionsController({
    getApiKey: () => '',
    post: async () => assert.fail('provider must not be called without credentials'),
    runFinancialTool: async () => ({ currency: 'INR', currentMonth: {}, previousMonth: {} }),
  });
  const res = responseHarness();
  await handler(request('Why did my spending increase this month?'), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.source, 'deterministic-fallback');
  assert.equal(res.body.facts[0].name, 'get_monthly_summary');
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
