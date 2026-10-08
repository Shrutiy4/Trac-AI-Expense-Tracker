import test from 'node:test';
import assert from 'node:assert/strict';
import { CsvParseError } from '../src/services/csvParser.js';
import { CsvImportInputError, csvImportFailureMessage } from '../src/utils/csvImportErrors.js';

test('CSV worker exposes only explicitly classified input errors to the importing user', () => {
  assert.equal(csvImportFailureMessage(new CsvImportInputError('Choose a valid date column.')), 'Choose a valid date column.');
  assert.equal(csvImportFailureMessage(new CsvParseError('File contains binary data, not CSV text.', 2)), 'File contains binary data, not CSV text.');
  assert.equal(csvImportFailureMessage(new Error('CSV failed at C:\\private\\uploads\\statement.csv')), 'Import could not be completed because a required data dependency failed.');
  assert.equal(csvImportFailureMessage(new Error('MongoDB unavailable'), true), 'A temporary database issue interrupted this import; another attempt is scheduled.');
});

test('CSV worker bounds user-facing parser errors', () => {
  const message = 'x'.repeat(500);
  assert.equal(csvImportFailureMessage(new CsvImportInputError(message)).length, 300);
});
