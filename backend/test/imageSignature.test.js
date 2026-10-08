import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSupportedImageSignature } from '../src/utils/imageSignature.js';

test('image signature validation accepts supported JPEG, PNG, and WebP headers', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, ...Array(9).fill(0)]);
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
  const webp = Buffer.from('RIFF1234WEBP');
  assert.equal(hasSupportedImageSignature('image/jpeg', jpeg), true);
  assert.equal(hasSupportedImageSignature('image/png', png), true);
  assert.equal(hasSupportedImageSignature('image/webp', webp), true);
});

test('image signature validation rejects MIME spoofing, unknown formats, and truncated headers', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, ...Array(9).fill(0)]);
  assert.equal(hasSupportedImageSignature('image/png', jpeg), false);
  assert.equal(hasSupportedImageSignature('application/pdf', jpeg), false);
  assert.equal(hasSupportedImageSignature('image/webp', Buffer.from('RIFF1234NOPE')), false);
  assert.equal(hasSupportedImageSignature('image/jpeg', jpeg.subarray(0, 3)), false);
  assert.equal(hasSupportedImageSignature('image/png', new Uint8Array(12)), false);
});
