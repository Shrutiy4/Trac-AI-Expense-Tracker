# Feature flows and interview notes

Each flow follows the button from React to persistence and back. `INITIAL_AUDIT.md` records the archive; `ARCHITECTURE_STATUS.md` distinguishes implemented work from future work.

## Manual expense

```text
Dashboard/Expenses → Add expense button → AddExpense form
→ Axios POST /api/expenses + Bearer access token + Idempotency-Key
→ auth middleware verifies HS256 JWT and resolves User ID
→ validateExpensePayload allowlists title/amount/date/category/merchant/etc.
→ category service checks default, owner custom, or that user's legacy labels
→ server reads owner's preferred currency; shared merchant normalizer runs
→ shared `normalizeFinancialRecord` + SHA-256 fingerprint + exact unique index + idempotency HMAC + shared likely-match lookup
→ Expense.save() → 201 response → React navigates to Expenses
```

`ingestionSource` is assigned by the server-side flow. A browser cannot label a manual request as CSV, OCR, AA, or SMS. `normalizeFinancialRecord` accepts the five source identifiers, and Expense/Income schemas share that enum; AA and SMS are provenance extension points only, with no live adapters, routes, or provider calls. The legacy display `inputMode` is derived from the trusted source for manual/CSV/receipt flows, and the detail page renders the canonical source label.

Date inputs use the browser's local calendar date for defaults and maximum/minimum bounds. The API stores timestamps and reports with explicit UTC boundaries; user-timezone analytics are still future work, so a local calendar day can differ from the UTC day near midnight.

The access JWT is held in a small frontend module variable, so it is not persisted across reloads or exposed through browser storage APIs. On reload, the protected app calls `/auth/refresh` with the HttpOnly refresh cookie, then stores the returned access token in memory. Axios adds the bearer token; on an expired-token 401, concurrent requests share one refresh request and retry once. Login and signup are checked against the exact configured Origin because they create the refresh cookie; refresh/logout are also origin-checked because they use that cookie. Refresh rotates the hashed token with a Mongo compare-and-swap. If the compare-and-swap loses to another refresh and the old hash is now in replay history, the active family is revoked; the same replay check runs when an old token arrives after rotation. The current schema retains only the latest ten old hashes, so replay detection for tokens older than that window is a known limitation. Logout revokes the refresh session and clears the in-memory access token. A token already issued remains valid until its short 15-minute expiry because access JWTs are stateless.

An identical retry with the same key returns the original record; reusing a key with a different normalized request returns 409. A different key whose canonical financial fingerprint already exists also returns 409 for manual entry. The database stores a one-way hash of the random idempotency key and an HMAC of the normalized request using the dedicated `IDEMPOTENCY_SECRET`. Production startup requires an independent secret of at least 32 characters, so JWT rotation does not change the request hash used to recognize a retry. Development retains a fallback for local setup. The fingerprint is not proof that two real-life purchases are the same; it only protects canonical exact matches. CSV/receipt likely matches are marked for review instead of silently merged.

**Why this design?** The backend owns validation, identity, and currency. React is not trusted to compute financial truth. A unique index closes the race where two requests pass an application-level “does it exist?” check at the same time.

**Interviewer asks:** “What if the database commits but the HTTP response is lost?” The client repeats the same idempotency key; the record stores only the key hash and a keyed request hash. The service returns the committed response. The database unique index is the final concurrency guard.

Manual income follows the same authenticated create/idempotency path but writes `Income` and its source enum. Both manual controllers check the same owner-scoped `duplicateDetection` service used by CSV and receipt confirmation. A near match is stored as a separate record with `needsReview=true` and shown in the Expenses/Income review UI; it is never silently merged. Both pass through `normalizeFinancialRecord` before persistence. This common boundary canonicalizes date, direction, positive amount, ISO-style currency code, merchant/reference, and exact SHA-256 fingerprint. CSV, manual entry, and confirmed OCR use the same exact and likely-match rules. A future AA/SMS adapter should translate only after validating provider consent and provenance; adapters are not live in this version.

**Follow-up:** “Why SHA-256 if the key is random?” The key is an idempotency identifier, not a password; hashing prevents the raw key from appearing in the expense document/logs and SHA-256 is deterministic and collision-resistant for this purpose. It does not encrypt financial data.

## Income

```text
Income page → Add income form → Axios POST /api/income
→ auth middleware → income payload/source/category validation
→ owner-scoped category canonicalization → idempotency replay check
→ create Income (currency/source/date/notes) → response → row and totals render
```

Income is a separate model because it has a source enum and a different sign/type lifecycle from expense. CSV still parses into one normalized row and routes debit to Expense and credit to Income. The dashboard filters income by stored currency before summing; it never adds USD and INR as if they were the same unit.

CSV can also mark an imported credit as a likely cross-source duplicate. Income offers an “All review statuses / Needs review / Reviewed” filter; selecting the check action sends `PATCH /api/income/:id/review` → authenticated owner-scoped atomic update clears `needsReview` → refreshed row removes the warning. This records that the user inspected the candidate. It does not merge or delete either income record, which avoids silently losing legitimate repeated income.

**Interviewer asks:** “Why not one Transaction model?” One model can work, but this archive already has an Expense collection and its frontend/routes. Separate collections preserve compatibility and keep source-specific validation simple. A later shared repository/service can unify reports without requiring one collection. A migration to Transaction is justified only if common transaction queries, reconciliation or cross-type constraints become dominant.

## Goals

```text
Goals → Create goal → validated React form + Idempotency-Key
→ POST /api/goals → authenticated owner → server reads currency
→ Goal create → response contains derived progress/remaining/savings pace
→ React goal card shows the saved/target progress bar
```

Progress is `saved / target`, remaining is `max(target - saved, 0)`, and required periodic savings is derived from remaining amount and the backend's remaining-deadline calculation. The date control sends the selected user's local calendar date as an end-of-day timestamp; the API accepts date-only callers as UTC end-of-day. This avoids rejecting a goal due today merely because HTML date input serializes to midnight. The saved amount is not inferred from expenses; it is a user-entered goal contribution. This avoids pretending that money is in a separate savings account. Goal currency is stored when created, so changing the preferred currency does not silently reinterpret an old goal.

**Interviewer asks:** “Why is a goal a separate collection rather than a User field?” A user can have many goals, each with its own deadline, lifecycle and progress. A reference allows independent pagination/indexing and avoids growing the User document. Derived percentages are computed on response rather than duplicated in storage.

**Follow-up:** “Can we say a user can afford a goal?” Not from this model alone. Analytics can compare saved pace with historical income/expenses, but those records do not prove current bank balance, future income or cash availability. An AI answer must state those limits.

For an affordability question with a time horizon, the Smart Insights input → authenticated `POST /api/ai/suggestions` → model selects `get_goal_progress({ horizonMonths })` → backend validates the integer horizon (1–60) and derives user ID from JWT → Mongo aggregates income and expenses by currency for the last three complete UTC months → backend calculates average net savings, savings rate, projected contributions, projected goal balance, and shortfall for each active goal → only those bounded facts go back to the model → React displays the explanation. A projection requires at least one recorded transaction in each of the three comparison months; an empty month may mean incomplete user tracking, not zero activity. The scenario assumes the historical average continues and contributions are directed to the goal; it is not a guarantee, a bank balance, or proof the user can spend the money. With insufficient history or a currency mismatch, the backend returns a reason and no projection. The current-month summary remains separate because it may be partial.

**Interviewer asks:** “Why doesn’t the LLM calculate the forecast?” The backend is the source of truth for every amount and comparison. The LLM chooses a constrained tool and explains the returned scenario; horizon arguments are range-checked, and the user ID/query cannot be supplied by the model.

## Categories and Groups

```text
Categories page → create label → Axios POST /api/meta/categories
→ auth middleware → normalize nameKey → owner-scoped uniqueness index
→ Category document → available category list → React refresh
```

Default categories are code constants. Custom category names are private per user. Expense, income, CSV and receipt confirmation validate labels against defaults, that user's custom categories, or legacy labels attached to that same user's records. Historical labels remain readable. A custom Category cannot be deleted while one of the user's Expense/Income documents refers to it.

`Group` was already a real feature in the uploaded app. It remains because Trip/Work/Family is context grouping and is different from the Category classification. Removing a group must not delete any Expense documents. `Category` is not duplicated by a new Group hierarchy.

**Interviewer asks:** “Why store a string category rather than ObjectId reference on every expense?” That keeps old financial records readable when a custom category is removed/renamed and follows the existing schema. The tradeoff is that renames require a coordinated update if we later add rename support; the current UI does not rename categories.

## CSV import

```text
Import CSV → choose file → Preview
→ FormData(file) → POST /api/imports/csv/preview
→ auth + per-user rate limit → Multer disk temporary file (10 MB file cap, one file, one 16 KB mapping field, at most two multipart parts)
→ streaming parser previews headers/sample → API returns suggested mappings
→ React column mapping/date format/positive direction controls
→ Confirm → FormData(file + JSON mapping) → POST /api/imports/csv/import
→ authenticated route/Multer → move validated upload from temp into backend/uploads/csv-imports
→ create CsvImport(QUEUED), return HTTP 202 with job ID
→ Mongo-backed worker claims PROCESSING atomically
→ streaming validation, 50,000-row / 200-column / 16,384-character field ceilings, 200-row DB batches
→ direction + currency + category + merchant normalization
→ exact SHA fingerprints + cross-source candidates + sourceImportId provenance
→ ordered:false inserts → progress stored after completed batches → React polls owner-scoped GET /api/imports/csv?limit=10 while recent jobs are active → result/partial-result panel
```

Each upload is independently previewed and confirmed. The parser handles quoted commas, escaped quotes, embedded newlines, BOM, differing date formats, signed amounts, and debit/credit columns. Rows are validated before writing; malformed rows report row number/reason. The HTTP request returns after durable job metadata and the input file are saved. The React page polls the user's recent-job list while any item remains queued/processing, so a user may leave and return without losing the result. Import history shows terminal status, created/duplicate/failed counts, error text, and opens a previous result including failed-row reasons. Workers claim with a random lock token, refresh a 10-minute lease every 30 seconds, and verify ownership before each batch and terminal state update. Known transient Mongo connectivity/primary-transition failures retry at most three times with exponential backoff. A hidden `sourceImportId` lets a recovery attempt recognize rows created by its earlier attempt and reconstruct accurate counts instead of reporting them as unrelated duplicates. Completed batch progress is persisted. If the final retry fails during a batch, the UI marks counts as partial and warns that the interrupted batch may have partially saved. Exact fingerprints keep a later reimport from creating the same transaction twice. The current worker runs in the API process and expects persistent local disk; production multi-host operation should use shared object storage and separately deployed workers.

Upload and preview controllers return fixed generic responses for unexpected filesystem/database failures and log only sanitized error metadata. The worker exposes a message only for the explicit `CsvImportInputError` and parser error types; it does not infer “safe” messages by searching arbitrary exception text. Interview answer: “Error text is untrusted too. We classify known user-correctable failures with types and keep infrastructure errors generic so a path, query, or dependency detail cannot leak through the import status API.”

Multer's part-count limit needs a sentinel above the number of legitimate parts because the underlying Busboy emits `partsLimit` when that count is reached. CSV therefore permits the two expected parts (file + mapping) with `parts: 3`, while its one-file and one-field limits remain exact; receipt uses `parts: 2` to accept its one file while `files: 1` and `fields: 0` reject extras. The authenticated integration tests assert the rejected receipt reaches byte-signature validation and the two-part CSV reaches asynchronous processing, guarding against a silent off-by-one upload failure.

If a bank-provided category is mapped, the importer validates it against that user's available categories and preserves the canonical label. Otherwise, debit rows use the shared `categoryClassifier.js` rule set, also used for OCR text; unknown merchants/descriptions map to the existing `Other` category. This is a deterministic hint, not a learned model: users can review/edit the expense category, and rules can produce false positives. Interview answer: “We chose bounded rules for transparent behavior and no external data transfer; ambiguous classification should be reviewed rather than inferred by an LLM.”

Exact fingerprints are deterministic SHA-256 values. Same-source duplicate fingerprints are skipped. A likely match (same owner and direction-specific collection, currency, amount, within 24 hours, plus matching normalized merchant or reference) is retained with `needsReview=true`, not auto-deleted. If both records contain references and those references conflict, the candidate is rejected even when merchant names match. For ambiguous transactions this biases toward explicit review rather than accidentally erasing two legitimate purchases.

**Interviewer asks:** “Why stream if only 10 MB?” Streaming avoids coupling memory to file size and keeps the parser usable if limits change; a strict 10 MB cap and 50k-row ceiling still bound current work. Batches bound the number of Mongoose documents in memory. Large volumes need durable asynchronous import jobs, backpressure, and object storage.

**Follow-up:** “Can SHA alone identify a duplicate?” No. It hashes a selected canonical representation. If the representation omits a reference/time, two distinct purchases can share it. SHA does not resolve semantics; likely matches need amount/direction/currency/date/merchant/reference checks and human review.

When a CSV or receipt row is a likely match, it remains a separate expense with `needsReview=true`. Expenses UI filter `Needs review` → Axios GET `/api/expenses?review=true` → owner-scoped cursor query → React shows a warning badge and “I checked this possible duplicate” action → PATCH `/api/expenses/:id/review` → owner-scoped atomic update sets only `needsReview=false` → UI reloads the list. The button records that the user reviewed the match; it does not delete or merge either transaction. Exact duplicates are skipped/linked and reported separately during import/receipt confirmation.

## Receipt OCR

```text
Upload Receipt → pick/drop image → browser checks supported MIME and <=5 MB
→ FormData(document) → POST /api/ocr/upload
→ auth + rate limit → Multer restricted disk upload → magic-byte signature check
→ create Receipt(UPLOADED) → HTTP 202 immediately
→ Mongo-backed worker atomically claims PROCESSING
→ Mindee request with 20s timeout → normalize fields/merchant/category
→ Receipt(PROCESSED) or bounded exponential retry / FAILED
→ React polls GET /api/ocr/:id and shows state
→ user reviews extracted fields → POST /api/ocr/:id/confirm
→ owner/category/idempotency/fingerprint checks → Expense create/link → React Expenses
```

Multer parses `multipart/form-data` and writes an untrusted upload to a randomly named file after validating an allowlisted MIME type; a second check verifies the JPEG/PNG/WebP signature. Multer is not permanent object storage. This version stores the source under `backend/uploads/receipts` (or `RECEIPT_STORAGE_PATH`) so a worker can process after the HTTP request. The path is never returned to the client. Account deletion attempts to remove each owned file.

OCR helps with cash transactions, item-level details, purchases not yet in a bank CSV, shared-expense verification, and reimbursement proof. CSV and OCR converge on normalized fields and the same merchant normalizer; OCR does not write an expense until the user reviews and confirms.

OCR still helps when bank CSV exists: cash purchases, receipts not yet posted by a bank, item-level details, reimbursements, shared purchases and proof for later review may exist only on paper. Mindee is the selected provider, not a universal winner. It offers receipt-oriented extraction; alternatives include other hosted OCR/expense extraction APIs or self-hosted OCR. Tradeoffs include field quality, language/receipt coverage, latency, cost, privacy, and operating a model. Mindee's current plan page describes page/credit billing and overage terms, but plans and prices can change; compare the account's actual contract before launch ([Mindee pricing](https://www.mindee.com/pricing), [plans documentation](https://docs.mindee.com/account-management/plans)). Its V1 error documentation identifies 401/403/404 as request/configuration errors, 429 as rate limiting, and 5xx/504 as service/time-out errors ([error management](https://developers.mindee.com/docs/error-management)). The worker retries network/timeout/429/5xx up to three attempts with backoff; other provider 4xx/config errors fail without retry. The UI lets the user retry a failed receipt.

Receipt history → Delete → confirmation dialog → Axios DELETE `/api/ocr/:id` → authenticated owner query atomically changes an idle receipt to `DELETING` (processing/confirmation locks return 409) → backend removes the private image and receipt document → React removes it from history. A linked Expense is deliberately retained because deleting evidence is not the same as deleting a financial transaction. If file deletion fails, the `DELETING` record remains so the user can retry; if the process crashes after removing the file, retry treats a missing file as already removed and completes document cleanup.

The implementation retains the uploaded project's Mindee V1 expense-receipt endpoint (`.../v1/products/.../v5/predict`) and response shape. No API credential is available here to perform a provider smoke test, and Mindee documents a newer V2 receipt model. Before production credentials are enabled, verify this exact V1 model/endpoint against the account and choose a planned V2 migration if needed ([Mindee V2 receipt model](https://docs.mindee.com/use-cases/extraction-models/receipt)). This is an integration verification item, not a claim that provider access was live-tested.

**Interviewer asks:** “Why not run OCR in the upload request?” External OCR latency is variable. Returning 202 after durable receipt/job creation keeps HTTP worker capacity free and lets the UI poll. **Limitation:** the current worker runs inside the API process and claims Mongo documents; the local file directory must be persistent/shared. For multiple hosts, move files to S3-compatible object storage and run dedicated workers, then evaluate Redis/BullMQ if Mongo polling becomes the bottleneck.

## Dashboard and analytics

The Analytics navigation item opens `/analytics` → `Analytics.jsx` requests `GET /api/analytics/annual-cash-flow?year=…` and the existing category endpoint through the shared Axios client → auth middleware derives the user → controllers read the user's currency and run bounded Mongo aggregation pipelines on that user's Expense and Income records → a 12-month result is returned → React renders income/expense trends, net savings, totals and category spending. The client does not fetch transaction pages to calculate totals. Each month uses `netSavings = income - expenses`; savings rate is `null` when there is no recorded income. Date-only inputs/imports are stored as UTC calendar dates, so date filters and day/week/month/year aggregation use explicit UTC boundaries instead of the server machine's timezone. A future per-user timezone setting is needed for reports aligned to each user's local midnight. Records with a different currency are excluded rather than incorrectly added without exchange-rate conversion.

**Interviewer asks:** “Why calculate this in Mongo instead of React?” The server matches on authenticated owner, currency and selected-year date bounds, then returns at most 12 grouped rows. This keeps raw transaction history out of the browser and makes backend calculations the source of truth. The UI cancels stale requests when the selected year changes. Query plans and aggregation latency still need measurement against production-shaped data.

```text
Dashboard mount → Axios GET /api/dashboard/summary and /category-breakdown
→ JWT middleware supplies User ID
→ User currency → Expense aggregation (today/week/month/category) and bounded recent query
→ Income aggregation with same currency + Goal query
→ backend calculates net savings and savings rate → JSON summary
→ React KPI cards, chart, goal cards and recent rows; request failure shows an error state with retry instead of presenting zero totals as real data
```

The dashboard also loads the budget endpoint in parallel. React aborts all three requests when the page unmounts or a retry starts, and ignores the aborted result so stale responses cannot overwrite a newer screen state. Cancellation stops the browser from awaiting those requests; it does not guarantee that a server-side aggregation already in progress is canceled.

The API does not fetch all history into React or Node to calculate totals. Indexes support user/currency/date recency, user/category/date, and income source/date query patterns. Search uses escaped text but an unanchored regex is not a scalable full-text search; introduce Mongo text/Atlas Search only when product usage requires it. Current dashboard totals show records in the profile currency and do not convert other-currency records.

**Interviewer asks:** “Why aggregation?” Mongo groups and sums matching indexed records near the database; returning totals is much smaller than transferring thousands of documents to Node. Aggregation still needs indexes and benchmarks; it is not automatically fast.

## Currency-aware budgets

```text
Dashboard → Set/Edit budget → React number form in preferred currency
→ Axios PUT /api/user/budget + access JWT
→ auth middleware resolves owner → settings controller validates amount
→ User stores amount plus weeklyBudgetCurrency/monthlyBudgetCurrency
→ response updates React state and budget card
```

Dashboard requests `GET /api/user/budget` and receives both amounts and their currency codes. If the preferred currency later changes, the backend first records the old currency for any legacy budget that did not yet have one. The dashboard compares spending with a budget only when the currency codes match; it does not perform a hidden FX conversion. Editing a differently denominated budget starts with a blank field so the user explicitly enters a new amount in the new preferred currency. A budget of zero remains a valid budget value.

**Interviewer asks:** “Why not convert the budget automatically?” Without an explicit FX source, rate timestamp, and conversion policy, conversion would imply false precision. Preserving the currency prevents silently changing the meaning of a user's amount. Currency conversion can be added later as a separately sourced feature.

## AI insights

```text
Smart Insights → type a question / load suggested insights
→ Axios POST /api/ai/suggestions (question only; JWT)
→ per-user limiter → deterministic analytics for exact spend/income/net-savings questions
→ otherwise question-only tool-selection request to OpenRouter/Mistral
→ allowlisted get_monthly_summary / get_category_spending / get_goal_progress
→ backend derives owner from auth and aggregates Mongo facts
→ only requested bounded facts → second OpenRouter/Mistral explanation request
→ answer response → React InsightsPanel
```

Page entry makes one request for suggested insights. Chart month/year selectors reload only analytics endpoints and do not call the AI endpoint again. If the user submits a question while the initial suggestion is running, the browser aborts that stale request; AI requests are also aborted when the page unmounts. This prevents a late response from replacing newer UI state, though browser cancellation cannot guarantee an already accepted server/provider operation stops immediately.

The LLM never receives Mongo credentials, a query, or a caller-provided user ID. The authenticated request determines the owner. Backend values are the source of truth; the model is asked to explain, not calculate. Goal facts include their own currency. Direct spend/income/net-savings questions about this month or last month use backend summary facts without an LLM call. Named-month, explicit-year, long-range, and transaction-detail requests are refused until matching tools exist, so a current/previous-month fact cannot be presented as another period. Unsupported/malformed model tool calls are rejected before a second explanation request, and a no-tool answer is shown only for clearly educational questions without personal finance data.

Simple totals do not incur LLM calls. The model can request only three named read tools, with no user ID or database query arguments. The backend rejects unlisted tools and non-empty arguments, executes services using the authenticated user ID, and sends only the tool's bounded result back. OCR and CSV descriptions never enter the LLM context. For personal tool-based answers, the backend rejects responses containing digit/numeric tokens or common spelled-out cardinal/ordinal number words, including tens and hundreds; it returns a controlled verification message and the selected bounded facts for direct React rendering. Correct numeric explanations therefore come from deterministic UI facts, not model arithmetic. This check is conservative and does not prove qualitative model claims true, so evaluation remains necessary. OpenRouter retries timeout/network, 408, 429, 502, 503, and 504 errors up to three attempts per provider round within a 30-second round budget (15-second per-attempt maximum) with 400/800 ms exponential delays; permanent 4xx errors are not retried and return a controlled error while analytics endpoints remain usable. Structured logs capture returned token/cost/latency data when the provider supplies it; cost can be absent. Transaction search, recurring charges, arbitrary date ranges, model failover and evaluation datasets remain future work.

OpenRouter is a routing/API layer, not the language model itself; model availability, tool support, provider routing and per-token pricing vary. The configured default is a Mistral Small free route that currently advertises tool calling, but a production deployment should pin and smoke-test an eligible model/provider route and set budget limits. Free routes can be rate limited, while paid model prices are provider/model specific ([OpenRouter model page](https://openrouter.ai/mistralai/mistral-small-3.2-24b-instruct%3Afree/), [pricing](https://openrouter.ai/pricing), [tool-calling guide](https://openrouter.ai/docs/guides/features/tool-calling)). Mistral itself is not chosen as universally best; it is the existing provider/model family, and OpenRouter keeps a replaceable API boundary.

**Interviewer asks:** “Can the LLM query Mongo?” No. It returns a tool name and constrained arguments. `aiFinancialTools.js` is an allowlist, the controller supplies `req.user.id`, and each tool projects a fixed subset of aggregation facts. Unsupported tools/arguments are rejected; the second model call only explains the tool result. A malicious question is still untrusted prompt data and cannot override the backend's owner scope.

## Pagination and indexes

Expense, Income, Goal and Receipt list endpoints cap page size at 100 (the UI requests 10–20) and use descending cursor pagination on `(date|createdAt, _id)`. React stores the cursor for each visited page and sends the next cursor to the API. Expense cursor predicates are composed with `$and`, so category/search/date/review filters remain in force on every page; a cursor must never replace a caller's date bounds. Cursor pagination avoids large skip offsets and reduces duplicates/skips as new records are inserted ahead of the current page. This list UI does not show an exact total count.

Indexes are tied to actual paths: expense owner/date/_id supports its default cursor; expense owner/category/date/_id supports category-filtered cursors; owner/currency/date/_id supports currency-specific dashboard queries; income owner/date/_id supports its default cursor while source/category variants support those filters. Owner/normalizedMerchant/amount/date supports likely duplicate matching; owner/status/createdAt and owner/deadline/status support goal list/summary; owner/createdAt/_id supports receipt history; owner+nameKey unique indexes enforce private label uniqueness. Income's three added query indexes are applied by `migrate:income-indexes`; the expense cursor indexes are applied by `migrate:expense-indexes`. Indexes consume storage and slow writes, so verify query plans before adding more.

## Security and scale: what to say accurately

### Account deletion during an upload

```text
Settings → Delete account → DELETE /api/user/delete
→ auth middleware permits this retry path for a tombstoned owner
→ backend atomically sets deletionRequestedAt (future authenticated writes are rejected)
→ cancel queued imports and stop not-yet-started receipt jobs
→ remove expired upload leases and check for active leases / PROCESSING jobs
→ if work is active, return 409 and keep the tombstone; retry after it drains
→ unlink private receipt/CSV files → delete owned financial records and sessions → delete User
```

Receipt, CSV preview, and CSV import requests acquire a Mongo-backed lease through a conditional update that requires `deletionRequestedAt: null`. Deletion writes the tombstone on the same User document. Mongo's atomic single-document update ordering means either the lease is recorded first and deletion sees it, or deletion wins and the upload cannot reserve a lease. Before a receipt/import document is created, its handler renews the unexpired lease with another conditional update that also requires an active account; an expired or tombstoned lease cannot authorize a delayed write. The request releases its lease in its terminal controller/Multer-error path. A six-minute expiry lets deletion recover a lease left by a crashed process; this is longer than Node's default five-minute inbound request timeout, and every new lease/deletion purges expired entries. If deletion returns 409, the user can retry; no financial/file cleanup occurs while a lease is active. This relies on all API instances sharing MongoDB, and future upload endpoints must use the same lease middleware.

**Interviewer asks:** “Why not just check `deletionRequestedAt` again before saving?” A second read still races with deletion between the read and write. The lease reservation and tombstone update are serialized writes to the same Mongo document, so deletion knows whether an earlier upload may still create state. The TTL is crash recovery; it is not a hard cancellation of an HTTP request, which is why it must exceed the server's request timeout.

On SIGTERM/SIGINT the API stops accepting new HTTP connections, waits for in-flight requests to drain, aborts worker polling so no new job is claimed, waits for each current worker task, then disconnects Mongoose. A 30-second deadline exits if draining hangs. A job interrupted by a hard kill remains durable; CSV's tokenized lease and the receipt worker's stale-processing claim allow a later process to recover it. This is a graceful best effort, not a transaction across MongoDB, disk and the OCR provider; already-sent provider calls may have completed even when the app did not record the result.

Receipt OCR claims include a random processing token and refresh the claim timestamp every 20 seconds. Completion and failure updates filter by both `PROCESSING` state and that token; after a stale claim is taken over, an earlier worker cannot overwrite the newer worker's result. If OCR exceeds the 60-second stale threshold while the database is healthy, the heartbeat keeps the lease current. A worker crash stops heartbeats and makes the job eligible for recovery. The token fences database writes, but cannot cancel an OCR request already sent to Mindee; a narrow race can still spend provider quota twice if a worker is paused long enough for its lease to expire. CSV uses the same token-fenced lease pattern with a 30-second heartbeat, persists completed-batch progress, and retries known transient Mongo connectivity/primary-transition failures up to three times. Each CSV-created financial record carries a hidden `sourceImportId`; retrying the same job can count rows created by its earlier attempt instead of misreporting them as unrelated duplicates. If the final retry fails mid-batch, the UI labels the last durable batch counts as partial and warns that the interrupted batch may have partially saved; SHA fingerprints make reimport safe from creating exact duplicates.

- Every financial route derives user identity from verified JWT middleware and scopes its DB filter by that owner. IDOR is prevented by querying `{_id, user}` rather than trusting client owner IDs.
- Structured request logs record the route template, status, duration, and request ID, not query strings or bodies. Controller error logging records only a safe event name, sanitized error type/code, and valid request ID; it does not log error messages or stacks that could contain database query contents or user-provided financial text.
- Refresh tokens are random and hashed in MongoDB; refresh rotates them and reuse revokes the token family. Logout revokes the current session. Password is excluded by default and bcrypt hashes are used.
- Refresh/logout flow: browser sends the HttpOnly `SameSite=Strict` cookie → exact `Origin` middleware checks `CORS_ORIGINS` → refresh rotates the hashed session (or logout revokes it) → response updates/clears the cookie. CORS controls which browser scripts can read responses; the Origin check separately rejects cookie-authenticated state changes from untrusted or originless browser requests. SameSite remains defense in depth.
- The access JWT is in page memory rather than localStorage; same-site HttpOnly refresh-cookie rotation restores it after reload. XSS can still act as the user while the page is compromised, so CSP and input/output protections remain important.
- Login, refresh, CSV, receipt and AI rate limits use an atomic Mongo counter shared by API replicas. Each fixed-window key is SHA-256 of route scope, window length, identity and window start; raw user IDs/IPs are not stored. Mongo's TTL index removes expired buckets after a cleanup grace window. If Mongo cannot record a request, the limiter fails closed with 503. This is adequate for the current low-volume sensitive endpoints; benchmark before moving these high-write counters to Redis or an API gateway. Mongo is already a required service, so this implementation adds no separate runtime dependency.

The request path is `React/Axios → authenticated Express route → rate-limit middleware → atomic Mongo findOneAndUpdate → 429 or next controller`. Login limits use the trusted request IP; authenticated AI/upload routes use the JWT-derived owner ID. The bucket ID hashes the route pattern, so different resource IDs on a parameterized endpoint cannot reset the user's budget. Responses include limit, remaining count and reset time. Startup creates the TTL index explicitly; Mongo TTL cleanup is asynchronous, so expired documents may remain briefly but do not affect later fixed windows. If the shared write fails, Express returns a safe 503 and does not run the controller. Interview tradeoff: Mongo keeps the modular monolith to one required datastore, while Redis or a gateway is a better choice once counter-write volume is measured to be a bottleneck.
- Receipt workers and files are currently coupled to one service deployment/local persistent storage. Horizontal worker scaling requires shared object storage and queue design; Mongo atomic claims provide a modest durable job mechanism now, not a benchmarked high-volume guarantee.
- 10k/100k users and millions of records require realistic dataset load tests, query plans, pool tuning, backups, Mongo sharding/replica strategy and worker throughput measurements. No fixed capacity is claimed.
- AA and SMS are not live. A later adapter should validate provider consent/source metadata, map input to the normalized financial record, run the same merchant/dedup path, and never bypass owner authorization.
