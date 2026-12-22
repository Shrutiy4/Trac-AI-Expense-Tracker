# Repository audit

The Trac checkout contains a React/Vite frontend, Express API, Mongoose models and Mongo-backed workers. The working tree includes uncommitted changes and a separate untracked continuum directory. This audit preserves both.

## Evidence locations

- Categorization uses backend/src/services/categoryClassifier.js and merchantNormalizer.js. CSV import and receipt OCR call the shared classifier.
- The synthetic benchmark is backend/scripts/benchmark_categorization.py, with the actual JavaScript rules invoked through benchmark-categorization-rules.js.
- Receipt processing uses receiptOcr.js, receiptWorker.js, Receipt.js and receiptController.js. The UI is frontend/src/pages/UploadBill.jsx.
- Assistant selection uses aiIntent.js and aiToolContracts.js. aiFinancialTools.js calls financialFacts.js or consumptionAnalytics.js. aiController.js handles OpenRouter explanations and fallback. VerifiedFinancialFacts.jsx renders the returned figures.
- Spending notifications use spendingNotifications.js, spendingNotificationWorker.js and SpendingNotification.js. The UI is SpendingNotifications.jsx.
- Tests live in backend/test. Existing documentation includes docs/CATEGORIZATION_BENCHMARK.md and docs/CONSUMPTION_ANALYTICS.md.

## Scope

No production data or credentials were read. Existing source and working changes were inspected. The separate continuum project is outside this evaluation.
