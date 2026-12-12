# Feature flows and interview notes

Each flow follows the button from React to persistence and back. `INITIAL_AUDIT.md` records the archive; `ARCHITECTURE_STATUS.md` distinguishes implemented work from future work.

At the application boundary, `AppErrorBoundary` catches React render and lazy-route import failures and displays a generic recovery screen without exposing exception details. The reload action reinitializes the app; the home action resets the boundary and returns through React Router. This does not replace page-level API loading/error states or server-side error handling.

## Data model: MongoDB and Mongoose

The working set uses these collections (Mongoose model names are singular; MongoDB collection names are pluralized):

```text
User 1 ── N Expense
User 1 ── N Income
User 1 ── N Goal
User 1 ── N Category (custom categories only)
User 1 ── N Group
User 1 ── N Receipt ── optional confirmedExpense reference ──> Expense
User 1 ── N CsvImport (job/result metadata; uploaded CSV bytes are a file)
User 1 ── N RefreshSession
RateLimitBucket (short-lived hashed counter; no User document reference)
```

`Expense` and `Income` are separate collections because their required fields, validation, lifecycle, and reports differ. They share `normalizeFinancialRecord` at ingestion and use the same date/amount/currency/merchant/fingerprint vocabulary, but a credit cannot accidentally satisfy an expense query. This retains the uploaded app's Expense model while making income and net-savings aggregation explicit. A single polymorphic `Transaction` collection could simplify a unified timeline, but would need direction-dependent validation and more complex migration of the existing Expense data; the current React timeline merges two bounded, owner-filtered cursor pages.

Relationships are deliberately mixed rather than copied wholesale into the User document:

- Financial records, Goals, jobs, and sessions are referenced from their own documents by `user`. Each list can grow independently, be paginated, indexed, and authorized with `{ user: authenticatedId }`; embedding all expenses in User would create an unbounded document and make updates/contention worse.
- A custom Category references its owner. Expense/Income category values are stored as canonical strings rather than Category ObjectIds, because built-in categories have no Category document and records should retain their label if a category is later removed. The service verifies ownership/existence at write time; delete is refused while that user's records still use the label. This is application-level referential behavior, not a Mongo foreign key.
- Group remains separate from Category: it represents context such as Trip/Work/Family, while Category classifies spending. Existing Expense records keep the group label as a string; deleting a Group clears the context on matching owner records and never deletes expenses.
- Receipt extraction is an embedded, bounded snapshot inside its Receipt document because those fields move together through the upload/OCR/review lifecycle. `confirmedExpense` is a reference so a confirmed expense is not duplicated inside the receipt. CSV job result counters and at most 100 failed-row details are embedded in CsvImport; the CSV file itself is stored outside MongoDB. RefreshSession and RateLimitBucket are independent lifecycle documents with expiry indexes.
- Goal stores `targetAmount`, `savedAmount`, deadline and status. Progress, remaining amount, and required monthly/weekly saving are derived in the backend response, so they cannot drift from those inputs. There is no contribution ledger today; saved amount is a planning total, not proof of cash balance.

MongoDB fits the existing modular monolith and the bounded, owner-scoped document reads/writes here. Mongoose is the Node ODM: it maps models to collections and provides casting, schema defaults/validators, middleware and index declarations. Mongoose is not the database, and its validation is not a substitute for request validation. MongoDB provides atomicity for a single-document write and enforces declared indexes; the application adds authorization, cross-document checks, business rules and the goal compare-and-swap. `ref` metadata enables Mongoose population but does not create a foreign key or cascade constraint. No collection-level MongoDB JSON Schema validator is configured in this project, so direct writes that bypass the application/Mongoose can violate some shape/business assumptions.

PostgreSQL is a strong alternative for a ledger-oriented product: foreign keys, relational constraints, joins, and transactions can make cross-record invariants easier to enforce. This project keeps MongoDB because it is the existing stack, the common requests are owner + date scoped document queries/aggregations, and receipt/job payloads have bounded nested state. The tradeoff is real: deleting a user or enforcing Category references spans collections and requires explicit application workflows; if the product needs audited balance movements, double-entry accounting, or strict cross-row invariants, evaluate a relational ledger instead of claiming Mongo is universally better. MongoDB is not “constraint-free”: unique indexes, TTL indexes, type/cast rules where configured, and single-document atomic updates all enforce concrete constraints, while Mongoose and application logic enforce others.

Indexes follow observed query shapes, with equality keys before sort/range keys where appropriate:

| Index | Query it supports | Cost / rollout |
| --- | --- | --- |
| User `{username:1}` and `{email:1}` unique | Login/identity uniqueness | Two indexes add storage and make identity writes check uniqueness; user migration resolves case-normalization collisions first. |
| Category/Group `{createdBy:1,nameKey:1}` unique | Owner-scoped label lookup and uniqueness | Per-owner name keys permit different users to use the same label; one-time migrations replace old global indexes. |
| Expense/Income `{user:1,date:-1,_id:-1}` | Default descending cursor pages | Owner equality narrows the scan; date and `_id` provide stable ordering. |
| Expense/Income owner + category/source/review + date + `_id` variants | Filtered cursor pages and review/source counts | Additional index storage/write amplification; source/review indexes are deployed by explicit migrations. Use representative `explain()` plans before adding variants. |
| Expense/Income `{user:1,currency:1,date:-1,_id:-1}` | Currency-scoped analytics and date scans | Avoids mixing currencies and bounds reports by period; it does not convert between currencies. |
| Expense/Income `{user:1,dedupFingerprint:1}` unique partial | Exact duplicate prevention within owner and direction collection | Partial filter permits legacy records without fingerprints; unique index turns concurrent duplicate creation into a controlled conflict. |
| Expense/Income `{user:1,normalizedMerchant:1,amount:1,date:-1}` | Candidate lookup for likely duplicates | This is only a candidate index; service logic applies date/reference/source checks to avoid treating a hash as proof. |
| Goal `{user:1,status:1,createdAt:-1,_id:-1}` and `{user:1,deadline:1,status:1}` | Goal cards/cursor and deadline/active summaries | Smaller owner-scoped scans; each index adds write/storage cost. |
| Receipt `{user:1,createdAt:-1,_id:-1}` and `{status:1,nextAttemptAt:1,createdAt:1}` | Receipt history and worker claims | Separates user history order from global worker scheduling. |
| RefreshSession token hash unique, `expiresAt` TTL; RateLimitBucket expiry TTL | Refresh lookup/replay fencing and expired-record cleanup | TTL deletion is asynchronous; application expiry predicates remain authoritative. |

The current schema index declarations live in `backend/src/models/*.js`; indexes added for upgraded query patterns have named migration commands documented in `backend/scripts/README.md` and `docs/DEPLOYMENT.md`. A schema declaration alone does not prove a production database has been migrated. For scale, inspect `explain('executionStats')`, write overhead, index size, and realistic cardinality before release; no throughput capacity is claimed without load testing.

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

The primary authenticated-shell and dashboard entry points now use the unified Transactions form: `Add expense` / `Add income` navigates to `/transactions?create=expense|income`, the page opens the selected tab, removes the one-shot `create` query parameter with a replace navigation, then follows the same authenticated `/api/expenses` or `/api/income` idempotent creation flow. The older `/add-expense` and `/income` routes remain available for existing expense/income management flows; a return to one of those routes is not required to create a transaction from the main product UI.

From the modal, the user chooses Expense or Income and enters title, positive amount, calendar date, optional category and notes; Expense adds merchant/payment method, while Income adds a source from the backend enum. React loads available owner-visible category labels from `GET /api/meta/categories`. Submit converts the amount to a number, trims text, and omits empty optional values; it creates one `crypto.randomUUID()` idempotency key for the exact endpoint/payload and reuses that key if the request is retried unchanged. Axios attaches the in-memory access token and `X-Timezone`. The authenticated controller validates the allowlisted fields, derives owner and currency server-side, canonicalizes the category, runs shared merchant normalization and exact/likely duplicate detection, then writes Expense or Income. A success response closes the modal, resets the per-source cursors, reloads the visible timeline and filtered totals, and displays whether review is needed. A server validation or duplicate conflict remains in the modal as a human-readable error so the user can correct or retry without silently creating another row.

When a user enters a new category/group on this legacy form, React creates that owner-scoped name first, then posts the expense. If the name-create response is ambiguous (for example, the server saved it but the response was lost), the form reloads the authenticated name list and reuses the matching canonical name. The expense payload is built from an explicit allowlist, excluding form-only controls, so retrying after those names are confirmed produces the same payload and keeps the same idempotency key. This avoids both duplicate name creation blocking the retry and a changed request hash causing a second expense.

`ingestionSource` is assigned by the server-side flow. A browser cannot label a manual request as CSV, OCR, AA, or SMS. `normalizeFinancialRecord` accepts the five source identifiers, and Expense/Income schemas share that enum. `createFutureProviderAdapter` is the server-side extension contract for AA/SMS: provider-specific mapping yields the canonical fields, while authenticated owner and fixed source override any provider-supplied identity/source. It makes no provider calls, is not registered as a route, and does not activate either integration. The legacy display `inputMode` is derived from the trusted source for manual/CSV/receipt flows, and the detail page renders the canonical source label.

Date inputs use the user's saved reporting timezone when present; the device IANA timezone is the fallback for profiles without a preference. Axios sends this zone in `X-Timezone`; auth middleware gives the authenticated user's saved preference precedence, validates the zone, and falls back to UTC. It is calendar context only, never identity or authorization. Date-only manual expense/income/receipt dates and CSV dates are stored as the UTC instant corresponding to midnight in that zone. A CSV job persists the timezone selected when queued so the worker uses the same calendar after the request ends. Dashboard periods, date filters, monthly AI facts, and annual/monthly analytics use timezone-aware boundaries and Mongo aggregation timezone operators. DST transitions therefore produce 23- or 25-hour local days instead of assuming every local day is 24 hours. React uses the same saved preference for date inputs, transaction grouping, and rendering. Changing the preference changes display/grouping, not existing timestamp instants.

The access JWT is held in a small frontend module variable, so it is not persisted across reloads or exposed through browser storage APIs. On reload, the protected app calls `/auth/refresh` with the HttpOnly refresh cookie, then stores the returned access token in memory. Axios adds the bearer token; on an expired-token 401, concurrent requests share one refresh request and retry once. Login and signup are checked against the exact configured Origin because they create the refresh cookie; refresh/logout are also origin-checked because they use that cookie. Refresh rotates the hashed token with a Mongo compare-and-swap. If the compare-and-swap loses to another refresh and the old hash is now in replay history, the active family is revoked; the same replay check runs when an old token arrives after rotation. The current schema retains only the latest ten old hashes, so replay detection for tokens older than that window is a known limitation. Logout revokes the refresh session and clears the HttpOnly cookie; if Mongo fails during revocation, the API still clears the cookie but responds with a specific 503 instead of falsely returning 204. React then clears local access state and warns that server-side revocation was not confirmed. If the API is unreachable with no response, React keeps the current session visible and lets the user retry, because an HttpOnly cookie cannot be removed from the browser without a server response. A token already issued remains valid until its short 15-minute expiry because access JWTs are stateless.

Login always runs bcrypt verification: if the identifier is unknown, it compares against a fixed dummy cost-10 hash and returns the same 401 message used for an incorrect password. This reduces response-time account enumeration, though network/database timing can never be made perfectly identical. Signup returns one generic 409 message whether the username or email conflicts, including a concurrent unique-index conflict; it does not disclose which account identifier exists. Login/signup database failures are logged through the safe logger, which records error type/code and request ID without the message or input values.

An identical retry with the same key returns the original record; reusing a key with a different normalized request returns 409. A different key whose canonical financial fingerprint already exists also returns 409 for manual entry. The database stores a one-way hash of the random idempotency key and an HMAC of the normalized request using the dedicated `IDEMPOTENCY_SECRET`. Production startup requires an independent secret of at least 32 characters, so JWT rotation does not change the request hash used to recognize a retry. Development retains a fallback for local setup. The fingerprint is not proof that two real-life purchases are the same; it only protects canonical exact matches. CSV/receipt likely matches are marked for review instead of silently merged.

**Why this design?** The backend owns validation, identity, and currency. React is not trusted to compute financial truth. A unique index closes the race where two requests pass an application-level “does it exist?” check at the same time.

**Interviewer asks:** “What if the database commits but the HTTP response is lost?” The client repeats the same idempotency key; the record stores only the key hash and a keyed request hash. The service returns the committed response. The database unique index is the final concurrency guard.

Manual income follows the same authenticated create/idempotency path but writes `Income` and its source enum. Both manual controllers check the same owner-scoped `duplicateDetection` service used by CSV and receipt confirmation. A near match is stored as a separate record with `needsReview=true` and shown in the Expenses/Income review UI; it is never silently merged. Both pass through `normalizeFinancialRecord` before persistence. This common boundary canonicalizes date, direction, positive amount, ISO-style currency code, merchant/reference, and exact SHA-256 fingerprint. CSV, manual entry, and confirmed OCR use the same exact and likely-match rules. A future AA/SMS adapter can use `createFutureProviderAdapter` to map consented provider payloads into this same record shape; the provider-specific consent and source orchestration are not implemented.

**Follow-up:** “Why SHA-256 if the key is random?” The key is an idempotency identifier, not a password; hashing prevents the raw key from appearing in the expense document/logs and SHA-256 is deterministic and collision-resistant for this purpose. It does not encrypt financial data.

## Income

```text
Income page → Add income form → Axios POST /api/income
→ auth middleware → income payload/source/category validation
→ owner-scoped category canonicalization → idempotency replay check
→ create Income (currency/source/date/notes) → response → row and totals render
```

Income is a separate model because it has a source enum and a different sign/type lifecycle from expense. CSV still parses into one normalized row and routes debit to Expense and credit to Income. The dashboard filters income by stored currency before summing; it never adds USD and INR as if they were the same unit.

Selecting an income row from Dashboard or Transactions now links to `/income?record=<id>` → the Income page calls owner-scoped `GET /api/income/:id` → on success it opens the existing edit dialog with that record's fields and removes the one-shot query parameter. A stale or unauthorized ID produces the API's safe not-found message instead of opening another user's data. Saving reuses the existing authenticated `PATCH /api/income/:id` flow; the Income page remains available for filtered history and delete/review actions.

CSV can also mark an imported credit as a likely cross-source duplicate. Income offers an “All review statuses / Needs review / Reviewed” filter; selecting the check action sends `PATCH /api/income/:id/review` → authenticated owner-scoped atomic update clears `needsReview` → refreshed row removes the warning. This records that the user inspected the candidate. It does not merge or delete either income record, which avoids silently losing legitimate repeated income.

The Income list clears rows after a failed cursor request, marks page totals as unavailable while filters reload, and provides a retry for aggregate totals. Category choices load separately; on failure the form preserves an existing category value, allows an explicitly uncategorized record, and offers a category retry. Review and delete actions are single-flight so repeated clicks do not race duplicate requests.

**Interviewer asks:** “Why not one Transaction model?” One model can work, but this archive already has an Expense collection and its frontend/routes. Separate collections preserve compatibility and keep source-specific validation simple. A later shared repository/service can unify reports without requiring one collection. A migration to Transaction is justified only if common transaction queries, reconciliation or cross-type constraints become dominant.

## Unified Transactions timeline

```text
Daily/Weekly/Monthly grouping or date preset → Transactions.jsx
→ transactionDateRange() uses the saved reporting timezone and returns inclusive YYYY-MM-DD bounds
→ Axios GET /api/expenses and/or /api/income with the same search/category/source/review/date filters and independent cursors
→ authenticated controllers parse date-only bounds in req.timeZone and scope every query to the JWT user
→ Mongo returns at most 20 rows per requested source and a continuation cursor
→ React merges the bounded pages, sorts them by date, groups for display, and requests matching aggregate totals separately
```

Grouping (Daily, Weekly, Monthly) changes only the timeline headings; it does not change the underlying expense/income model or fetch all history. Date presets (Today, Yesterday, This week, Last week, This month, Last month, Custom) change the API bounds. Weeks start Monday in the UI. Custom bounds can be supplied independently. The separate aggregate endpoint computes filtered totals server-side, keeping the summary correct even when the currently visible cursor page is only a slice of the result set. A page can contain up to 20 expenses plus 20 income rows because each model has its own cursor; the two streams are merged and sorted in the browser.

The aggregate endpoint groups totals by currency. If the selected filters match no records, it returns no currency rows; the UI distinguishes this successful empty result from loading or an API failure and displays zero totals in the user's preferred currency with a “no transactions match” explanation. It does not sum or convert transactions from different currencies.

Income rows preserve both meanings of “source”: the category label (when set), the income kind such as Salary/Freelance, and `ingestionSource` such as Manual/CSV. The backend recent-transaction mapper carries category and income kind separately, so Dashboard and the unified timeline do not substitute the income kind for the category.

The compact Add transaction dialog links to the existing `/add-expense` form when the user needs optional context Groups or wants to create a custom category inline. That route reuses the existing owner-scoped `/api/meta/groups` and `/api/meta/categories` flows; the common dialog remains the default path and no second backend implementation is introduced.

**Interviewer asks:** “Why calculate the preset in React?” It is calendar navigation, not financial calculation. The UI derives calendar-date strings in the user's reporting timezone; the backend independently validates and converts them to UTC boundaries before querying Mongo. Totals and authorization remain server-controlled. Keeping the date utility separately tested makes month/year boundaries and Monday week-start behavior deterministic.

## Goals

```text
Goals → Create goal → validated React form + Idempotency-Key
→ POST /api/goals → authenticated owner → server reads currency
→ Goal create → response contains derived progress/remaining/savings pace
→ React goal card shows the saved/target progress bar
```

Progress is `saved / target`, remaining is `max(target - saved, 0)`, and required periodic savings is derived from remaining amount and the backend's remaining-deadline calculation. The date control sends the selected calendar date as `YYYY-MM-DD`; the authenticated controller passes the user's saved reporting timezone (or validated device-zone fallback) to the validator, which stores the end-of-day instant plus that timezone on the goal. The goal card and edit form format the instant in its saved zone, so the chosen date remains stable across preference changes and DST. Legacy goals have no saved zone and retain their previous UTC interpretation. Editing another goal field omits an unchanged deadline, preventing an accidental timezone rewrite; changing the deadline intentionally stores the new selected date in the current reporting zone. The saved amount is not inferred from expenses; it is a user-entered goal contribution. This avoids pretending that money is in a separate savings account. Goal currency is stored when created, so changing the preferred currency does not silently reinterpret an old goal.

The Goals page clears its rows and pagination controls when a filtered page fails to load, rather than showing values from a prior status/page. If a contribution receives the server's stale-progress `409`, it closes the old-value dialog and reloads before asking the user to review again; if reload fails, the page reports that the latest amount is unavailable. Goal deletion disables repeat submissions while the owner-scoped request is pending.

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

The Categories page shows a loading state while `GET /api/meta/categories/manage` resolves. A failed load clears and hides any prior list until retry succeeds, so a stale owner-specific category list is not presented as current. Deleting a custom category first opens a confirmation dialog explaining that referenced financial records are preserved. The owner-scoped `DELETE` remains authoritative: if the category is still used, its 409 message stays in the dialog so the user can reassign records and retry. While deletion is pending, the dialog cannot be dismissed and all category delete controls are disabled; success closes the dialog and reloads the category list.

`Group` was already a real feature in the uploaded app. It remains because Trip/Work/Family is context grouping and is different from the Category classification. Removing a group must not delete any Expense documents. `Category` is not duplicated by a new Group hierarchy.

**Interviewer asks:** “Why store a string category rather than ObjectId reference on every expense?” That keeps old financial records readable when a custom category is removed/renamed and follows the existing schema. The tradeoff is that renames require a coordinated update if we later add rename support; the current UI does not rename categories.

## CSV import

```text
Import CSV → choose file → Preview
→ FormData(file) → POST /api/imports/csv/preview
→ auth + per-user rate limit → Multer disk temporary file (10 MB file cap, one file, one 16 KB mapping field, at most two multipart parts)
→ streaming parser previews headers/sample → API returns suggested mappings
→ React column mapping/date format/positive direction/number format controls
→ Confirm → FormData(file + JSON mapping) → POST /api/imports/csv/import
→ authenticated route/Multer → move validated upload from temp into backend/uploads/csv-imports
→ create CsvImport(QUEUED), return HTTP 202 with job ID
→ Mongo-backed worker claims PROCESSING atomically
→ bounded first-record sniff selects comma, semicolon or tab delimiter outside quoted fields; file is then parsed as a stream
→ streaming validation, 50,000-row / 200-column / 16,384-character field ceilings, 200-row DB batches
→ direction + selected decimal/grouping normalization + currency + category + merchant normalization
→ exact SHA fingerprints + cross-source candidates + sourceImportId provenance
→ ordered:false inserts → progress stored after completed batches → React polls owner-scoped GET /api/imports/csv?limit=10 while recent jobs are active → result/partial-result panel
```

Each upload is independently previewed and confirmed. The parser handles quoted commas, escaped quotes, embedded newlines, BOM, differing date formats, signed amounts, and debit/credit columns. Preview stops as soon as it sees data row 50,001 and returns HTTP 413, instead of parsing the rest of an oversized statement first. Import preflight enforces the same 50,000-row ceiling before any transaction write; the subsequent ingestion pass validates fields and reports malformed row numbers/reasons. The HTTP request returns after durable job metadata and the input file are saved. The React page polls the user's recent-job list while any item remains queued/processing, so a user may leave and return without losing the result. Import history now stays visible with explicit loading, empty, and retryable error states; superseded poll results are aborted so a slower old request cannot replace newer job status, and background polling keeps visible rows on screen. It shows terminal status, created/duplicate/failed counts, error text, and opens a previous result including failed-row reasons. Workers claim with a random lock token, refresh a 10-minute lease every 30 seconds, and verify ownership before each batch and terminal state update. Known transient Mongo connectivity/primary-transition failures retry at most three times with exponential backoff. A hidden `sourceImportId` lets a recovery attempt recognize rows created by its earlier attempt and reconstruct accurate counts instead of reporting them as unrelated duplicates. Completed batch progress is persisted. If the final retry fails during a batch, the UI marks counts as partial and warns that the interrupted batch may have partially saved. Exact fingerprints keep a later reimport from creating the same transaction twice. The current worker runs in the API process and expects persistent local disk; production multi-host operation should use shared object storage and separately deployed workers.

Upload and preview controllers return fixed generic responses for unexpected filesystem/database failures and log only sanitized error metadata. The worker exposes a message only for the explicit `CsvImportInputError` and parser error types; it does not infer “safe” messages by searching arbitrary exception text. Interview answer: “Error text is untrusted too. We classify known user-correctable failures with types and keep infrastructure errors generic so a path, query, or dependency detail cannot leak through the import status API.”

Multer's part-count limit needs a sentinel above the number of legitimate parts because the underlying Busboy emits `partsLimit` when that count is reached. CSV therefore permits the two expected parts (file + mapping) with `parts: 3`, while its one-file and one-field limits remain exact; receipt uses `parts: 2` to accept its one file while `files: 1` and `fields: 0` reject extras. The authenticated integration tests assert the rejected receipt reaches byte-signature validation and the two-part CSV reaches asynchronous processing, guarding against a silent off-by-one upload failure.

If a bank-provided category is mapped, the importer validates it against that user's available categories and preserves the canonical label. Otherwise, debit rows use the shared `categoryClassifier.js` rule set, also used for OCR text; unknown merchants/descriptions map to the existing `Other` category. This is a deterministic hint, not a learned model: users can review/edit the expense category, and rules can produce false positives. Interview answer: “We chose bounded rules for transparent behavior and no external data transfer; ambiguous classification should be reviewed rather than inferred by an LLM.”

Exact fingerprints are deterministic SHA-256 values. Same-source duplicate fingerprints are skipped. A likely match (same owner and direction-specific collection, currency, amount, within 24 hours, plus matching normalized merchant or reference) is retained with `needsReview=true`, not auto-deleted. If both records contain references and those references conflict, the candidate is rejected even when merchant names match. For ambiguous transactions this biases toward explicit review rather than accidentally erasing two legitimate purchases.

**Interviewer asks:** “Why stream if only 10 MB?” Streaming avoids coupling memory to file size and keeps the parser usable if limits change; a strict 10 MB cap and 50k-row ceiling still bound current work. Batches bound the number of Mongoose documents in memory. Large volumes need durable asynchronous import jobs, backpressure, and object storage.

**Follow-up:** “Can SHA alone identify a duplicate?” No. It hashes a selected canonical representation. If the representation omits a reference/time, two distinct purchases can share it. SHA does not resolve semantics; likely matches need amount/direction/currency/date/merchant/reference checks and human review.

When a CSV or receipt row is a likely match, it remains a separate expense with `needsReview=true`. Expenses UI filter `Needs review` → Axios GET `/api/expenses?review=true` → owner-scoped cursor query → React shows a warning badge and “I checked this possible duplicate” action → PATCH `/api/expenses/:id/review` → owner-scoped atomic update sets only `needsReview=false` → UI reloads the list. The button records that the user reviewed the match; it does not delete or merge either transaction. Exact duplicates are skipped/linked and reported separately during import/receipt confirmation.

The unified Transactions row links expense records to `/expenses/:id`; the detail screen loads through the shared authenticated Axios client. A transient load failure stays on that route and offers retry rather than redirecting to Dashboard, and an aborted request cannot replace the details after navigation to a different expense. Delete failures remain visible in the confirmation dialog with a retry path; raw errors are not logged to the browser console.

## Receipt OCR

```text
Upload Receipt → pick/drop image → browser checks supported MIME and <=5 MB
→ FormData(document) → POST /api/ocr/upload
→ auth + rate limit → Multer restricted disk upload → magic-byte signature check
→ create Receipt(UPLOADED) → HTTP 202 immediately
→ Mongo-backed worker atomically claims PROCESSING
→ Mindee request with 20s timeout → normalize fields/merchant/category
→ Receipt(PROCESSED) or bounded exponential retry / FAILED
→ React polls GET /api/ocr/:id for the open receipt and refreshes the visible history page every 2s while it contains UPLOADED/PROCESSING items; history reads abort when superseded and show loading, empty, and error/retry states
→ user reviews extracted fields → POST /api/ocr/:id/confirm
→ owner/category/idempotency/fingerprint checks → Expense create/link → React Expenses
```

Multer parses `multipart/form-data` and writes an untrusted upload to a randomly named file after validating an allowlisted MIME type; a second check verifies the JPEG/PNG/WebP signature. Multer is not permanent object storage. This version stores the source under `backend/uploads/receipts` (or `RECEIPT_STORAGE_PATH`) so a worker can process after the HTTP request. The path is never returned to the client. Account deletion attempts to remove each owned file.

OCR helps with cash transactions, item-level details, purchases not yet in a bank CSV, shared-expense verification, and reimbursement proof. CSV and OCR converge on normalized fields and the same merchant normalizer; OCR does not write an expense until the user reviews and confirms.

OCR still helps when bank CSV exists: cash purchases, receipts not yet posted by a bank, item-level details, reimbursements, shared purchases and proof for later review may exist only on paper. Mindee is the selected provider, not a universal winner. It offers receipt-oriented extraction; alternatives include other hosted OCR/expense extraction APIs or self-hosted OCR. Tradeoffs include field quality, language/receipt coverage, latency, cost, privacy, and operating a model. Mindee's current plan page describes page/credit billing and overage terms, but plans and prices can change; compare the account's actual contract before launch ([Mindee pricing](https://www.mindee.com/pricing), [plans documentation](https://docs.mindee.com/account-management/plans)). Its V1 error documentation identifies 401/403/404 as request/configuration errors, 429 as rate limiting, and 5xx/504 as service/time-out errors ([error management](https://developers.mindee.com/docs/error-management)). The worker retries network/timeout/429/5xx up to three attempts with backoff; other provider 4xx/config errors fail without retry. The UI lets the user retry a failed receipt.

Receipt review loads owner-visible categories through the existing meta endpoint. If that request fails, the UI reports the failure and offers retry while preserving the OCR-suggested category for review; backend category validation still decides whether confirmation can be saved. Receipt history ignores stale page responses, formats creation timestamps in the saved reporting timezone, and keeps existing rows visible during background polling. Retry OCR and receipt deletion are single-flight in React, and the delete dialog cannot be dismissed with Escape while a deletion request is pending. Deleting a receipt still uses the existing owner-scoped endpoint and does not delete a confirmed expense.

Receipt history → Delete → confirmation dialog → Axios DELETE `/api/ocr/:id` → authenticated owner query atomically changes an idle receipt to `DELETING` (processing/confirmation locks return 409) → backend removes the private image and receipt document → React removes it from history. A linked Expense is deliberately retained because deleting evidence is not the same as deleting a financial transaction. If file deletion fails, the receipt becomes `DELETE_FAILED`, records a safe retry message, remains visible with an enabled retry action, and appears in the attention feed. A stale `DELETING` row from a process crash also remains retryable and visible in the attention feed. If the image was already removed, retry treats a missing file as success and completes document cleanup.

The implementation retains the uploaded project's Mindee V1 expense-receipt endpoint (`.../v1/products/.../v5/predict`) and response shape. No API credential is available here to perform a provider smoke test, and Mindee documents a newer V2 receipt model. Before production credentials are enabled, verify this exact V1 model/endpoint against the account and choose a planned V2 migration if needed ([Mindee V2 receipt model](https://docs.mindee.com/use-cases/extraction-models/receipt)). This is an integration verification item, not a claim that provider access was live-tested.

**Interviewer asks:** “Why not run OCR in the upload request?” External OCR latency is variable. Returning 202 after durable receipt/job creation keeps HTTP worker capacity free and lets the UI poll. **Limitation:** the current worker runs inside the API process and claims Mongo documents; the local file directory must be persistent/shared. For multiple hosts, move files to S3-compatible object storage and run dedicated workers, then evaluate Redis/BullMQ if Mongo polling becomes the bottleneck.

## Dashboard and analytics

The Analytics navigation item opens `/analytics` → `Analytics.jsx` requests `GET /api/analytics/annual-cash-flow?year=…` and the existing category endpoint through the shared Axios client → auth middleware derives the user and resolves the saved IANA reporting timezone (or validated device timezone fallback) → controllers read the user's currency and run bounded Mongo aggregation pipelines on that user's Expense and Income records → a 12-month result is returned → React renders income/expense trends, net savings, totals and category spending. The client does not fetch transaction pages to calculate totals. Each month uses `netSavings = income - expenses`; savings rate is `null` when there is no recorded income. Date-only inputs/imports are converted to the corresponding UTC instant for midnight in the selected reporting timezone, and date filters/year/month aggregation use timezone-aware boundaries and Mongo timezone operators rather than the server machine's local timezone. DST calendar days can therefore be 23 or 25 hours; changing the preference changes calendar grouping/display but does not rewrite existing instants. Records with a different currency are excluded rather than incorrectly added without exchange-rate conversion. Dashboard and Analytics charts use CSS variables for series, labels, grids, and tooltips, so the saved dark/light theme preference applies to chart content as well as surrounding cards.

**Interviewer asks:** “Why calculate this in Mongo instead of React?” The server matches on authenticated owner, currency and selected-year date bounds, then returns at most 12 grouped rows. This keeps raw transaction history out of the browser and makes backend calculations the source of truth. The UI cancels stale requests when the selected year changes. Query plans and aggregation latency still need measurement against production-shaped data.

```text
Dashboard mount → Axios GET /api/dashboard/summary and /category-breakdown
→ JWT middleware supplies User ID
→ User currency → Expense aggregation (today/week/month/category) and bounded recent query
→ Income aggregation with same currency + Goal query
→ backend calculates net savings and savings rate → JSON summary
→ React KPI cards, chart, goal cards and recent rows; request failure shows an error state with retry instead of presenting zero totals as real data
```

The dashboard loads summary, category breakdown, budget, and annual cash flow in parallel. Its summary is required for trusted headline values; each secondary request can fail independently, leaving summary metrics visible while its own chart or budget panel displays a retryable state instead of making the entire page unavailable or implying the data is empty. React aborts all four requests when the page unmounts or a retry starts, and ignores the aborted result so stale responses cannot overwrite a newer screen state. Cancellation stops the browser from awaiting those requests; it does not guarantee that a server-side aggregation already in progress is canceled.

Recent rows display the persisted `ingestionSource` instead of inferring where a record came from. Missing provenance on older documents is labeled `Legacy source`; stored `SMS` or `ACCOUNT_AGGREGATOR` values may be rendered as provenance labels, but this does not add or imply a live SMS/AA connector.

The API does not fetch all history into React or Node to calculate totals. Indexes support user/currency/date recency, user/category/date, and income source/date query patterns. Search uses escaped text but an unanchored regex is not a scalable full-text search; introduce Mongo text/Atlas Search only when product usage requires it. Current dashboard totals show records in the profile currency and do not convert other-currency records.

The dashboard labels these as recorded financial summaries, not available account balance: this application has no account/wallet balance model and no live bank connection. Net savings is the selected-period income less expenses recorded in Trac; it is not proof of cash on hand.

**Interviewer asks:** “Why aggregation?” Mongo groups and sums matching indexed records near the database; returning totals is much smaller than transferring thousands of documents to Node. Aggregation still needs indexes and benchmarks; it is not automatically fast.

## Currency-aware budgets

```text
Dashboard → Set/Edit budget → React number form in preferred currency
→ Axios PUT /api/user/budget + access JWT
→ auth middleware resolves owner → settings controller validates amount
→ User stores amount plus weeklyBudgetCurrency/monthlyBudgetCurrency
→ response updates React state and budget card
```

Dashboard requests `GET /api/user/budget` and receives both amounts and their currency codes. If the preferred currency later changes, the backend first records the old currency for any legacy budget that did not yet have one. The dashboard compares spending with a budget only when the currency codes match; it does not perform a hidden FX conversion. Editing a differently denominated budget starts with a blank field so the user explicitly enters a new amount in the new preferred currency. The modal uses a required native number form with a zero minimum and the same maximum as the backend; the server remains authoritative and rejects non-finite, negative, or out-of-range values. A budget of zero remains valid.

**Interviewer asks:** “Why not convert the budget automatically?” Without an explicit FX source, rate timestamp, and conversion policy, conversion would imply false precision. Preserving the currency prevents silently changing the meaning of a user's amount. Currency conversion can be added later as a separately sourced feature.

## AI insights

```text
AI Assistant → type a question or choose a suggested question
→ Axios POST /api/ai/suggestions (question only; JWT)
→ per-user limiter → deterministic analytics for exact spend/income/net-savings questions
→ backend aiIntent maps supported personal intent to an allowlisted financial tool
→ backend derives owner from auth and aggregates Mongo facts
→ only requested bounded facts → one OpenRouter/Mistral explanation request
→ answer response → React SmartInsights answer card + VerifiedFinancialFacts
```

Suggested questions are local prompts, not an initial AI request; selecting one uses the same authenticated endpoint as typed questions. The current set includes current/previous-month spending, biggest expenses, overspending, goal affordability, and savings questions. AI requests are aborted when the page unmounts, and a late response cannot replace newer UI state, though browser cancellation cannot guarantee an already accepted server/provider operation stops immediately. For example, selecting “How much did I save last month?” reaches the deterministic net-savings intent and renders backend-computed previous-month facts without a model call.

The LLM never receives Mongo credentials, a query, or a caller-provided user ID. The authenticated request determines the owner. Backend `aiIntent.js` chooses a supported tool before the provider call; OpenRouter tool-calling is not used. Backend values are the source of truth; the model is asked only to explain them. Goal facts include their own currency. Their deadline is sent as a `YYYY-MM-DD` calendar date derived in the goal's saved deadline timezone, not as a UTC timestamp that can appear as the prior day. The verified-facts card renders this same date directly. User-authored goal titles stay in the authenticated API response for React but are removed from model context, so a malicious title cannot act as prompt instructions. Direct spend/income/net-savings questions about this month or last month use backend summary facts without an LLM call; an explicit “biggest expenses this month” lookup also calls the owner-scoped top-expense aggregation directly. Named-month, explicit-year, long-range, and transaction-detail requests are refused until matching tools exist, so a current/previous-month fact cannot be presented as another period. Unsupported questions fail closed unless they are clearly educational and non-personal.

Simple totals and the explicit current-month largest-expense lookup do not incur LLM calls. For explanatory questions, `aiIntent.js` chooses among four named read tools, with no user ID or database query arguments. A shared argument contract allows a bounded category name, a bounded goal-title phrase/horizon, or no arguments where appropriate. The controller and executor validate that contract, then execute services using the authenticated user ID and send only each tool's allowlisted bounded result to the model. For goal questions, the optional title phrase is matched with an escaped word-boundary expression inside the authenticated user's active goals; only matching goals and derived facts are returned, while goal titles are stripped before model context. OCR/CSV transaction descriptions and user-controlled goal/category labels do not enter LLM context: built-in category names come from a backend allowlist, and other category names are replaced with generated placeholders. The model is not trusted with figures: responses containing digit/numeric tokens or common spelled-out cardinal/ordinal number words are replaced by a deterministic answer or controlled verification message; verified facts are returned separately for React rendering. When the provider times out or returns malformed/empty content after facts are retrieved, the endpoint returns a deterministic fallback with those facts. The numeric check is conservative and does not prove qualitative model claims true, so evaluation remains necessary. OpenRouter retries timeout/network, 408, 429, 502, 503, and 504 errors within a bounded time budget; permanent 4xx errors are not retried. Structured logs capture returned token/cost/latency data when the provider supplies it; cost can be absent. Transaction search, recurring charges, arbitrary date ranges, model failover and evaluation datasets remain future work.

OpenRouter is a routing/API layer, not the language model itself; model availability, provider routing and per-token pricing vary. The default configured model is `mistralai/mistral-7b-instruct-v0.3`, centralized in `backend/src/config/aiModel.js` and overridable with `OPENROUTER_MODEL`. The model writes explanations only; deterministic backend intent selection avoids depending on provider tool-calling support. Provider availability and pricing still vary, so deployments should smoke-test their selected route and set budget limits ([OpenRouter pricing](https://openrouter.ai/pricing)). Mistral is one selected model family, not a claim of universal superiority, and OpenRouter keeps the provider API boundary replaceable.

**Interviewer asks:** “Can the LLM query Mongo?” No. `aiIntent.js` maps supported question patterns to a fixed tool name and bounded arguments before the LLM call. `aiFinancialTools.js` executes the selected tool, the controller supplies `req.user.id`, and `modelSafeToolResult` removes user-controlled labels while projecting fixed fact fields. The only model request for personal questions asks for a qualitative explanation of those facts. A malicious question or goal title remains untrusted data and cannot override the backend's owner scope.

## Pagination and indexes

Expense, Income, Goal and Receipt list endpoints cap page size at 100 (the UI requests 10–20) and use descending cursor pagination on `(date|createdAt, _id)`. The unified Transactions page fetches one bounded Expense page and one bounded Income page, tracks each cursor independently, and merges/sorts those rows in React; each screen page may contain up to 20 rows per source. If either request fails, it clears the rows so previously loaded results cannot appear to match the newly selected filters. React stores the cursor for each visited page and sends the next cursor to the API. Expense cursor predicates are composed with `$and`, so category/search/date/review filters remain in force on every page; a cursor must never replace a caller's date bounds. Cursor pagination avoids large skip offsets and reduces duplicates/skips as new records are inserted ahead of the current page. This list UI does not show an exact total count.

The unified Transactions page reports category-list failures with a retry action and still permits uncategorized entry. Manual creation reuses the existing authenticated, idempotent Expense/Income endpoints; duplicate-review actions are single-flight so repeated clicks cannot race the same record update.

The legacy Expenses management page uses the same bounded cursor API. A failed list request clears rows and pagination; category/group options load separately with a retry state, and review/delete controls prevent duplicate submissions while their request is pending.

The detailed expense editor fetches its category and group options independently from `/meta/categories` and `/meta/groups`. If either lookup fails, the editor keeps the expense's current value visible and offers a retry without blocking unrelated edits. Its expense-detail request is aborted when the route ID changes or the page unmounts, preventing a slow prior response from replacing the newly selected expense. Save still goes through the authenticated `PUT /expenses/:id` route, where backend validation remains authoritative. Manual expense creation reports a human-readable failure without logging the Axios request/error object, which can contain sensitive request details.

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
- AA and SMS are not live. `createFutureProviderAdapter` defines the mapping seam and enforces trusted owner/source fields before normalization; a real connector still needs provider-specific consent/authentication, source orchestration, and the shared duplicate/persistence path. It must never bypass owner authorization.

## Header attention center

The authenticated shell loads `/api/dashboard/attention` after session restoration and when the user navigates between pages. The bearer token is attached by the shared Axios client. `GET /api/dashboard/attention` passes through JWT authentication; `attentionController` derives the owner from `req.user.id` and runs owner-scoped expense/income review counts, failed CSV lookup/counts, and an aggregation of processed-but-unconfirmed or failed receipts. The backend returns a small list of counts and links, never financial amounts, receipt OCR text, internal file paths, or CSV parser errors. React displays the unresolved total on the Bell button and gives links into the existing review/import/receipt flows. Loading, error/retry, and caught-up states are rendered explicitly.

This is a derived attention feed rather than a notification ledger: dismissing the panel does not mutate a record and counts disappear when the underlying issue is resolved. Failed CSV rows are indexed by `(user,status,updatedAt,_id)`; transaction review queries by `(user,needsReview,date,_id)`; receipt state aggregation uses `(user,status,confirmedExpense)`. The one-time index rollout command is `npm run migrate:attention-indexes`.

Production connects with Mongoose `autoIndex: false`. Release automation first runs the data-aware migrations (identity, currency, and normalized category/group keys), then query-specific index migrations, and finally `migrate:schema-indexes`. That last command calls `createIndexes()` for each current domain model in sequence; it creates declared indexes and never drops records or silently synchronizes away indexes. A uniqueness conflict stops deployment for investigation. Development and CI retain Mongoose automatic index creation so disposable databases are convenient. The rate-limit TTL index is managed by the same explicit production migration, not created as a side effect of API startup.

**Interviewer asks:** “Why disable `autoIndex` only in production?” Index builds can use CPU, memory, I/O, and locks; deploying an application should not unexpectedly perform those operations on a live financial database. Development/test databases are disposable and benefit from automatic schema indexes. Production index creation is reviewed and sequenced after data normalization, while the running API starts only after that release step succeeds.

**Interviewer asks:** “Why not store Notification documents?” The first user need is to surface durable unresolved work that already exists in transaction and job records. Derived items cannot drift out of sync with those states and avoid duplicated lifecycle/read-state complexity. If the product later needs delivery history, read receipts, preferences or push notifications, a separately modeled notification/outbox workflow would be justified.

## Observability: API and database latency

The request middleware creates a UUID request ID, returns it in `X-Request-ID`, and writes one structured completion record with HTTP method, Express route template, status, and elapsed milliseconds. It never records the query string or body. Controller failures use the safe logger, which omits error messages and stack traces because driver errors can contain user input.

After Mongo connects, `createMongoCommandMetrics` listens to driver `commandSucceeded` and `commandFailed` events (`monitorCommands: true`). It aggregates counts, failures, average/max duration, and fixed latency buckets in memory, then emits a bounded per-command summary every minute. It does not retain or log command documents, filters, replies, database names, or account data. Shutdown flushes the final window and removes the listeners. This is useful for spotting slow `find`, `aggregate`, and write operations in a single instance without creating high-cardinality metrics for each query.

```text
HTTP request → request ID + route/status/duration log
Mongo driver command → duration/error sample → bounded in-process window
→ periodic `mongodb_command_latency_window` summary → operator log pipeline
```

**Tradeoffs and limits:** samples are process-local and reset on restart. Multi-instance summaries need an external log/metrics backend to aggregate; Mongo command samples are not yet correlated to one HTTP request. Add tracing/metrics infrastructure only when deployment and operational requirements justify it. The unit test injects Mongo driver events and verifies aggregation, bounds, listener cleanup, and omission of fake private query contents.

## Liveness and readiness

The container health check calls `GET /health/ready`. This endpoint returns `200` only when MongoDB is connected and both in-process job loops (receipt OCR and CSV import) have started and have not exited; it returns `503` during startup/shutdown or if a worker stops. Its JSON reports each dependency state without exposing connection strings, job data, or account information. `GET /health/live` only confirms that the Node process can answer HTTP; it does not claim MongoDB or workers are usable.

```text
Container/orchestrator → /health/live (process responds?)
                      → /health/ready (Mongo + receipt worker + CSV worker ready?)
                      → route traffic only while ready
```

This is a single-process readiness signal, not a worker heartbeat or queue-depth SLO. Workers currently retry transient poll failures internally; Mongo connection state is checked separately. If workers move to dedicated processes, readiness should be split by role and monitored by the deployment platform.

Protected-shell startup follows the same distinction between authentication and availability: a confirmed `401` clears the in-memory access token and returns to login; a network or server error during profile/currency restoration preserves the token and lets page-level retryable errors report the outage. The owner-scoped profile response seeds the preferred currency in local UI state before the separate currency endpoint runs, so a transient settings failure cannot leave an older cached currency in new-entry controls. A temporary backend failure must not be treated as proof that the user's session is invalid.
