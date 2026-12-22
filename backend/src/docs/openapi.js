const success = (description = 'Successful response') => ({ description });
const error = (description = 'Request failed') => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Message' } } } });
const jsonBody = (schema = { type: 'object', additionalProperties: true }) => ({ required: true, content: { 'application/json': { schema } } });
const secure = (summary, responses = {}) => ({ summary, tags: [], security: [{ bearerAuth: [] }], responses: { 200: success(), 400: error('Invalid request'), 401: error('Authentication required'), 404: error('Resource not found'), 500: error(), ...responses } });
const publicOp = (summary, responses = {}) => ({ summary, security: [], responses: { 200: success(), 400: error('Invalid request'), 429: error('Rate limit reached'), ...responses } });
const pathId = [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }];
const bodyOp = (method, summary, schema, responses = {}) => [method, { ...secure(summary, responses), requestBody: jsonBody(schema) }];
const uploadBody = (fileField, extra = {}) => ({ required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: [fileField, ...Object.keys(extra)], properties: { [fileField]: { type: 'string', format: 'binary' }, ...extra } } } } });

const paths = {
  '/api/auth/signup': { post: { ...publicOp('Register a user', { 201: success('Account created'), 409: error('Account already exists') }), requestBody: jsonBody({ $ref: '#/components/schemas/Credentials' }) } },
  '/api/auth/login': { post: { ...publicOp('Create a session', { 200: success('Access token and refresh cookie issued'), 401: error('Invalid credentials') }), requestBody: jsonBody({ $ref: '#/components/schemas/Credentials' }) } },
  '/api/auth/refresh': { post: publicOp('Rotate the refresh session', { 401: error('Session is invalid or expired') }) },
  '/api/auth/logout': { post: publicOp('Revoke the refresh session', { 204: success('Session revoked') }) },
  '/api/expenses': { get: { ...secure('List expenses with cursor pagination'), parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', maximum: 100 } }, { name: 'cursor', in: 'query', schema: { type: 'string' } }, { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } }, { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } }, { name: 'search', in: 'query', schema: { type: 'string', maxLength: 100 } }, { name: 'category', in: 'query', schema: { type: 'string' } }, { name: 'ingestionSource', in: 'query', schema: { type: 'string' } }] }, post: { ...secure('Create an idempotent expense', { 201: success('Expense created'), 409: error('Idempotency conflict') }), parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }], requestBody: jsonBody({ $ref: '#/components/schemas/ExpenseInput' }) } },
  '/api/expenses/groups': { get: secure('List expense groups'), post: bodyOp('post', 'Create an expense group', { type: 'object', additionalProperties: true })[1] },
  '/api/expenses/{id}': { get: { ...secure('Read an expense'), parameters: pathId }, put: { ...secure('Update an expense'), parameters: pathId, requestBody: jsonBody({ $ref: '#/components/schemas/ExpenseInput' }) }, delete: { ...secure('Delete an expense'), parameters: pathId, responses: { 204: success('Expense deleted'), 404: error('Expense not found') } } },
  '/api/expenses/{id}/review': { patch: { ...secure('Mark an expense reviewed'), parameters: pathId } },
  '/api/income': { get: secure('List income with cursor pagination'), post: bodyOp('post', 'Create income', { $ref: '#/components/schemas/IncomeInput' }, { 201: success('Income created'), 409: error('Idempotency conflict') })[1] },
  '/api/income/{id}': { get: { ...secure('Read income'), parameters: pathId }, patch: { ...secure('Update income'), parameters: pathId, requestBody: jsonBody({ $ref: '#/components/schemas/IncomeInput' }) }, delete: { ...secure('Delete income'), parameters: pathId, responses: { 204: success('Income deleted') } } },
  '/api/income/{id}/review': { patch: { ...secure('Mark income reviewed'), parameters: pathId } },
  '/api/goals': { get: secure('List goals'), post: bodyOp('post', 'Create a goal', { $ref: '#/components/schemas/GoalInput' }, { 201: success('Goal created') })[1] },
  '/api/goals/{id}': { patch: { ...secure('Update a goal'), parameters: pathId, requestBody: jsonBody({ $ref: '#/components/schemas/GoalInput' }) }, delete: { ...secure('Delete a goal'), parameters: pathId, responses: { 204: success('Goal deleted') } } },
  '/api/goals/{id}/complete': { patch: { ...secure('Mark a goal complete'), parameters: pathId } },
  '/api/goals/{id}/contributions': { post: { ...secure('Add a goal contribution'), parameters: pathId, requestBody: jsonBody({ type: 'object', properties: { amount: { type: 'number', exclusiveMinimum: 0 } }, required: ['amount'] }), responses: { 200: success('Contribution applied'), 409: error('Goal balance changed') } } },
  '/api/meta/categories': { get: secure('List available categories'), post: bodyOp('post', 'Create a category', { type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 80 } } })[1] },
  '/api/meta/categories/manage': { get: secure('List user-managed categories') },
  '/api/meta/categories/{id}': { delete: { ...secure('Delete a category'), parameters: pathId, responses: { 204: success('Category deleted'), 409: error('Category is still in use') } } },
  '/api/meta/groups': { get: secure('List groups'), post: bodyOp('post', 'Create a group', { type: 'object', additionalProperties: true })[1] },
  '/api/meta/groups/{name}': { delete: { ...secure('Delete a group'), parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }] } },
  '/api/imports/csv': { get: secure('List recent CSV import jobs') },
  '/api/imports/csv/preview': { post: { ...secure('Preview CSV columns and sample rows', { 200: success('Preview created'), 413: error('File or row limit exceeded') }), requestBody: uploadBody('file') } },
  '/api/imports/csv/import': { post: { ...secure('Queue a CSV import', { 202: success('CSV queued'), 413: error('File or row limit exceeded') }), requestBody: uploadBody('file', { mapping: { type: 'string', description: 'JSON column mapping returned by preview.' } }) } },
  '/api/imports/csv/{id}': { get: { ...secure('Read an owned CSV import job'), parameters: pathId } },
  '/api/imports/csv/{id}/events': { get: {
    ...secure('Subscribe to owned CSV import status using Server-Sent Events', {
      200: { description: 'SSE status events until terminal state', content: { 'text/event-stream': { schema: { type: 'string' } } } },
    }),
    parameters: pathId,
  } },
  '/api/ocr': { get: secure('List receipts with cursor pagination') },
  '/api/ocr/upload': { post: { ...secure('Upload a receipt and queue OCR', { 202: success('Receipt queued'), 413: error('Image exceeds size limit') }), requestBody: uploadBody('document') } },
  '/api/ocr/{id}': { get: { ...secure('Read an owned receipt'), parameters: pathId }, delete: { ...secure('Delete an owned receipt image and record'), parameters: pathId, responses: { 204: success('Receipt deleted'), 409: error('Receipt is currently processing') } } },
  '/api/ocr/{id}/events': { get: {
    ...secure('Subscribe to owned receipt OCR status using Server-Sent Events', {
      200: { description: 'SSE status events until terminal state', content: { 'text/event-stream': { schema: { type: 'string' } } } },
    }),
    parameters: pathId,
  } },
  '/api/ocr/{id}/retry': { post: { ...secure('Retry failed receipt OCR', { 202: success('OCR retry queued') }), parameters: pathId } },
  '/api/ocr/{id}/confirm': { post: { ...secure('Confirm reviewed receipt fields as an expense', { 201: success('Expense created'), 409: error('Receipt or duplicate conflict') }), parameters: pathId, requestBody: jsonBody({ $ref: '#/components/schemas/ExpenseInput' }) } },
  '/api/dashboard/summary': { get: secure('Read dashboard totals, budgets, goals, and recent activity') },
  '/api/dashboard/category-breakdown': { get: secure('Read current-month spending by category') },
  '/api/dashboard/attention': { get: secure('Read owner-scoped items needing attention') },
  '/api/notifications': { get: secure('Read recent spending notifications') },
  '/api/notifications/{id}/read': { patch: { ...secure('Mark an owned notification read'), parameters: pathId } },
  '/api/analytics/annual-cash-flow': { get: secure('Read annual income and expense totals', { 400: error('Invalid year') }) },
  '/api/analytics/consumption': { get: { ...secure('Read evidence-backed spending patterns for the authenticated user', { 400: error('Invalid period, date, currency, or threshold'), 500: error('Consumption analytics unavailable') }), parameters: [
    { name: 'period', in: 'query', schema: { type: 'string', enum: ['month_to_date', 'last_3_months', 'last_6_months', 'custom'], default: 'last_6_months' } },
    { name: 'from', in: 'query', description: 'Required with period=custom.', schema: { type: 'string', format: 'date' } },
    { name: 'to', in: 'query', description: 'Required with period=custom.', schema: { type: 'string', format: 'date' } },
    { name: 'currency', in: 'query', description: 'Defaults to the authenticated user’s preferred currency. Values are never converted or mixed.', schema: { type: 'string', default: 'INR' } },
    { name: 'smallSpendThreshold', in: 'query', description: 'Positive threshold in the selected currency; defaults to 200.', schema: { type: 'number', exclusiveMinimum: 0, maximum: 1000000, default: 200 } },
  ] } },
  '/api/analytics/transaction-totals': { get: secure('Read filtered transaction totals by currency') },
  '/api/analytics/category-comparison': { get: secure('Compare category spending across years') },
  '/api/analytics/category-this-year': { get: secure('Read annual category totals') },
  '/api/analytics/daily-this-month': { get: secure('Read daily spending for a selected month') },
  '/api/analytics/monthly-this-year': { get: secure('Read monthly spending for a selected year') },
  '/api/ai/suggestions': { post: { ...secure('Answer a supported personal-finance question using backend facts', { 200: success('AI explanation and verified facts'), 422: error('Question is unsupported') }), requestBody: jsonBody({ type: 'object', required: ['question'], properties: { question: { type: 'string', maxLength: 500 } } }) } },
  '/api/user/profile': { get: secure('Read profile'), put: bodyOp('put', 'Update profile', { type: 'object', additionalProperties: true })[1] },
  '/api/user/budget': { get: secure('Read weekly and monthly budgets'), put: bodyOp('put', 'Update weekly and monthly budgets', { type: 'object', additionalProperties: true })[1] },
  '/api/user/settings/currency': { get: secure('Read preferred currency'), put: bodyOp('put', 'Update preferred currency', { type: 'object', additionalProperties: true })[1] },
  '/api/user/settings/theme': { put: bodyOp('put', 'Update interface theme', { type: 'object', additionalProperties: true })[1] },
  '/api/user/settings/notifications': { put: bodyOp('put', 'Update notification preference', { type: 'object', additionalProperties: true })[1] },
  '/api/user/settings/time-zone': { put: bodyOp('put', 'Update reporting time zone', { type: 'object', additionalProperties: true })[1] },
  '/api/user/change-password': { put: bodyOp('put', 'Change account password', { type: 'object', additionalProperties: true })[1] },
  '/api/user/verify-password': { post: bodyOp('post', 'Verify current password', { type: 'object', additionalProperties: true })[1] },
  '/api/user/delete': { delete: secure('Request account deletion', { 202: success('Deletion requested') }) },
  '/health/live': { get: publicOp('Check process liveness') },
  '/health/ready': { get: publicOp('Check MongoDB and worker readiness', { 503: error('Dependencies not ready') }) },
  '/api/docs': { get: publicOp('Read this OpenAPI specification') },
  '/api/docs/openapi.json': { get: publicOp('Download this OpenAPI specification') },
};

const routeTags = [
  ['/api/auth', 'Authentication'], ['/api/expenses', 'Expenses'], ['/api/income', 'Income'], ['/api/goals', 'Goals'],
  ['/api/meta', 'Categories'], ['/api/imports/csv', 'CSV Imports'], ['/api/ocr', 'Receipts'], ['/api/dashboard', 'Dashboard'],
  ['/api/analytics', 'Analytics'], ['/api/ai', 'AI'], ['/api/user', 'Profile'], ['/health/', 'Health'], ['/api/docs', 'Health'],
];
for (const [path, item] of Object.entries(paths)) {
  const tag = routeTags.find(([prefix]) => path.startsWith(prefix))?.[1] || 'Health';
  for (const operation of Object.values(item)) operation.tags = [tag];
}

export const openApiSpec = {
  openapi: '3.1.0',
  info: { title: 'Trac Personal Finance API', version: '1.0.0', description: 'Authenticated API for expenses, income, goals, analytics, imports, receipts, and AI explanations.' },
  servers: [{ url: '/', description: 'Current deployment' }],
  tags: ['Authentication', 'Expenses', 'Income', 'Goals', 'Categories', 'CSV Imports', 'Receipts', 'Dashboard', 'Analytics', 'AI', 'Profile', 'Health'].map((name) => ({ name })),
  paths,
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Message: { type: 'object', properties: { message: { type: 'string' } } },
      Credentials: { type: 'object', required: ['email', 'password'], properties: { email: { type: 'string', format: 'email' }, password: { type: 'string', minLength: 8 } } },
      ExpenseInput: { type: 'object', required: ['title', 'amount'], properties: { title: { type: 'string', maxLength: 120 }, amount: { type: 'number', exclusiveMinimum: 0 }, category: { type: 'string' }, merchant: { type: 'string' }, date: { type: 'string', format: 'date-time' }, notes: { type: 'string', maxLength: 500 } } },
      IncomeInput: { type: 'object', required: ['title', 'amount'], properties: { title: { type: 'string', maxLength: 120 }, amount: { type: 'number', exclusiveMinimum: 0 }, source: { type: 'string' }, category: { type: 'string' }, date: { type: 'string', format: 'date-time' }, notes: { type: 'string', maxLength: 500 } } },
      GoalInput: { type: 'object', required: ['title', 'targetAmount'], properties: { title: { type: 'string' }, targetAmount: { type: 'number', exclusiveMinimum: 0 }, deadline: { type: 'string', format: 'date' }, currency: { type: 'string' } } },
    },
  },
};
