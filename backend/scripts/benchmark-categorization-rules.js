import { readFileSync } from 'node:fs';
import { classifyTransactionCategory } from '../src/services/categoryClassifier.js';

const records = JSON.parse(readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify(records.map((record) => classifyTransactionCategory(record.description))));
