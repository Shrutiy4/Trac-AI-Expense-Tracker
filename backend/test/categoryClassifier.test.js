import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyTransactionCategory } from '../src/services/categoryClassifier.js';

test('shared transaction classifier recognizes common expense signals', () => {
  assert.equal(classifyTransactionCategory('UPI-SWIGGY-ORDER123'), 'Food');
  assert.equal(classifyTransactionCategory('Indian Oil petrol station'), 'Transport');
  assert.equal(classifyTransactionCategory('City Pharmacy'), 'Healthcare');
  assert.equal(classifyTransactionCategory('Broadband internet bill'), 'Utilities');
  assert.equal(classifyTransactionCategory('University course fee'), 'Education');
  assert.equal(classifyTransactionCategory('Monthly EMI repayment'), 'EMI');
});

test('classifier handles unknown descriptions conservatively and combines OCR fields', () => {
  assert.equal(classifyTransactionCategory('unrecognized local merchant'), 'Other');
  assert.equal(classifyTransactionCategory('Local shop', 'movie ticket'), 'Entertainment');
});

test('classifier bounds text inspected from untrusted source descriptions', () => {
  assert.equal(classifyTransactionCategory('x'.repeat(800), 'Swiggy'), 'Other');
});
