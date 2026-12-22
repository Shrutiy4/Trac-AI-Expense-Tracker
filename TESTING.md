# Testing

Run frontend checks with `npm test --prefix frontend`, `npm run lint --prefix frontend` and `npm run build --prefix frontend`.

Backend integration tests require a disposable local MongoDB. Set `MONGODB_TEST_URI` only to that instance before `npm test --prefix backend`. Tests create and drop temporary databases. Never point this variable at a shared or production instance.

The [regression report](reports/final_completion/regression_test_results.md) records the actual commands and scope of the current run. The selected functional run is narrower than the complete CI suite. The [financial integrity report](reports/evaluation/financial_integrity/final_report.md) explains the controlled fixture.

Offline experiments can be reproduced with `python backend/scripts/evaluate_categorization_final.py --output <new-output-directory>` and `node backend/scripts/evaluate_notifications_final.js`. The notification script writes its current report directory. Preserve a copy first if retaining previous runs.
