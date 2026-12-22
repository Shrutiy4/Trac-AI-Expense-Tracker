import { readFileSync } from 'node:fs';
import { normalizeReceiptPrediction } from '../src/services/receiptOcr.js';

// Input is a JSON array of { expected, prediction }; use independently labeled receipts.
const file = process.argv[2];
if (!file) {
  process.stderr.write('Usage: node backend/scripts/evaluate-receipt-fields.js <labeled-pairs.json>\n');
  process.exit(1);
}
const pairs = JSON.parse(readFileSync(file, 'utf8'));
if (!Array.isArray(pairs) || !pairs.length) throw new Error('Provide a nonempty array of labeled pairs.');
const fields = ['merchant', 'amount', 'date', 'currency', 'category'];
const counts = Object.fromEntries(fields.map((field) => [field, { correct: 0, total: 0 }]));
const normalized = (field, value) => {
  if (value === null || value === undefined || value === '') return null;
  if (field === 'amount') return Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) : null;
  if (field === 'date') {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
  }
  return String(value).normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
};
let complete = 0;
for (const pair of pairs) {
  if (!pair.expected || !pair.prediction) throw new Error('Each pair requires expected and prediction.');
  const actual = normalizeReceiptPrediction(pair.prediction, pair.fallbackCurrency || 'INR');
  let allCorrect = true;
  for (const field of fields) {
    if (!(field in pair.expected)) { allCorrect = false; continue; }
    const expected = normalized(field, pair.expected[field]);
    const received = normalized(field, actual[field]);
    counts[field].total++;
    if (expected !== null && expected === received) counts[field].correct++;
    else allCorrect = false;
  }
  if (allCorrect) complete++;
}
console.log(JSON.stringify({
  receipts: pairs.length,
  fields: Object.fromEntries(fields.map((field) => [field, {
    ...counts[field], accuracy: counts[field].total ? counts[field].correct / counts[field].total : null,
  }])),
  allFieldsCorrect: complete,
  allFieldsAccuracy: complete / pairs.length,
  note: 'Exact normalized field match. Missing expected fields are excluded from field denominators. Provider calls are not made.',
}, null, 2));
