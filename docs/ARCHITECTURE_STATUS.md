# FinTrack evolution: status and architecture

This document records the uploaded application as found and the changes made in this implementation. Attached request text is treated as product requirements; it does not describe features that were already present.

## Status labels

| Label | Meaning |
| --- | --- |
| CURRENT (uploaded) | Behavior present in `Trac-AI-Expense-Tracker-main.zip` before edits |
| IMPLEMENTED NOW | Added or corrected in this working copy |
| ARCHITECTURALLY READY | Extension direction exists, but no live adapter or deployment is claimed |
| FUTURE | Not implemented in this working copy |

## What the uploaded project contained

The uploaded Trac project is the source of truth. It is a React/Vite frontend and an Express/Mongoose backend backed by MongoDB. Its original financial storage centered on `Expense`, with `User`, `Category`, and a separate `Group` model. It had sign-up/login with a seven-day JWT, manual expense entry, a dashboard and charts, settings, a Mindee receipt endpoint, and an OpenRouter/Mistral suggestions endpoint.

The original receipt endpoint called Mindee while holding the HTTP request open, accepted an unauthenticated in-memory Multer upload without a size limit, and returned raw OCR output. The frontend then copied a few fields into local storage for a later manual expense form. There was no receipt record or OCR job state. The AI endpoint trusted up to 20 expense objects sent by React instead of loading controlled facts itself. Expense history returned every record. The CSV import mentioned by the request was not implemented. There were no income or goal models. Some category/group lookups deleted unused documents, and owner fields/indexes were inconsistent.

The separately uploaded Sprint 4 backend is not part of this project: it uses a different backend/database stack. No code from it is merged into Trac.

## Current-to-implemented matrix

| Feature | CURRENT (uploaded) | IMPLEMENTED NOW | FUTURE / LIMIT |
| --- | --- | --- | --- |
| Frontend | React/Vite, Dashboard, Expenses, Settings, Insights, receipt upload | Income, Goals, Categories, dedicated Analytics (income/expense/net-savings charts), CSV workflow, reviewable Receipt flow; Expenses now use cursor pages; receipt upload is now directly reachable from desktop/mobile navigation; route-level `React.lazy` chunks and accessible Suspense loading state | Visual QA in a live browser remains pending; production build output still has a large shared entry chunk, though it is below Vite's 500 kB warning threshold |
| Authentication | JWT in local storage, seven-day expiry, no refresh rotation | Fifteen-minute HS256 access token held in JavaScript module memory; random opaque refresh token stored as SHA-256 hash, rotated in an HttpOnly SameSite cookie; browser reload restores session through refresh; logout revokes; password changes revoke sessions; account deletion sets a tombstone, blocks new authenticated operations, uses expiring Mongo-backed leases to drain uploads that passed auth before tombstoning, cancels queued imports, waits for active workers, then removes receipt/CSV files and user data; opt-in Mongo-backed integration tests cover invalid/expired access tokens, owner isolation, successful refresh rotation/replay revocation, and upload lease drain/tombstone fencing | Memory token has no backend revoke until its 15-minute expiry; worker retry/cancellation edges and production CSRF/CORS review remain |
| Expenses | User-owned `Expense`, manual create/list/edit/delete; list loaded all records | Whitelisted validation, authenticated owner-scoped query, category ownership checks, explicit currency, SHA-256 exact fingerprint, idempotency-key creation, cursor pagination, search/category/group/date/review filters; cursor predicates preserve active filters; shared exact/likely duplicate rules flag manual, CSV and receipt records for review; Mongo-backed HTTP integration coverage verifies owner scoping and rejects mass assignment of ownership, currency, review, ingestion provenance and idempotency metadata; input mode is create-only | No bulk API |
| Income | Not present | Separate `Income` model and CRUD, sources, currency, category, filters and cursor pagination, idempotency, fingerprint; shared duplicate service flags manual and CSV likely matches for owner-scoped review UI; currency/source/category/date indexes match aggregation and cursor filters; Mongo-backed HTTP integration verifies owner scoping, protected ingestion/idempotency fields, fingerprint regeneration and review behavior | Apply the one-time `migrate:income-indexes` script before release and validate plans with `explain()`; review acknowledges candidates without merging/deleting. Separate `Income` and `Expense` is an intentional fit for the uploaded app |
| Goals | Not present | Separate owner-scoped Goal, server-derived progress/remaining/monthly/weekly amount, deadlines, completion, pagination, saved-amount editing, idempotent creation, currency preserved on each goal | Goal calculations are not investments or bank balance and do not imply cash actually exists |
| Category | Existing custom Category; global unique name index, destructive cleanup | Built-ins plus owner custom categories, case-insensitive per-user uniqueness, Category management UI, protected deletion while referenced, canonical casing, owner-scoped validation for Expense/Income/CSV/Receipt | One-time category index/data migration must run before deployment |
| Group | Existing Trip/Work/Family style grouping, inconsistent owner fields/indexes | Kept as distinct expense context/grouping; fixed ownership and per-user uniqueness; deleting a group never deletes expenses | One-time group index migration required |
| CSV | Not implemented | Multer temporary upload with file, part, field-count and mapping-size limits; 10 MB limit; streaming parser limits rows to 200 columns and fields to 16,384 characters; column/date/direction mapping; bounded 200-row write batches; 50k-row ceiling; row errors; exact/likely duplicate report; shared merchant normalization and SHA fingerprint; known-description category hints through the shared rule classifier when the statement has no category (unknown descriptions use `Other`); confirmed imports create Mongo-backed jobs and return 202; authenticated paginated history/status endpoints and React polling; workers use a tokenized 10-minute lease, non-overlapping 30-second heartbeat, and verify ownership before each DB batch; transient Mongo failures retry up to three attempts with exponential backoff; import-created rows retain hidden import provenance so recovery can recount them; completed batch counters are saved for UI progress | Input files require persistent local disk shared with the API worker. Multi-host production needs shared object storage and separately scaled workers. If the final retry fails during a batch, displayed counts reflect the last fully saved batch; rows from the interrupted batch may have partially saved, but exact fingerprints make reimport safe |
| Receipt OCR | Unauthenticated synchronous Mindee request; no Receipt model | Authenticated 5 MB image upload with MIME + signature checks; Mongo Receipt states; background worker with per-claim token fencing and heartbeat; timeout/error classification, bounded retries/backoff, poll/list/retry/delete UI; owner-scoped deletion removes the stored image while retaining any confirmed expense; OCR review and explicit confirmation; shared merchant normalization and duplicate checks; shared category hints from receipt text | Job queue is Mongo-backed and worker runs in API process; image is on local persistent disk. Multi-host scaling requires shared object storage plus dedicated workers/queue |
| AI | Browser sent raw expense array; endpoint interpolated it into prompt | User ID comes only from auth middleware. Deterministic spend/income/net answers support explicit current- or previous-month periods without an LLM call. Other questions can select three allowlisted backend tools (monthly summary, category comparison, goals); goal tool can request a bounded horizon and returns a backend-computed scenario from three complete months, including insufficient-history/currency-mismatch handling. Named-month, explicit-year, long-range and transaction-detail requests fail closed until matching tools exist. Malformed/unsupported tools are rejected before explanation, and personal questions without tool facts fail closed. Numeric claims in tool-based prose are rejected, including common spelled-out cardinal/ordinal values; bounded backend facts are returned separately for the UI to render. Clearly general educational questions can receive a non-personal explanation. Provider calls retry selected transient network/timeout and HTTP 408/429/502/503/504 failures up to three attempts, with 400/800 ms delays, a 15-second per-attempt timeout and a 30-second per-call budget; permanent errors are not retried. Token/cost/latency structured logs are recorded when usage is returned. Offline evaluation tests cover tool argument/owner boundaries, prompt injection placement, raw transaction refusal, and unsupported numeric claims | Scenario is historical, not a guarantee or verified cash balance. No transaction search, recurring-charge or arbitrary historical cash-flow period reports. Numeric claim checking is conservative, not a truth guarantee; qualitative hallucinations still need model-level evaluation. Tests use mocked provider responses; no live-model evaluation or configured model failover |
| Analytics | Several handlers loaded all yearly expenses into Node; charts were expense-only; day/month windows depended on server-local timezone | Dashboard and chart summaries use Mongo aggregation; annual cash-flow endpoint groups income and expenses into 12 monthly buckets, computes net savings server-side and scopes records by authenticated owner/current currency; daily/month/year windows and date-only filters now use explicit UTC boundaries; React displays yearly category spending | Cache is intentionally not added; benchmark before using Redis for analytics; historical records in other currencies are not converted; local-time reports require a user timezone preference |
| Security | No request limit on JSON; OCR public; expense update mass-assigned body; database startup error swallowed | JSON 1 MB cap, CORS allowlist, exact Origin validation on login/signup cookie creation and refresh/logout cookie use, production CSP/HSTS, explicit trusted-proxy hop config, request IDs/structured access log, readiness/liveness, auth on receipts, strict owner query, whitelisted expense updates, login/upload/AI rate limits backed by atomic shared Mongo counters with hashed bucket IDs and TTL cleanup, DB startup fail-fast, safe error logs omit messages/stacks/query data; opt-in Mongo-backed tests cover invalid/expired JWTs, cross-owner access/deletion, and shared limits across independent API instances | Shared counters add a small Mongo write to limited requests and fail closed with 503 if unavailable; for substantially higher limiter throughput, benchmark Redis or an API gateway. No Helmet package is installed; headers are explicit. CSV errors are mapped by typed input errors so internal filesystem/database details are not returned; account deletion races, dependency audit and production TLS/proxy review remain |
| Observability | `console` messages | Request ID and structured HTTP logs without query/body data; health/readiness routes; OCR latency/failure and periodic Mongo queue-depth logs; OpenRouter token/cost/latency logs when provider usage is returned | No external error tracking, histogram/DB latency tracing, or metrics dashboard |
| Deployment | No production pipeline found in uploaded app | GitHub Actions CI installs each committed lockfile, runs backend unit plus Mongo integration tests against disposable MongoDB 7, runs frontend ESLint and a production build on push/PR; Dockerfile and Compose provide a single-host, non-root app image, private authenticated MongoDB, persistent upload volumes, health checks and bounded shutdown; SIGTERM/SIGINT drains requests/workers and closes MongoDB | Automated CD, production hosting, backups, Mongo replica-set policy, managed secret storage, load benchmarks and object storage remain deployment responsibilities. Do not scale this image to multiple API hosts; workers/files are local. Redis caching is not configured |
| AA / SMS | Not present | No live integration or simulated data; shared ingestion-source constants, normalized record contract, and Expense/Income provenance enums accept `ACCOUNT_AGGREGATOR` and `SMS`; no API endpoint or adapter is exposed | Add provider-specific auth/consent adapters and real-source orchestration only after choosing a consented provider |

## Actual architecture now

```text
React/Vite
  ├─ Income / Goals / Categories / Expenses / CSV / Receipt / Insights
  └─ Axios (JWT access header; HttpOnly refresh cookie)
       ↓
Express routes → auth/rate-limit/upload middleware → controllers
       ↓
Domain services → Mongoose models → MongoDB
       ├─ Expense + Income + Goal + Category + Group + User + RefreshSession
       ├─ Receipt records act as persistent OCR jobs; API-process worker claims work atomically
       └─ CsvImport records track mapped import state/result; API-process worker claims imports atomically

CSV / Manual / Receipt → `normalizeFinancialRecord` canonical direction/date/amount/currency/merchant/reference
    → SHA-256 fingerprint + likely duplicate review → Expense/Income

Receipt → restricted Multer disk upload → Receipt(UPLOADED)
    → worker claims PROCESSING with lease token → heartbeat extends lease → Mindee (bounded timeout/retries)
    → extracted normalized fields + canonical merchant → PROCESSED
    → React review → scoped confirm → Expense

CSV → Multer temp upload + preview → user mapping → move to backend/uploads/csv-imports
    → CsvImport(QUEUED), HTTP 202 → worker streams/batches → sourceImportId enables crash-safe recounts
    → transient Mongo errors retry at most three times with backoff → progress/result persisted
    → owner-scoped polling endpoint → React result/error history

AI question → auth → deterministic intent answer OR OpenRouter tool selection
    → allowlisted backend tool → service/aggregation scoped to authenticated user
    → only selected structured facts → OpenRouter explanation → React
```

`Expense` and `Income` remain separate documents because their source/type fields, validation, and lifecycle differ in the existing app. `normalizeFinancialRecord` is the shared pure normalization boundary for manual expense/income, CSV rows and confirmed OCR receipts. It returns one canonical in-process record before the controller/importer writes the matching collection. A future AA/SMS adapter can map provider data to this contract after consent/authentication; the live adapters and shared asynchronous persistence orchestration remain future work. Source names accepted by the contract are extension points only and do not create a live connector.

## Data model and constraints

| Model | Relationship / storage choice | Important enforcement |
| --- | --- | --- |
| User | Root document; other records store ObjectId references; weekly/monthly budgets retain their own currency codes | lowercased unique username/email indexes; password excluded from default reads; auth middleware resolves owner; changing preferred currency pins legacy budget currency before the change |
| Expense | Referenced `user`; category/group stored as labels to retain history if a label changes; hidden CSV import reference is optional provenance | Mongoose validation, scoped controller queries, `(user,currency,date,_id)` and query-specific indexes, unique partial fingerprint/idempotency indexes |
| Income | Referenced `user`; source is an enum; optional Category label; hidden CSV import reference is optional provenance | owner-scoped query, source enum, cursor index, unique partial idempotency/fingerprint indexes |
| Goal | Referenced `user`; currency stored on the goal | target/saved validation, status enum, user/status/deadline indexes; progress is derived, not persisted |
| Category | Referenced owner; labels not referenced from each transaction | unique `(createdBy,nameKey)` index; default category labels are code constants; delete blocked while referenced |
| Group | Referenced owner; context label on expense | unique `(createdBy,nameKey)` index; distinct from classification Category |
| Receipt | Referenced owner and optional confirmed Expense; extracted OCR fields embedded because they belong to one receipt | state enum, atomic worker claim, owner-scoped read/confirm, job and owner-created indexes; private disk path excluded from reads |
| CsvImport | Referenced owner; bounded result embedded, mapping and private file path hidden by default | state enum, atomic worker claim, owner-scoped history/status, queue and owner-created indexes; file removed at terminal state |
| RefreshSession | Referenced User; hashes only, rotating one family at a time | unique token hash, TTL on expiry, old hashes retained briefly for reuse detection and family revocation |

MongoDB provides document atomicity, unique indexes, and server-side aggregation. Mongoose adds schema casting/validation and model APIs. Application code enforces ownership and cross-document rules; those checks do not replace unique indexes. Financial models validate currency against the app's `SUPPORTED_CURRENCIES` allowlist, and the ingestion normalizer applies the same check before fingerprinting. This app uses references for user-owned records and embeds only small receipt extraction data. PostgreSQL would be a reasonable alternative for stronger relational constraints and ad hoc joins, but changing database technology is not justified by this project's current shape.

## Required one-time database migrations

Take a backup and run migrations during a deployment window before relying on the new schemas/indexes. See [`backend/scripts/README.md`](../backend/scripts/README.md). Migrations detect likely duplicate identity/category/group collisions and do not delete user data. They also assign a currency to legacy expenses/goals based on the owner's current preference; they do not perform exchange-rate conversion.
