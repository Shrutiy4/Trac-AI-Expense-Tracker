# Evaluation gaps

- No independently labeled real transaction dataset was identified in the inspected benchmark files. The synthetic descriptions share vocabulary across splits.
- No authorized receipt images with independent field labels and recorded provider predictions were identified in the inspected evaluation files. OCR accuracy and Hindi and Marathi performance are unknown.
- The disposable MongoDB integration test was previously skipped. Actual retrieval correctness, aggregation behavior and notification concurrency need database verification.
- The assistant question set is small and authored around supported intents. Live answer accuracy, unsupported claims and semantic completeness need independent review.
- Notification tests do not establish precision or recall against independently labeled historical scenarios. Budget and currency boundaries need replay coverage.
- Provider usage, pricing and latency require authorized live runs. Existing mocks cannot establish these measurements.

No real-world accuracy or statistical superiority can be inferred from the preliminary benchmark.
