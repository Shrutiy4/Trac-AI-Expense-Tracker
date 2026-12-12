import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseCsvRows, previewCsv, CsvParseError } from '../src/services/csvParser.js';

async function withCsv(contents, run) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'trac-csv-test-'));
  const filePath = path.join(directory, 'statement.csv');
  await writeFile(filePath, contents, 'utf8');
  try { await run(filePath); } finally { await rm(directory, { recursive: true, force: true }); }
}

test('CSV parser supports BOM, quoted commas, escaped quotes, and newlines in fields', async () => {
  await withCsv('\uFEFFdate,description,amount\r\n2026-01-01,"Cafe, Central",25.50\r\n2026-01-02,"Line one\nLine ""two""",30\r\n', async (filePath) => {
    const rows = [];
    for await (const row of parseCsvRows(filePath)) rows.push(row);
    assert.deepEqual(rows, [
      ['date', 'description', 'amount'],
      ['2026-01-01', 'Cafe, Central', '25.50'],
      ['2026-01-02', 'Line one\nLine "two"', '30'],
    ]);
    const result = await previewCsv(filePath);
    assert.equal(result.rowCount, 2);
    assert.equal(result.sample[0][1], 'Cafe, Central');
  });
});

test('CSV parser rejects unclosed quotes and binary NUL bytes', async () => {
  await withCsv('date,description\n2026-01-01,"unfinished', async (filePath) => {
    await assert.rejects(async () => { for await (const _row of parseCsvRows(filePath)) { /* consume */ } }, CsvParseError);
  });
  await withCsv('date,description\n\0binary,row\n', async (filePath) => {
    await assert.rejects(async () => { for await (const _row of parseCsvRows(filePath)) { /* consume */ } }, /binary data/);
  });
});

test('CSV parser rejects delimiter-heavy rows before allocating unbounded column arrays', async () => {
  await withCsv(`${'x,'.repeat(205)}last\n`, async (filePath) => {
    await assert.rejects(async () => { for await (const _row of parseCsvRows(filePath)) { /* consume */ } }, /row exceeds the 200 column limit/);
  });
});

test('CSV parser rejects oversized fields and reports the row', async () => {
  await withCsv(`date,description\n2026-01-01,${'x'.repeat(16_385)}\n`, async (filePath) => {
    await assert.rejects(async () => { for await (const _row of parseCsvRows(filePath)) { /* consume */ } }, (error) => error instanceof CsvParseError && error.rowNumber === 2 && /character limit/.test(error.message));
  });
});

test('CSV preview stops as soon as the configured streaming row limit is exceeded', async () => {
  await withCsv('date,description,amount\n2026-01-01,Cafe,10\n2026-01-02,Market,20\n2026-01-03,Transit,5\n', async (filePath) => {
    await assert.rejects(
      previewCsv(filePath, 6, 1),
      (error) => error instanceof CsvParseError
        && error.code === 'ROW_LIMIT'
        && error.rowNumber === 3
        && /more than 1 data rows/.test(error.message),
    );
  });
});
