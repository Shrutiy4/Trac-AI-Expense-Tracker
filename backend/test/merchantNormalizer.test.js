import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMerchant } from '../src/services/merchantNormalizer.js';

test('bank transfer and receipt descriptions normalize to a shared known merchant', () => {
  const receipt = normalizeMerchant('SWIGGY LTD*ORDER123');
  const bank = normalizeMerchant('UPI-SWIGGY-ORDER123');
  assert.equal(receipt.canonicalName, 'Swiggy');
  assert.equal(bank.canonicalName, 'Swiggy');
  assert.equal(receipt.normalizedKey, bank.normalizedKey);
});

test('normalizer removes transaction numbers but keeps unknown merchant identity', () => {
  const result = normalizeMerchant('POS-LOCAL CAFE 83920184');
  assert.equal(result.canonicalName, 'Local Cafe');
});

test('blank or identifier-only descriptions remain safely empty', () => {
  assert.deepEqual(normalizeMerchant(''), { canonicalName: '', normalizedKey: '' });
  assert.deepEqual(normalizeMerchant('UPI ORDER12345678'), { canonicalName: '', normalizedKey: '' });
});

test('normalization does not collapse different known merchants', () => {
  assert.notEqual(normalizeMerchant('SWIGGY').normalizedKey, normalizeMerchant('ZOMATO').normalizedKey);
  assert.equal(normalizeMerchant('AMZN MKTP order 19391823').canonicalName, 'Amazon');
});
