# Repository audit

Baseline branch main, HEAD d11b769, with substantial modified and untracked
work. The checkpoint is local and existing changes were preserved. The
working tree includes changes to backend services, workers, API routes,
frontend pages, tests, dependency manifests and documentation. The separate
continuum directory is outside this work.

## Evidence inventory

| Area | Existing implementation | Tests and evidence | Status and remaining work |
| --- | --- | --- | --- |
| Frontend | React/Vite pages for dashboard, transactions, income, goals, imports, receipts, analytics, assistant and settings | frontend utility tests, lint and production build | Partially verified. Browser journeys and responsive checks remain. |
| Backend APIs | Express routes, controllers, services and Mongo-backed workers | selected functional run 160/160 and focused run 43/43 | Partially verified. Full CI not run. |
| Authentication | JWT, password hashing, refresh sessions | auth and refresh-session tests | Implemented; full security assessment outside this evaluation. |
| MongoDB | Mongoose models, explicit production index migrations | integration tests, schema-index scripts | Verify against disposable database. |
| Categorisation | deterministic rules in categoryClassifier.js; ML comparison scripts | historical grouped synthetic benchmark | Rules implemented. Real-world accuracy unverified. |
| OCR | Mindee request, background receipt worker and review flow | provider-handling and receipt integration tests | Live field accuracy blocked by missing authorised labelled receipts. |
| Financial assistant | local intent selection, Mongo facts, provider explanation and fallback | historical HTTP reports, focused tests | Partially verified. Live prose needs independent review. |
| Notifications | monthly candidates, budget thresholds, Mongo upserts and hourly worker | unit tests and historical synthetic replay | Partially verified. User usefulness and independent scenarios unproven. |
| Analytics | currency-filtered aggregation and consumption analytics | dashboard and consumption integration tests | Controlled disposable MongoDB fixture passed. |
| Deployment | multi-stage Dockerfile, private Mongo Compose, CI and migrations | isolated Compose build and health checks | Local startup verified. Public hosting unverified. |

Configuration examples document variable names. Actual environment files
and credentials were not included in this audit.
