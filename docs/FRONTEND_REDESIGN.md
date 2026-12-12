# Trac frontend redesign notes

This UI pass preserves the existing React/Vite application and its Express API. It changes the presentation and route entry points, not the financial storage or calculation model.

## Current frontend architecture observed

`frontend/src/App.jsx` lazy-loads the existing Dashboard, Expenses, Income, Goals, CSV import, receipt OCR, Categories, Analytics, AI insights, Settings, and expense detail/edit/create pages. `Navbar.jsx` is the authenticated layout and restores an HttpOnly refresh-cookie session through Axios before rendering its Outlet. Page modules call the existing `/api` routes using the shared Axios client. The backend already owns financial calculations and provides bounded/cursor-paginated list APIs; the redesign does not introduce client-generated financial records or sample account data.

## Module 1 — Visual foundation and public/authenticated entry

### What changed

- `frontend/tailwind.config.js` adds the `trac` DaisyUI theme with the requested charcoal surfaces, lime primary accent, income/expense colors, and calm neutral text.
- `frontend/src/index.css` defines shared background, typography, focus, selection, and panel/eyebrow utility styles.
- `frontend/src/pages/Landing.jsx` provides a public product-marketing route at `/`. Its dashboard illustration is decorative and contains no sample account balances or transactions.
- `/login` and `/register` are distinct polished account screens. `/signup` remains a compatibility route for existing links.
- `frontend/src/components/Navbar.jsx` keeps the existing session-restore flow and authenticated page Outlet, but adds grouped desktop navigation, a compact mobile bottom bar plus More menu, user identity, logout, and an expense/income create menu.
- The existing authenticated dashboard now lives at `/dashboard`; login and signup navigate there. Existing page API paths remain intact.
- `User.theme` defaults to `trac`, and the existing theme preference endpoint accepts `trac`. The Settings toggle still supports the existing light appearance. This is the only backend change in this module and is limited to persisting the new UI theme identifier.

### End-to-end entry flows

```text
Public visitor → GET / → React Router → Landing → register/login link
Register → POST /api/auth/signup → auth controller/session creation
         → access token in frontend memory + refresh cookie → /dashboard
Protected route → Navbar → POST /api/auth/refresh when needed
               → GET /api/user/profile + currency preference
               → grouped navigation + page Outlet
Logout → POST /api/auth/logout → clear access token/user state → /login
```

Landing page content calls no financial API and does not fabricate user data. The decorative overview is only a visual product preview; skeleton shapes intentionally stand in for values.

### Verification

- `npm run lint` passed.
- `npm test` passed (local date utility test).
- `vite build --configLoader runner` passed (2,319 modules transformed). The standard Vite config bundle and preview commands encounter this environment's path-access restriction; the runner config loader worked around that without source/config edits.
- Browser smoke checked the rendered public `/`, login, and `/register` pages and verified the separate layouts and registration fields. Authenticated route smoke and mobile visual QA remain outstanding.

## Module 2 — Unified Transactions workspace

### Existing behavior and limitation

The app previously exposed separate `Expenses` and `Income` pages. Each already used authenticated cursor APIs, but there was no shared list or consistent source/date grouping. Expense and income both retain separate database collections and CRUD pages because their validation and lifecycle differ.

### Implemented UI and API support

- `/transactions` is a new unified timeline. The sidebar's Transactions link now opens it; `/expenses` and `/income` remain available for existing edit/review workflows and deep links.
- The page requests at most 20 Expense rows and 20 Income rows per cursor page, only from the selected transaction type. It merges those bounded results by timestamp in React and groups the visible records by day, week, or month; each row shows its date and time in the saved reporting timezone.
- Search (title, merchant/canonical merchant, category, and income notes), category, date range, income/expense type, and ingestion source controls use query parameters on the existing authenticated `/api/expenses` and `/api/income` list endpoints. Supported ranges are today, yesterday, this/last week, this/last month, and custom dates.
- A custom range requires at least one bound and checks that `from <= to` before either the list APIs or aggregate totals are called. A one-sided range remains supported by the backend; an empty or reversed range shows inline guidance instead of silently loading all history.
- The standalone Expenses and Income management screens use the same date-bound validator; reversed ranges clear the visible rows and skip both list and income-total requests until corrected.
- Page totals are explicitly labeled as visible-page totals. They are not presented as complete filtered-period totals or account balances.
- Expense rows open the existing expense details/edit/review flow. Income rows open the existing Income management screen; no second CRUD implementation was added.
- The standalone Expenses and Income management pages abort their previous list request when a new filter/page request starts and on unmount. This prevents an older, slower response from replacing the newest result after rapid filter changes; aggregate totals already use their own cancellation signal.
- A small backend query addition makes `ingestionSource` a validated filter on both list routes. It uses the server's existing `INGESTION_SOURCES` allowlist; invalid values return 400. Search now includes canonical merchant fields. The client never assigns transaction provenance.
- Expense and Income declare `{ user, ingestionSource, date, _id }` indexes so source filtering and stable cursor ordering have an owner-first query path. `backend/scripts/migrate-ingestion-source-indexes.js` is the one-time production index migration.

### End-to-end flow

```text
Transactions page → search/type/category/source/date/group controls
→ Axios GET /api/expenses and/or /api/income (limit 20 + cursor)
→ auth middleware → owner-scoped controller validation/filter
→ source/date cursor compound index → bounded Mongo query
→ JSON page(s) → merge/sort/group the maximum 40 returned rows
→ visible-page currency totals and transaction rows
```

Independent collection cursors are kept separately. A page can contain up to 20 expenses plus 20 income records so advancing one source cannot skip the other source's records. Selecting only Expenses or Income makes only that one request. Sorting/grouping is limited to the returned page; historical totals remain backend aggregation work.

### Verification status

- Frontend lint and the local-date unit test passed after implementation.
- The owner-authorization integration suite previously passed against the local MongoDB test database. Its source filter assertions cover owner scoping and invalid source values.
- Production build now succeeds with `npm run build -- --configLoader runner` and `resolve.preserveSymlinks` for the Windows `node_modules` junction. The in-app browser cannot reach the workspace loopback dev server, and no local MongoDB server is listening for a full authenticated smoke test.
- The source-filter compound indexes must be migrated in an existing deployment; schema declarations alone do not guarantee the production database has them.

## Module 3 — Dashboard workspace

### Existing behavior and limitation

The existing dashboard already used owner-scoped backend summary and category aggregation endpoints and showed income, expenses, net savings, goal progress, budgets and merchant totals. It had a generic six-metric layout, a labeled pie chart, no cash-flow chart, and showed only recent expenses. It did not surface a financial-account balance, so the UI must not imply one from the transaction ledger.

### Implemented UI and API support

- The page retains its existing dashboard summary, category, budget, goal-progress and merchant data flows, while using the Trac theme's shared surfaces, clear metric hierarchy and responsive chart cards.
- The summary now includes up to six recent records merged from bounded queries of the five latest expenses and five latest income records. `mergeRecentTransactions` maps both schemas to a UI response shape and sorts the bounded set newest first; the existing `recent` response remains for compatibility.
- A donut chart shows current-month category totals returned by `/api/dashboard/category-breakdown`, with a center total, tooltip and category percentage list.
- A cash-flow chart reuses `/api/analytics/annual-cash-flow?year=…`, which aggregates monthly income and expenses in MongoDB; the browser receives 12 compact buckets rather than historical transactions.
- The header links to the existing expense and income flows. A Trac AI entry opens the existing `/insights` assistant route; it does not generate an invented insight preview.
- Existing weekly/monthly budget edit and remove actions, currency mismatch messaging and active goal links remain available.

### End-to-end flow

```text
Dashboard mount → Axios requests summary, category totals, budget, and current-year cash flow
→ authenticated Express routes → owner-scoped Mongoose queries / Mongo aggregation
→ bounded summary + category totals + 12 monthly buckets → React state
→ metric cards, charts, goal/budget cards, and mixed recent-activity rows
Budget action → existing PUT /api/user/budget → validated owner settings → updated card state
AI action → /insights → existing AI endpoints and verified financial-facts flow
```

### Verification

- Frontend lint and the local date unit test pass; production build succeeds with the Windows junction preservation setting.
- Backend unit tests cover recent-transaction merge ordering, bounded output, and fallback fields.
- The backend suite passes its non-Mongo tests; Mongo-backed tests are skipped when `MONGODB_TEST_URI` is unavailable. Authenticated dashboard runtime smoke remains pending because MongoDB is not running in this workspace.

## Module 4 — Goals workspace and atomic funding

### Existing behavior and limitation

The app already had owner-scoped, cursor-paginated goals, server-side progress and required-savings calculations, create/edit/delete/complete actions, and idempotent creation. The page exposed saved amount only in the general edit form, so there was no distinct add-funds action. Goal amounts represent a saved total and do not create ledger transactions.

### Implemented UI and API support

- Goal cards now use the Trac panel system and show saved, target, remaining, progress, deadline, and server-derived monthly/weekly savings pace.
- The page retains the In progress / Completed filters, create/edit/delete/complete actions, and cursor pagination; loading, empty, error, and retry states are explicit. Mark complete is single-flight, disables other completion controls while the authenticated status update is pending, and refreshes the owner-scoped page afterward.
- A dedicated Add funds dialog posts an amount plus the saved balance the user saw to `POST /api/goals/:id/contributions`.
- The API derives the owner from auth middleware, validates both amounts, and uses a conditional MongoDB update: it checks the expected saved balance, active status, owner, and remaining target amount as part of the write. One concurrent request can win; another with the same previous balance receives 409 and the page reloads. Repeating a timed-out request cannot add the amount twice because its expected balance is stale after a successful first write.
- Saved amount, completion status, remaining amount, and savings pace are serialized/calculated by the backend. The contribution flow updates the Goal's saved total; no contribution history or expense/income transaction is created.

### End-to-end flow

```text
Goal card → Add funds → amount form
→ Axios POST /api/goals/:id/contributions { amount, expectedSavedAmount }
→ authenticated goal router → owner-scoped controller validation
→ conditional MongoDB findOneAndUpdate with target bound + compare-and-swap
→ serialize goal with server-derived progress and savings pace
→ React reloads the current cursor page → updated goal card
```

Create and edit keep the existing form/API flow (`POST /api/goals` with `Idempotency-Key`; `PATCH /api/goals/:id`). The Create Goal form uses the authenticated user's preferred currency; existing goals keep their stored currency. Delete remains behind a confirmation dialog.

### Verification

- Goal calculation/contribution validation unit tests and the backend suite pass; the expanded Mongo lifecycle integration test covers owner scoping, concurrent funding, stale retries, and the target cap but is skipped in this workspace because `MONGODB_TEST_URI` is not configured.
- Frontend lint, unit tests, and production build pass. Authenticated browser verification still needs a MongoDB-backed environment.

## Module 5 — Analytics workspace

### Existing behavior and limitation

The analytics backend already exposed an authenticated annual cash-flow aggregation and a year-filtered category aggregation. The original React page displayed the data, but its chart used a loud unrelated palette, mixed net savings with the income/expense bars, placed labels over pie slices, and did not include the backend-provided savings rate. It also kept the previous report in state while loading a new year.

### Implemented UI

- The page retains the calendar-year selector and annual cash-flow request, and uses `/api/analytics/category-comparison?year=…` to retrieve current and prior-year category facts.
- Four metric cards show income, expenses, net savings, and server-calculated savings rate. A missing/zero-income rate displays `Not available`, not a fabricated percentage.
- The monthly cash-flow chart uses income and expense bars plus a net-savings line. Tooltips use the report currency; the view includes only the selected currency and does not convert historical amounts.
- The category donut uses a restrained Trac palette, backend-provided center total, hover details, and a scrollable category legend with amount, share, and change versus the prior year.
- Changing the selected year aborts the previous requests and clears the previous reports until the new responses arrive. Cash-flow totals and category comparisons now have independent loading/error states: one aggregation can remain visible if the other fails, and each failure has its own retry action. No old-year totals are presented as new-year values.

### End-to-end flow

```text
Year selector → React year state → Axios GET to annual cash-flow and category-comparison endpoints
→ auth middleware → controllers derive owner/currency and validate year
→ MongoDB aggregation groups by month and by year/category (no transaction history sent to React)
→ annualAnalytics builds 12 monthly buckets and deterministic totals/rate
→ categoryComparison builds current/prior category amounts, shares, and percentage changes
→ JSON response → React metric cards, cash-flow chart, and category donut/legend
```

The cash-flow chart reuses a bounded 12-bucket aggregation, and category totals are grouped in MongoDB. Backend services calculate category shares and year-over-year changes; React handles visualization, not financial totals. The chart’s net line shares the currency scale with the income/expense bars; it is intended as a trend cue, while exact monthly amounts remain available in the tooltip.

### Verification

- Frontend lint, unit test, and production build pass.
- `annualAnalytics.test.js` passes both deterministic 12-month bucket/total tests, including the zero-income savings-rate case. `categoryComparison.test.js` covers shares, percentage changes, new categories, and previous-only categories; owner-scope coverage is included in the Mongo-backed authorization suite.

## Module 6 — AI Assistant workspace

### Existing backend behavior retained

- `POST /api/ai/suggestions` remains the only assistant request; authentication and per-user rate limiting remain in place.
- The backend answers a narrow set of current/previous-month questions deterministically. Other supported personal questions use four allowlisted tools: monthly summary, category spending, goal progress, and top expenses. A shared tool-argument contract allows only bounded category/goal-title/horizon inputs; a goal-title phrase selects only matching active goals for the authenticated user, while user-controlled titles remain outside model context. Tool arguments cannot select a user or arbitrary database query, and the backend supplies the authenticated user ID.
- Financial figures remain backend-computed and render through `VerifiedFinancialFacts`. The model explains structured facts and its numeric claims are checked; unsupported personal/history requests fail closed. Provider timeout, bounded transient retries and usage logging remain unchanged.

### Implemented UI

- Replaced the former charts/random-tip-heavy Insights page with a dedicated, responsive assistant workspace. Dedicated Analytics remains the home for charts, avoiding duplicate reporting UI.
- Added four suggested questions that use the same real endpoint, a clear busy state, readable retry/errors for unsupported requests, and an explicit answer/facts separation.
- No sample financial answers or frontend-only data were introduced. Receipt/CSV text remains outside this prompt flow.

### End-to-end flow

```text
User submits typed/suggested question → React sends POST /api/ai/suggestions via shared Axios
→ auth + per-user rate limit → AI controller checks deterministic/unsupported cases
→ allowlisted model tool selection (or general education-only answer)
→ backend tool derives owner from JWT and runs financial facts/goal services
→ structured tool facts go to model for explanation → safety check and JSON response
→ React displays answer separately from backend-verified figures
```

### Interview notes

- Why use tools? They constrain personal data retrieval to named backend operations; the provider cannot issue MongoDB queries or choose another user's ID.
- Why deterministic answers? Exact totals do not need model latency/cost and should not depend on generated arithmetic.
- Main limitation: only the three documented tool domains are supported. Transaction search, recurring transactions and arbitrary historical periods are deliberately not advertised as supported by the assistant.
- Failure behavior: unauthorized requests return through auth handling; unsupported requests fail with a human-readable 422; provider/configuration failures show a safe message and keep Analytics available.

### Verification

- Frontend lint, unit test and production build pass after the page update.
- Backend AI safety/tool unit tests pass in the focused suite; provider behavior uses mocks. A live provider call and authenticated Mongo-backed browser walkthrough remain unavailable in this workspace.
- Authenticated UI/API browser testing remains pending because MongoDB is unavailable in this workspace.

## Next modules

1. Smoke-test every authenticated route in a MongoDB-backed browser environment, then address any verified defects.
2. Continue the remaining visual/accessibility pass, including Add/Edit Expense and responsive management screens.

## Module 7 — CSV import and receipt review

### Existing implementation retained

- CSV upload is authenticated and rate limited. The user previews a bounded sample, reviews suggested column mappings, chooses single signed-amount or debit/credit columns, selects the positive-amount direction and number format, and explicitly confirms. Automatic number parsing rejects ambiguous values rather than guessing; dot-decimal and comma-decimal modes handle the common grouping convention for that format. Confirmed imports are persisted as Mongo-backed jobs and processed by the existing worker in bounded batches. The page polls import history and shows row counts, exact duplicates, likely duplicate review flags, and bounded row-level errors.
- Receipt upload uses the existing authenticated, rate-limited image endpoint. A receipt document is persisted and the background worker uses Mindee through the existing adapter. The UI polls the receipt status, supports retry for failed OCR, and requires field review/confirmation before an Expense is created. Receipt history is cursor-paginated; deletion removes the stored image and receipt record, while a previously confirmed expense remains.
- No CSV/OCR backend routes or provider pipelines were reimplemented in this UI module.

### Implemented changes

- Both pages now use the shared Trac panel/heading treatment and clearly state upload limits and the asynchronous/review behavior.
- Receipt page explains the purpose of receipt records for cash purchases and reimbursement evidence. OCR results remain untrusted suggestions requiring explicit confirmation.
- Corrected OCR purchase-date rendering: date-only provider values remain the same calendar day rather than being converted through UTC into an adjacent day. Invalid date values render blank for user correction.

### End-to-end flows

```text
Import CSV → select file → FormData POST /api/imports/csv/preview
→ authenticated upload/rate limit/Multer → CSV parser sample + suggested columns
→ React mapping review → FormData POST /api/imports/csv/import
→ validated mapping + persisted job → CSV worker streams/normalizes/deduplicates in batches
→ Mongo expense/income writes + job result → GET import history polling → React result counts/errors

Upload receipt → FormData POST /api/ocr/upload
→ auth/rate limit/upload lease/Multer validation → Receipt(UPLOADED) + background worker
→ Mindee OCR adapter → normalized extracted fields + shared merchant/classification/duplicate services
→ Receipt(PROCESSED) → UI polls GET /api/ocr/:id and presents editable fields
→ user confirms POST /api/ocr/:id/confirm → owner-scoped/idempotent Expense write
→ React navigates to expense history
```

### Interview notes and limits

- Multer handles `multipart/form-data` and stages uploads; it is not permanent object storage. CSV processing owns/removes its staged file after job completion; receipt images remain on configured persistent local disk until receipt deletion.
- CSV preview avoids importing before the user confirms inferred mappings. During import, the server streams rows and writes bounded batches; this keeps memory bounded and makes failures reportable. Exact fingerprints make reimport after an interrupted batch safe, while likely cross-source matches are flagged instead of automatically merged.
- OCR is asynchronous so the HTTP upload does not wait for Mindee. The UI polls a small status/history response; failed provider calls can be retried under the bounded worker policy. The deployment currently uses Mongo-backed worker leases and local disk, not Redis/BullMQ/object storage.
- At multi-host scale, shared object storage and independently scaled workers are required. This project does not claim that its current local-disk worker deployment is multi-host ready.

### Verification

- Frontend lint and two date utility tests pass; production build succeeds with the workspace junction-compatible Vite command.
- Focused backend CSV/OCR suites: 23 passed, 4 Mongo integration tests skipped because `MONGODB_TEST_URI` is not configured. The skip means the live worker lifecycle and confirmation paths still require a Mongo-backed run.
- Browser visual checks of authenticated import and receipt flows remain pending because the in-app browser cannot reach this workspace's loopback server and no MongoDB instance is available here.

## Module 8 — Unified transaction creation

### Existing behavior and limitation

The unified, cursor-paginated Transactions page already merged expense and income history, but its create actions navigated to separate pages. Income supported notes; Expense had no notes field in its payload/model.

### Implemented

- Added a single `Add transaction` modal with Expense and Income tabs, using the existing `/api/expenses` and `/api/income` creation contracts. It includes amount, date, title/description, merchant or income source, category, and notes. Expense also accepts the existing payment method field.
- The modal loads the existing user-owned category options and does not create categories implicitly. Category management remains on the Categories page.
- Both creation requests use an `Idempotency-Key`, retained across a retry of the same payload. After a successful write, the page resets to its first cursor page and reloads from the APIs.
- Added bounded optional `Expense.notes` validation/model support to match the existing Income behavior; this is a real persisted field, not a frontend-only control.

### End-to-end flow

```text
Transactions → Add transaction → Expense/Income tab → client form validation
→ shared Axios POST /api/expenses or /api/income + idempotency key
→ auth middleware → controller whitelisting/validation/category owner check
→ server derives user and currency → normalized financial record + duplicate check
→ Mongo document create or idempotent replay → JSON response
→ modal closes and cursor state resets → existing list APIs reload the visible transaction page
```

### Verification and limits

- Expense notes have a focused unit test for trimming and the 500-character bound; existing manual expense normalization tests pass. Mongo-backed expense mutation integration was skipped because `MONGODB_TEST_URI` is unavailable.
- Frontend lint, both date tests, and production build pass after the final modal and management-screen changes.
- Add and edit remain separate lifecycle actions; the modal handles create only. A full authenticated browser walkthrough is still pending with the MongoDB limitation described above.

## Module 9 — Management screen consistency and expense notes

- Expenses, Income, Categories and Settings now use the shared Trac headings and panel surfaces. Existing list, category-management, profile, currency, theme, password and account lifecycle API calls remain connected.
- Removed the per-page duplicate toast renderer in Settings; the app shell already owns the global toast host.
- Expense notes now persist as an optional field with a 500-character backend bound, appear in Add/Edit and unified quick-add flows, are shown on expense details, and participate in expense text search. This closes the loop from form entry to retrieval instead of keeping notes only in the new modal.
- Corrected the legacy Edit Expense date control types: title is text and purchase date is a date input. Existing expense dates are formatted as calendar dates for the editor, and details render a readable date.

```text
Expense create/edit form → Axios POST/PUT /api/expenses + whitelisted fields
→ auth + owner-scoped controller → validate notes length and fields
→ Mongoose Expense record → list/detail/search query (owner scoped)
→ React expense list/detail renders the saved note and date
```

Frontend lint, date tests, and production build pass. Backend full suite at that point: 129 tests, 117 passed, 12 Mongo integration tests skipped without `MONGODB_TEST_URI`. The browser cannot connect to the local Vite server from this environment; Docker is unavailable, so Mongo-backed route and visual checks remain outstanding.

## Module 10 — Backend transaction totals

### Existing behavior and correction

The unified Transactions page calculated income, expense and net summary values in React from the currently loaded cursor page. This was incomplete (not the selected filter's total) and put financial arithmetic in the browser. The Income page also calculated its visible-page total locally.

### Implemented

- Added authenticated `GET /api/analytics/transaction-totals`, which aggregates Expense and Income separately in MongoDB using the selected type, user, currency, date, category, source, review and escaped search filters.
- The response combines only currency-grouped aggregates and calculates net on the backend. It never adds amounts across different currencies, and it does not send transaction history to React.
- Transactions requests totals separately from its bounded cursor pages. Income uses the same endpoint for its selected filters, including the income source. Filter changes clear prior totals while the new aggregate is loading.
- Added a pure totals combiner test and owner-isolation/source-filter assertions to the existing Mongo integration suite.

### End-to-end flow

```text
React filter change → Axios GET /api/analytics/transaction-totals with bounded filter values
→ auth middleware → validate type/source/category/search/date/review
→ owner-scoped Mongo aggregation on Expense and Income separately, grouped by currency
→ backend merges direction totals and computes net per currency
→ compact totals JSON → React renders metric cards beside independent cursor-paginated rows
```

The data flow remains modular: chart/list pages can request totals without loading transaction documents. For very large accounts, callers should keep a meaningful date window; indexes beginning with owner/date support the bounded aggregation. Cache is not added without workload evidence.

### Verification status

- Pure total tests verify currency isolation, cent rounding and type filtering.
- The Mongo authorization suite now asserts owner-scoped totals and an income-source filter, but it remains skipped locally without `MONGODB_TEST_URI`.
- Frontend lint, both date tests, and production build pass after this module. Backend full suite: 131 tests, 119 passed, 12 Mongo integration tests skipped without `MONGODB_TEST_URI`. The browser and Mongo-backed end-to-end checks remain unavailable in this workspace.

## Module 11 — Legacy OCR prefill reliability

The receipt feature's current path is asynchronous OCR followed by an in-page review and explicit confirmation. The manual expense page also retained an older `localStorage.ocrData` prefill hook, which could throw on malformed JSON and raced the categories request; a valid extracted category could consequently be treated as a missing custom category.

The compatibility hook now loads the authenticated user's category list before applying OCR prefill, matches category names case-insensitively, safely parses/consumes the legacy data, and formats the extracted calendar date through the shared receipt-date helper. Corrupt prefill data produces a human-readable toast instead of breaking the page. Category and group request failures also leave the form usable and explain the limitation. Receipt upload/review/confirmation endpoints are unchanged.

```text
Add Expense mount → fetch owner-scoped categories → safely read legacy OCR prefill
→ match category and normalize date → populate editable form → normal authenticated expense POST
```

Frontend lint and both date tests pass; production build succeeds (2,316 modules transformed). A browser walkthrough remains outstanding because the workspace browser cannot reach the local Vite server.

## Module 12 — AI top-expense tool

### Existing behavior and gap

The AI route already had deterministic monthly totals plus allowlisted backend tools for categories and goals, but it rejected requests for an individual's largest expenses. The requested “biggest expenses” assistant question therefore had no end-to-end implementation.

### Implemented flow

- Added `get_top_expenses`, an argument-free tool: the model cannot supply a user ID, filter, date range, or database query. The server derives the owner from authenticated middleware and defaults to the current UTC calendar month and preferred currency.
- MongoDB matches the owner, currency, and half-open month window, sorts by amount/date, and returns at most five projected rows. The existing `(user,currency,date)` index supports the owner/currency/month filter; the amount ordering is over the bounded matching month.
- The tool returns verified row labels and amounts to the React assistant's existing `VerifiedFinancialFacts` component. The controller sends the language model only currency, month, amount, and date for this tool; merchant/title/category text from CSV or OCR does not enter its context.
- Intent routing now sends “What are my biggest expenses this month?” through tool selection instead of misclassifying it as a deterministic monthly total. Unsupported historic periods and raw transaction searches still fail closed. Added the question to the assistant starters.

```text
Assistant question → authenticated POST /api/ai/suggestions
→ intent gate → Mistral requests get_top_expenses with no arguments
→ backend supplies authenticated owner to allowlisted tool
→ user/currency/month-scoped Mongo aggregation, sorted and limited to five
→ labels and verified facts returned to React; model receives only date/amount facts
→ qualitative explanation + verified Top expenses list in the assistant UI
```

The deterministic source of truth for the list is the Mongo aggregation. Mistral can explain the pattern but does not calculate or provide displayed amounts. This is a current-month feature; named historical periods and transaction search remain unsupported.

### Verification

- AI intent, controller, and safety evaluation tests pass, including the authenticated tool identity, top-five pipeline scope, intent routing, and proof that a malicious merchant description is omitted from the model context while remaining safely rendered as React text.
- Full backend suite passes: 133 tests, 121 passed, 12 Mongo-backed integration tests skipped without `MONGODB_TEST_URI`. Frontend lint, both date tests, and production build pass (2,316 modules transformed).
- Browser runtime verification remains unavailable because the in-app browser times out connecting to both localhost and the Vite network address.

## Module 13 — Exact category questions in AI

### Existing behavior and gap

The category tool returned only the five largest categories. A question such as “How much did I spend on food this month?” could therefore not be answered correctly when Food was outside the top five; it also risked being routed to the deterministic all-expenses total.

### Implemented

- `get_category_spending` now accepts an optional category label of 1–50 characters. The tool rejects all other arguments, including a user ID or query object; authenticated ownership remains server-derived.
- A requested category becomes an escaped, case-insensitive exact match in the owner/currency/month aggregation. Without a requested label, the existing five-category overview remains unchanged.
- Intent routing sends category-specific spend questions through tool selection instead of the all-expenses deterministic answer.
- Built-in category labels are selected from the backend allowlist before they enter model context. User-defined or imported labels are replaced with generated labels such as `Custom category 2`; the verified React facts panel still receives the original labels for display. This lets the model explain category comparisons without treating CSV/OCR text as instructions.
- Added the example Food question to AI starter prompts.

```text
Question → authenticated AI route → model requests category tool with a plain string
→ strict argument validation → escaped exact category filter + owner/currency/month Mongo aggregation
→ UI facts retain the label and backend totals; LLM context receives totals only
→ React renders the verified category row and the qualitative explanation
```

### Verification

- Focused AI intent/controller/safety and category-regex tests pass (17 tests); frontend lint and two date tests pass.
- Full backend suite passes: 135 tests, 123 passed, 12 Mongo-backed integration tests skipped without `MONGODB_TEST_URI`. Frontend lint, both date tests, and production build pass (2,316 modules transformed).

## Module 14 — Deterministic category totals

The exact-category tool added in Module 13 still required OpenRouter to select that tool and then generate a sentence for a simple numeric question. That added cost and latency without improving the financial result.

Explicit personal questions in the supported form “How much did I spend on Food this month?” or “What was my spending on Rent last month?” now use a deterministic route. Intent parsing accepts only a bounded category label and current/previous calendar month. The authenticated controller requests the existing category aggregation with an escaped exact match; `deterministicCategoryAnswer` selects the appropriate monthly amount from the service result. OpenRouter is not called. The response includes the normal verified category facts so the user sees the calculation context.

```text
Question → deterministic category intent parser → authenticated monthly financial facts
→ escaped owner/currency/date/category Mongo aggregation → server formats amount + month
→ verified facts and answer JSON → React assistant displays without an LLM call
```

Broad questions like “Where am I overspending?” continue through the tool-selection flow because they require an explanation across multiple categories. Non-supported dates and malformed category names are not accepted by the deterministic route. Focused controller/intent tests verify previous/current routing, owner identity, argument bounds, exact regex escaping, and zero provider calls for a direct category-total question.

The full backend suite now passes 137 tests (125 passed, 12 Mongo-backed tests skipped because `MONGODB_TEST_URI` is not available). The Mongo lifecycle and authorization cases are configured in CI with a disposable MongoDB service; they could not be executed locally because no MongoDB server is listening and Docker is not installed in this workspace.

## Module 15 — Account security actions

The Settings screen already called the profile, currency, password, logout, and account-deletion endpoints, but it allowed repeated password submissions, did not ask the user to confirm the new password, and always closed the deletion prompt after an error. That last behavior hid the only convenient recovery when the backend intentionally returns 409 while a receipt/CSV job is active after deletion has been tombstoned.

- Password verification and update now run through real form submission with busy/disabled states. The new password is confirmed, checked for the backend's minimum character and maximum UTF-8 byte limits, then submitted to the existing `PUT /api/user/change-password` contract. On success, the frontend clears its in-memory access token and routes to login because the backend revokes refresh sessions.
- Currency and profile actions disable their controls while saving, preventing double submissions. A successful profile update also synchronizes the existing Navbar identity in the current session. API paths and request payloads are unchanged.
- Account deletion requires typing `DELETE`. It continues to use `DELETE /api/user/delete`; on a backend error the modal remains open with a retry action. The backend can return 409 while draining active upload/job leases, and the same authenticated user may retry deletion after those jobs finish.
- Password and deletion overlays now use dialog semantics and form labels. No new backend feature or alternate deletion path was introduced.

```text
Settings → existing authenticated profile/security routes → validated owner-scoped controller
→ password/session mutation or tombstoned account cleanup → response
→ busy state clears; success logs out, while safe failure stays visible for correction/retry
```

Frontend lint, both date tests, and production build pass (2,316 modules transformed). Authenticated runtime checks still require the local MongoDB/browser environment described above.

## Module 16 — Dashboard facts and transaction review

The dashboard's budget warning and category percentages were being recomputed in React, despite the API already owning the corresponding financial facts. Also, duplicate/uncertain imports could be marked `needsReview`, but the dashboard offered no review queue and the transaction list had no way to clear that state.

- The authenticated dashboard summary now includes per-period `budgetStatus` and `needsReviewCount`, calculated from owner-scoped expense/income data and the owner's configured currency. Category breakdown now returns a total and rounded category shares alongside amounts. The React dashboard renders these values rather than deriving them from partial chart data.
- A nonzero review count appears as a dashboard attention link to `/transactions?review=true`. The unified timeline applies the existing expense/income `review` filters to both the cursor-paginated lists and server-side totals. Users can mark an individual flagged row reviewed using the existing `PATCH /expenses/:id/review` or `PATCH /income/:id/review` endpoint; owner scoping stays in the backend.
- Saving or removing a budget reloads the dashboard summary so warning state remains server-derived. Existing budget editing, category chart, transaction pagination, and review APIs remain in place.

```text
Import/manual write → existing duplicate/review rules → needsReview flag
→ dashboard summary aggregation/count → attention link
→ review=true transaction query + matching filtered totals
→ owner-scoped PATCH review action → refresh list and totals
```

The review count is a count of flagged records, not a claim that they are confirmed duplicates. Marking reviewed clears the workflow flag; it does not delete or merge a financial record. Focused verification is listed in the completion summary.

## Module 17 — Authenticated attention center

The requested top-right notification affordance did not exist in the authenticated shell. A persistent notification model would duplicate state already represented by unresolved financial records and job statuses, so the header now opens a derived attention feed instead.

- `GET /api/dashboard/attention` requires the existing JWT middleware and returns only counts and links for the caller's flagged income/expenses, failed CSV jobs, and unconfirmed receipts that are processed or failed. It deliberately returns no account identity, transaction amounts, receipt OCR text, or internal file paths. A recent failed CSV filename is returned for context.
- The shell fetches the small feed after session restoration and when the route changes, shows the unresolved count on a line-icon button, and offers links to the existing review/import/receipt screens. Loading, retryable error, and empty states are included. Clicking the link navigates into the existing workflows; there is no fake mark-as-read action.
- This feed represents current unresolved work, not stored or delivered notifications. That keeps it consistent with durable domain state and avoids needing a notification collection, fan-out, or read-state synchronization.
- Added query-shaped indexes for owner/review cursor filters, owner/status/updated CSV lookup, and owner/status/unconfirmed receipt aggregation. Their one-time deployment migration is `npm run migrate:attention-indexes`.

```text
Authenticated shell → GET /api/dashboard/attention
→ JWT-derived owner → parallel scoped counts + receipt status aggregation
→ minimal actionable items → Navbar badge/popover
→ existing transactions / CSV / receipt page and operation
```

The endpoint has a Mongo-backed integration test for authentication and cross-owner isolation; it requires `MONGODB_TEST_URI`, so local verification may skip it if no test MongoDB is configured.

## Module 18 — Device-timezone financial dates

Date-only inputs used the browser's local calendar, but API period boundaries and transaction display were UTC. Around midnight this could put a transaction in a different day, month, or year than the one the user selected. The local timezone correction now follows the authenticated request through financial writes, CSV jobs, dashboard/analytics queries, and AI fact selection.

- Axios sends the selected IANA timezone in `X-Timezone`; JWT middleware prefers the authenticated profile's saved zone, validates it, and uses a safe fallback (`UTC`). Timezone is never identity or authorization input.
- Manual expense/income and receipt confirmation date-only values are converted to the UTC instant for midnight in that zone. CSV import jobs persist the selected zone so background processing uses the same date interpretation after upload returns.
- Date-only filters, dashboard today/week/month bounds, yearly/monthly report bounds, and AI current/previous-month facts use the same timezone helper. Mongo `$month`, `$year`, and `$dateToString` group by that timezone. Day length is not hard-coded: the IANA rules account for daylight-saving transitions.
- Transaction dates render in the selected reporting calendar. A different device uses the profile preference; historical per-transaction zone snapshots are not stored.

```text
Browser date input + saved/device IANA zone → Axios X-Timezone → validated auth context
→ date-only conversion / filter boundary / Mongo aggregation timezone
→ API fact result → React local-date rendering
CSV upload → CsvImport stores zone → worker converts each bank date consistently
```

**Interview follow-up:** “Why keep a timestamp if users entered a calendar date?” The persisted value is a UTC instant corresponding to midnight in the selected zone, so it sorts consistently while timezone-aware queries recover the user's calendar date. The zone is a reporting preference, never a trusted owner identifier.

Focused tests cover Asia/Kolkata day edges, the New York spring DST month duration, invalid-zone fallback, and date-only write validation. Mongo-backed pipeline integration tests still require `MONGODB_TEST_URI`.

## Module 19 — Persistent reporting timezone preference

The device-zone behavior made reports consistent within one browser, but a user traveling or signing in on another device could see different calendar groupings. Settings now lets an authenticated user save an IANA reporting timezone. `PUT /api/user/settings/time-zone` validates the value and stores it on the existing `User` profile; no new collection or index is needed. `GET /api/user/profile` returns that value, or the current validated device zone for existing profiles that have not selected one. Auth middleware prefers the stored zone, then the request header, then UTC.

```text
Settings selects timezone → Axios PUT /api/user/settings/time-zone
→ JWT middleware derives owner → controller validates IANA ID
→ User.timeZone persisted → React and local date utility update
→ later requests use the preference → backend analytics and frontend calendar agree
```

This is a display/calendar preference, not a conversion: stored transaction instants and amounts are unchanged. CSV jobs retain the zone captured when queued, so changing the profile cannot reinterpret an in-flight import. The dashboard's annual cash-flow request and the Analytics year picker derive the current year in the same reporting zone, including New Year boundaries. Invalid timezone names are rejected with HTTP 400. Frontend tests cover dates and year selection around UTC boundaries; the opt-in Mongo integration test covers saving, profile readback, and invalid values. The integration test requires `MONGODB_TEST_URI`.

**Interviewer follow-up:** “Why store a zone if the browser already sends one?” The browser is a useful first-run default; a profile preference remains stable across devices and travel. The owner still comes from the verified JWT, and the timezone header never participates in authorization.

## Module 20 — Narrow viewport overflow correction

Visual inspection of the existing register preview at a 304 px viewport showed a horizontal scrollbar. The cause was the global `body { min-width: 320px }` rule, which forced the page wider than the viewport even though the signup form itself used responsive widths. The global minimum was removed; the layout now allows the viewport width to determine the page width.

Verification: frontend lint, date tests, and the Vite production build pass after the CSS change. I could not re-open the rebuilt preview in the in-app browser because the local loopback connection was refused/timed out from that browser environment, so the visual fix is source-supported but post-change visual confirmation remains outstanding.

## Module 21 — Profile loading and financial-list failure states

Settings previously rendered preference controls immediately from browser defaults while `GET /api/user/profile` was still pending. A failed request only raised a toast, leaving values that could be mistaken for saved account settings. Settings now renders a loading state, enables controls only after the authenticated profile response arrives, and provides a retry state on failure. Theme persistence is gated until the profile has loaded.

The unified Transactions, Expenses, and Income lists now clear the prior result page and disable next-page navigation when a new request fails. This prevents rows loaded under old filters from appearing to match the current filter selection. Retry repeats the same authenticated, owner-scoped list request.

```text
Settings mount → Axios GET /api/user/profile → JWT auth and owner-scoped User read
→ loading skeleton → preferences populate controls, or error state offers retry

List filter/page change → Axios cursor GET → owner-scoped query
→ new bounded rows update React, or request failure clears stale rows and shows retry
```

Verification: the Vite production build passed after these updates. The test suite was not rerun. Authenticated browser verification remains outstanding because the available in-app browser could not reach the local development server.
