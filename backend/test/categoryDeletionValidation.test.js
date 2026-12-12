import test from 'node:test';
import assert from 'node:assert/strict';
import Category from '../src/models/Category.js';
import { deleteCategory } from '../src/controllers/metaController.js';

test('malformed category IDs return not found without querying MongoDB', async () => {
  const originalFindOne = Category.findOne;
  Category.findOne = () => { throw new Error('The database must not be queried for an invalid ID.'); };
  const response = {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  try {
    await deleteCategory({ params: { id: 'not-an-object-id' }, user: { id: '507f1f77bcf86cd799439011' } }, response);
    assert.equal(response.statusCode, 404);
    assert.deepEqual(response.body, { error: 'Custom category not found.' });
  } finally {
    Category.findOne = originalFindOne;
  }
});
