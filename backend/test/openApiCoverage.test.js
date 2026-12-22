import test from 'node:test';
import assert from 'node:assert/strict';
import { openApiSpec } from '../src/docs/openapi.js';

test('OpenAPI spec documents every current product route family and the SSE endpoints', () => {
  const paths = Object.keys(openApiSpec.paths);
  for (const path of [
    '/api/auth/signup', '/api/auth/login', '/api/auth/refresh', '/api/auth/logout',
    '/api/expenses', '/api/expenses/{id}', '/api/expenses/{id}/review', '/api/income', '/api/income/{id}',
    '/api/goals', '/api/goals/{id}', '/api/meta/categories', '/api/meta/groups',
    '/api/imports/csv', '/api/imports/csv/preview', '/api/imports/csv/import', '/api/imports/csv/{id}/events',
    '/api/ocr', '/api/ocr/upload', '/api/ocr/{id}/events', '/api/dashboard/summary',
    '/api/analytics/annual-cash-flow', '/api/analytics/consumption', '/api/ai/suggestions', '/api/user/profile',
    '/api/user/budget', '/api/user/settings/theme', '/api/user/settings/notifications',
    '/api/user/settings/time-zone', '/api/user/settings/currency', '/api/user/change-password',
    '/api/user/verify-password', '/api/user/delete', '/api/docs', '/api/docs/openapi.json',
    '/api/analytics/category-this-year', '/api/analytics/daily-this-month', '/api/analytics/monthly-this-year',
    '/api/dashboard/attention', '/api/dashboard/category-breakdown', '/api/income/{id}/review',
    '/api/goals/{id}/complete', '/api/goals/{id}/contributions', '/api/meta/categories/manage',
    '/api/meta/categories/{id}', '/api/meta/groups/{name}', '/health/live', '/health/ready',
  ]) assert.ok(paths.includes(path), `missing documented path ${path}`);
  assert.equal(openApiSpec.openapi, '3.1.0');
  assert.equal(openApiSpec.paths['/api/ocr/{id}/events'].get.responses['200'].content['text/event-stream'] !== undefined, true);
});
