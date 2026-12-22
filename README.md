# Trac — Personal Finance, Clearly Explained

![CI](https://github.com/M-Arsalan-S/Trac---AI-Expense-Tracker/actions/workflows/ci.yml/badge.svg)

**Trac is a personal finance app for recording income and expenses, tracking goals, and understanding spending with backend-calculated analytics and AI explanations.**

**Live demo:** `https://your-deployed-demo.example.com` (not deployed yet)

| Dashboard | Transactions | AI Assistant |
| --- | --- | --- |
| `docs/screenshots/dashboard.png` | `docs/screenshots/transactions.png` | `docs/screenshots/assistant.png` |

## Features

- Account signup/login with short-lived access tokens and rotating HttpOnly refresh sessions.
- Owner-scoped expense and income records, searchable cursor-paginated lists, and idempotent expense creation.
- User categories, financial goals, weekly/monthly budgets, and dashboard attention states.
- CSV preview, column mapping, normalized import, duplicate review, and saved asynchronous job results.
- Receipt image upload, asynchronous OCR when Mindee is configured, review of extracted fields, and explicit confirmation before expense creation.
- MongoDB-backed dashboard summaries and annual/category analytics.
- AI questions answered from deterministic analytics or a backend-selected financial tool. An optional OpenRouter or Groq model explains bounded server-calculated facts without querying MongoDB.
- Responsive React interface with dashboard, transactions, income, goals, analytics, import, receipt review, settings, and AI assistant pages.

## Architecture

```mermaid
flowchart LR
  U[User] --> R[React + Vite]
  R -->|Axios + JWT| E[Express API]
  E --> A[Auth and owner-scoped controllers]
  A --> S[Services and validation]
  S --> M[(MongoDB + Mongoose)]
  R -->|CSV upload| C[CSV import job]
  R -->|Receipt upload| O[Receipt OCR job]
  C --> W[Background workers]
  O --> W
  W --> M
  W --> X[Mindee OCR, when configured]
  R -->|Question| I[AI intent selector]
  I --> S
  I --> L[OpenRouter / Mistral explanation]
  S --> L
  L --> R
```

Trac is a modular monolith: Express routes authenticate requests, controllers validate and coordinate work, services hold financial rules, and Mongoose accesses MongoDB. The LLM never receives database credentials, queries, or a user ID. `aiIntent.js` chooses from supported tools; the authenticated backend executes them and sends only bounded facts to Mistral for explanation. Exact totals use deterministic backend answers.

Refresh tokens are stored as hashes and rotated on refresh. Reuse detection revokes the token family. CSV and receipt jobs persist their states in MongoDB; workers claim jobs with leases so retries and worker restarts do not depend on the browser staying open. CSV and receipt files currently use local disk storage.

## Technology

React, Vite, Axios, Tailwind/DaisyUI, Recharts, Node.js, Express 4, MongoDB, Mongoose 7, JWT, bcrypt, Multer, Mindee OCR (optional), OpenRouter/Mistral (optional), Node test runner, and GitHub Actions.

## Run locally

Requirements: Node.js 22+, npm, and a local MongoDB service. Copy `backend/.env.example` to `backend/.env` and set local MongoDB plus development-only secrets.

```powershell
npm ci --prefix backend
npm ci --prefix frontend
# Terminal 1
npm run dev --prefix backend
# Terminal 2
npm run dev --prefix frontend
```

Open the Vite URL (usually `http://localhost:5173`). Optional Mindee and AI provider credentials enable their external services. Core manual entry, analytics, and deterministic answers remain available without them.

## Tests and checks

```powershell
$env:MONGODB_TEST_URI = "mongodb://127.0.0.1:27017"
npm test --prefix backend
npm test --prefix frontend
npm run lint --prefix frontend
npm run build --prefix frontend
```

CI runs backend tests against a temporary MongoDB service, frontend tests/lint/build, and a container build. The performance benchmark and browser signup-to-dashboard E2E are documented as follow-up work until their local database-backed run has been recorded.

## Deployment and operations

Review [deployment steps](docs/DEPLOYMENT.md), [architecture](ARCHITECTURE.md), [testing](TESTING.md), [AI evaluation](AI_EVALUATION.md), and [known limitations](KNOWN_LIMITATIONS.md). AA and SMS connectors are not live integrations. Benchmark results are not published until the reproducible procedure in [docs/PERFORMANCE.md](docs/PERFORMANCE.md) has been run on a named machine.
