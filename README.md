# Trac personal finance tracker

Trac is an existing React/Vite + Express/Mongoose application being evolved as a modular monolith. This repository documents both the uploaded baseline and changes made to it; the app does not include live Account Aggregator or SMS integrations.

## Implemented in this working copy

- Account registration/login, short-lived access JWTs, rotated HttpOnly refresh cookies, logout, profile, password and currency preferences.
- Owner-scoped expense and income CRUD, categories, context groups, goals, cursor pagination, idempotent create requests, and server-calculated summaries.
- CSV preview, column mapping, validation, streaming parse, bounded writes, exact duplicate detection, likely-duplicate review, and row-level result reporting. Confirmed imports are Mongo-backed background jobs with frontend polling and owner-scoped history.
- Receipt upload and OCR review using Mindee when configured. Upload returns promptly; a Mongo-backed worker records states, retries transient provider failures, and requires user confirmation before creating an expense.
- Dashboard and analytics aggregation in MongoDB; AI answers simple totals deterministically and sends only bounded backend-derived facts to OpenRouter for explanations.

The receipt/CSV workers and queued files use local persistent storage in this version, so do not scale the API to multiple hosts without shared object storage and separately scaled workers. Sensitive endpoint rate limits use shared atomic Mongo counters. GitHub Actions runs backend tests with MongoDB, frontend lint, and a production build; automated deployment/CD, backups, external error tracking, and live AA/SMS adapters are not configured. Redis caching is intentionally not configured without a measured cache need.

## Architecture and learning guide

- [Initial archive audit](docs/INITIAL_AUDIT.md) shows what was actually present before implementation.
- [Current architecture and status](docs/ARCHITECTURE_STATUS.md) separates uploaded CURRENT, IMPLEMENTED NOW, ARCHITECTURALLY READY, and FUTURE work, and explains models, indexes, and migrations.
- [End-to-end flows and interview notes](docs/FEATURE_FLOWS_AND_INTERVIEW.md) trace major UI actions through Axios, routes, middleware, controllers, services, database/providers, and back to React, with tradeoffs and interview follow-ups.
- [Database migration steps](backend/scripts/README.md) lists one-time, backup-required index and currency migrations.
- [Single-host container deployment](docs/DEPLOYMENT.md) explains the Docker image, Compose services, persistent files, reverse-proxy boundary, and migration steps.

## Run locally

Requirements: a supported Node.js release, npm, and MongoDB. Install dependencies separately:

```sh
cd backend
npm install
```

Create `backend/.env` using [backend/.env.example](backend/.env.example), then start the API:

```sh
npm run dev
```

In another terminal:

```sh
cd frontend
npm install
npm run dev
```

The Vite app calls `http://localhost:5001/api` in development. For a single-host production-style container setup, follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). For a manual deployment, build the frontend with `npm run build` from `frontend/` and configure the API host, MongoDB, a JWT secret and independent `IDEMPOTENCY_SECRET` (each at least 32 characters), CORS origin, and persistent receipt/CSV job storage. The backend serves `frontend/dist` when `NODE_ENV=production`.

`MINDEE_API_KEY` enables OCR; `OPENROUTER_API_KEY` enables explanatory AI responses. If either provider is absent, its feature reports that it is unavailable. Neither integration uses fake responses. `OPENROUTER_MODEL` can select a model. Never commit real secrets.

## Important data and operation notes

- Financial amounts are stored as currency amounts with a currency code. Changing a user's preferred currency affects new records; it does not convert history.
- Income and Expense are separate collections because they have different validation and lifecycles. CSV normalizes both directions into a shared row shape before choosing a model.
- The 15-minute access token stays in frontend module memory; page reloads restore it through the rotating HttpOnly refresh cookie. Logout revokes the refresh session, while any already-issued access token can remain valid for up to 15 minutes. Refresh-token replay detection revokes a family when a token from the last ten rotations is reused; older token hashes are not retained.
- Account deletion sets a tombstone before cleanup, blocks new authenticated operations, cancels queued CSV imports, and returns `409` while a receipt or CSV worker is already processing. Retry deletion after active processing finishes; storage cleanup failures also leave the tombstone so deletion can be retried.
- Exact fingerprints identify exact canonical matches. Cross-source near matches are surfaced for user review; they are not silently merged.
- Goals track user-entered saved amounts. They are not a bank balance or verified savings account.
- CSV import has a 10 MB file limit, 50,000 data-row limit, 200-column row limit, and 16,384-character field limit; it runs in a Mongo-backed worker in bounded batches. Its input file is kept on local persistent disk while processing; production multi-host deployment requires shared object storage and separately scaled workers. Split larger statements.
- Receipt upload accepts JPEG, PNG, and WebP up to 5 MB. OCR suggestions are untrusted until the user reviews and confirms them.
- MongoDB connection is required for the API to start. `/health/live` reports process liveness; `/health/ready` also checks MongoDB readiness.
- Production security headers include a restrictive same-origin CSP and HSTS. If deployed behind a reverse proxy, set `TRUST_PROXY_HOPS` to the exact trusted proxy count; keep it `0` when Node receives client connections directly.
- AA, SMS ingestion, forecasting, anomaly detection, distributed workers/object storage, Redis caching, and external observability are future work, not implemented integrations.

## Verification

Backend unit tests:

```sh
cd backend
npm test
```

The unit suite covers goal calculations, CSV parsing/date/amount normalization, merchant normalization and category hints, image signatures, AI intent and deterministic answers, refresh-token rotation conflict handling, idempotency validation, income validation, and fingerprints. The opt-in Mongo-backed security test is skipped unless `MONGODB_TEST_URI` is set; it still needs to run in an environment with installed backend dependencies. A production frontend build and visual/runtime review also remain.

The GitHub Actions workflow at `.github/workflows/ci.yml` installs both lockfiles, runs the backend unit suite, and builds the frontend for pushes and pull requests. It does not deploy the application.
