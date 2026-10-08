import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { normalizeReceiptPrediction, OcrProviderError, requestMindeePrediction } from '../src/services/receiptOcr.js';

async function withReceiptFile(run) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'trac-ocr-provider-test-'));
  const filePath = path.join(directory, 'receipt.png');
  await writeFile(filePath, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]));
  try { await run(filePath); } finally { await rm(directory, { recursive: true, force: true }); }
}

test('Mindee adapter uses bounded request settings and returns only normalized prediction data', async () => {
  await withReceiptFile(async (filePath) => {
    let request;
    const prediction = { supplier_name: { value: 'Corner Store' }, total_amount: { value: 12.5 } };
    const client = { async post(url, form, options) { request = { url, form, options }; return { data: { document: { inference: { prediction } } } }; } };
    const result = await requestMindeePrediction(filePath, { client, apiKey: 'test-only-key' });
    assert.equal(result, prediction);
    assert.match(request.url, /mindee\/expense_receipts\/v5\/predict$/);
    assert.equal(request.options.timeout, 20_000);
    assert.equal(request.options.maxBodyLength, 5 * 1024 * 1024);
    assert.equal(request.options.maxContentLength, 2 * 1024 * 1024);
    assert.equal(request.options.headers.Authorization, 'Token test-only-key');
  });
});

test('Mindee adapter retries network, timeout, rate-limit, and server errors only', async () => {
  await withReceiptFile(async (filePath) => {
    for (const error of [new Error('network detail'), { response: { status: 408 } }, { response: { status: 429 } }, { response: { status: 503 } }]) {
      await assert.rejects(
        requestMindeePrediction(filePath, { apiKey: 'test-only-key', client: { async post() { throw error; } } }),
        (received) => received instanceof OcrProviderError && received.retryable && received.message === 'Receipt OCR provider request failed.',
      );
    }
    for (const status of [400, 401, 403]) {
      await assert.rejects(
        requestMindeePrediction(filePath, { apiKey: 'test-only-key', client: { async post() { throw { response: { status } }; } } }),
        (received) => received instanceof OcrProviderError && !received.retryable,
      );
    }
  });
});

test('missing credentials and unusable provider data are permanent OCR errors', async () => {
  await withReceiptFile(async (filePath) => {
    let calls = 0;
    await assert.rejects(requestMindeePrediction(filePath, { apiKey: '', client: { async post() { calls += 1; } } }), (error) => error instanceof OcrProviderError && !error.retryable);
    assert.equal(calls, 0, 'missing credentials do not make a provider request');
  });
  assert.throws(() => normalizeReceiptPrediction(null, 'INR'), (error) => error instanceof OcrProviderError && !error.retryable);
});
