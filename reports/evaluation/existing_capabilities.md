# Existing capabilities and evidence

| Component | Implementation | Evidence available |
| --- | --- | --- |
| Categorization | Deterministic keyword rules and merchant aliases | Synthetic benchmark previously executed with 66 training and 33 evaluation descriptions. Rules 32/33, logistic regression 31/33. No representative real-data evaluation. |
| ML | Offline word TF-IDF and logistic regression script | Training and scoring executed previously. No deployed ML classifier or calibrated confidence. |
| OCR | Mindee receipt endpoint, bounded request, worker retries, field normalization and user review | Provider tests use a mocked HTTP client. No measured recognition accuracy, language accuracy or provider latency. |
| Retrieval | Backend intent rules select bounded tools over owner-scoped financial facts | Authored intent tests and mocked controller tests have passed. Disposable database verification for consumption analytics remains deferred. |
| Answers | OpenRouter explanation of bounded facts, numeric claim filtering and deterministic fallback | Mocked provider tests cover fallback and numeric rejection. Live semantic accuracy remains unmeasured. |
| Notifications | Hourly worker evaluates shared consumption analytics and stores monthly deduplicated notifications | Unit tests cover candidate thresholds and stable keys. Historical usefulness and concurrent Mongo writes remain unverified. |

The OCR adapter does not resize or rotate images locally. It submits the uploaded file to Mindee and maps supplier, total, date and currency. Category comes from the local rules. The currency fallback can hide a missing provider currency, which must be tracked separately in an accuracy study.

The notification worker uses monthly budget thresholds of 80% and 100%, small-spend count and amount thresholds, category growth thresholds and recurring candidates. The unique user/key index provides intended deduplication. Monthly keys provide a repeat limit per key; there is no configurable cooldown timer or browser push delivery.
