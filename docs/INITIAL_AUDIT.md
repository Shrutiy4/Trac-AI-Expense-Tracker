# Initial audit of the uploaded Trac application

This records the original archive before implementation changes. `CURRENT` below is the archive behavior, not the result now in the working tree.

| Feature | Current status in uploaded archive | Frontend files | Backend files | DB model | Current flow | Problems found | Required change |
| --- | --- | --- | --- | --- | --- | --- | --- |
| React and routes | Vite React app with nested Navbar route; no route-level auth guard | `frontend/src/App.jsx`, `components/Navbar.jsx`, `main.jsx` | — | — | Browser route mounts a page | No central protected route; many pages check local storage separately; absolute upload route is nested | Add shared route session restoration and real feature navigation |
| Axios | Axios instance reads a localStorage JWT; several pages also import raw Axios or duplicate auth headers | `frontend/src/lib/axios.js`, AddExpense, EditExpense, Settings | — | — | component → Axios → `/api` | inconsistent API usage; global 401 handler redirects even for bad login credentials; no refresh | Centralize API usage, rotate sessions, avoid redirect for login errors |
| Dashboard | Expense totals, budgets, charts and recent items | `pages/Dashboard.jsx` | dashboard routes/controller | Expense, User | React calls summary/category APIs; controller often loaded Expense documents and reduced them | historical data read into Node; no income/goals | Mongo aggregation, add income/net savings/goals |
| Expenses | Add/list/detail/edit/delete | `pages/Expenses.jsx`, `AddExpense.jsx`, `ExpenseDetails.jsx`, `EditExpense.jsx` | `routes/expenseRoutes.js`, `controllers/expenseController.js` | Expense | React → Axios → auth route → Expense query/update | list fetched all expenses; update mass-assigned request body; some errors did not send a response; no idempotency; inconsistent ownership query | owner filter in DB query, whitelist, input validation, cursor pagination, fingerprint/idempotency |
| Authentication/profile | Signup/login and settings | Login, Signup, Settings | `authRoutes.js`, `authController.js`, auth middleware, settings controller | User | bcrypt hash/compare → JWT → local storage → Bearer middleware | seven-day token, no refresh/logout revocation, no unique identity indexes, weak route validation | short access + rotated refresh, secure cookies, account-scoped indexes, validation/rate limits |
| Categories | Built-in labels plus user-defined Category collection | AddExpense and edit form load `/meta/categories` | `metaRoutes.js`, `metaController.js` | Category, Expense | owner categories + labels in Expense | old global unique name index; GET category endpoint deleted unused custom categories; expense labels were not checked against owner categories | safe per-user `nameKey`, management UI, prevent destructive cleanup, owner validation |
| Groups | Existing trip/work/family grouping feature | AddExpense/EditExpense forms | meta controller and expense controller group routes | Group, Expense | group label copied on an Expense | Group is distinct context, but `user` vs `createdBy` usage diverged; global unique name index; list handlers deleted unused groups | preserve only as separate context, align owner fields, never delete expenses when removing a group |
| Income | Not implemented | — | — | — | — | no separate inflow history or savings calculation | Add Income model/endpoints/UI and analytics |
| Goals | Not implemented | — | — | — | — | no durable goal progress/deadline state | Add Goal model, server calculations, CRUD and UI |
| CSV | Not implemented (only a requested feature) | — | — | — | — | no upload/preview/import endpoint | streaming parser, preview/mapping, batch writes, row feedback, duplicates |
| Receipt/OCR | Synchronous receipt upload to Mindee, then client local-storage prefill | UploadBill, AddExpense | `ocrRoutes.js`, `ocrController.js` | no Receipt model | `multipart/form-data` → memory Multer → external Mindee request in the HTTP call → raw prediction → React | OCR route had no auth, Multer had no size limit/type guard, no durable upload reference/status/retry/review, slow API blocked browser | protected limited upload, durable Receipt state, background worker, review/confirm UI |
| AI | `/ai/suggestions` accepted an array of Expense objects from React and embedded the array in a prompt | SmartInsights, InsightsPanel | ai route/controller | no AI model | React loaded expense list → posted those objects to OpenRouter/Mistral | frontend selected data, unnecessary whole list transfer, no deterministic answers, prompt untrusted-data boundary unclear | backend-authenticated controlled facts, tool/data minimization, deterministic calculations |
| Analytics | Charts and route handlers | SmartInsights and Recharts components | analytics controller/routes | Expense | yearly/category charts | year/month handlers read all historical expenses into Node and reduced them | Mongo aggregation + date/user/currency filters |
| Mongoose schemas/indexes | User, Expense, Category, Group | — | `models/*.js` | MongoDB collections | Mongoose model queries | Expense no explicit currency, incomplete query indexes, inconsistent Group ownership, no idempotency/index strategy | indices derived from queries; explicit currencies; scoped uniqueness/migrations |
| Authorization | JWT middleware looked up user and attached ID | localStorage token | `middleware/authMiddleware.js` | User | verify Bearer token → DB user lookup | route-level consistency varied; some data was fetched by ID then owner-checked later | query by `{_id,user}` and return indistinguishable not-found |
| Validation/errors | Mix of controller checks and Mongoose validation | forms | `middleware/errorHandler.js` empty/unwired | all models | route catches varied | malformed input and async Express 4 errors could hang/unhandled; body cap not configured | allowlisted validators, typed JSON errors, request limits |
| File handling | Multer default memory storage for receipt | UploadBill | OCR route | no Receipt | file buffer forwarded directly to Mindee | no size limit; MIME not verified; no storage lifecycle | bounded temporary/local storage with signature check; move to object storage at scale |
| Infrastructure | No production worker/queue/cache/observability/deploy pipeline found | — | `server.js`, db config | MongoDB | connectDB then listen | DB connect failure was logged/swallowed so API could start without DB; no health/readiness, request IDs or limits | fail-fast DB startup, health, structured logs, bounded rates; add distributed services only when needed |
| Tests | No meaningful domain/integration/security suite in archive | — | package scripts | — | — | no regression proof for money calculations or ingestion | unit coverage now; integration/security suites and frontend runtime QA still required |

## Uploaded-project shape

```text
Vite React app
  App.jsx → Navbar/Outlet → feature pages
  Axios → Express JSON API
       ↓
Express routes → JWT middleware → controllers
       ↓
Mongoose models → MongoDB
       ├─ Expense
       ├─ Category
       ├─ Group
       └─ User

UploadBill → /api/ocr/upload → memory Multer → Mindee synchronously
SmartInsights → /api/expenses (all) → React → /api/ai/suggestions → OpenRouter/Mistral
```

The archive itself did not establish any live bank connection, SMS ingestion, Redis queue, or CSV import.
