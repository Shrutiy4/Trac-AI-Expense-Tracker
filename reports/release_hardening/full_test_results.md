# Functional validation

| Command | Passed | Failed | Skipped | Result |
| --- | --- | --- | --- | --- |
| Selected backend files, `node --test --test-concurrency=2`, disposable MongoDB 7 | 158 | 0 | 0 | Initial functional baseline passed |
| `node --test backend/test/groundedFinancialExplanation.test.js backend/test/aiController.test.js frontend/src/utils/localDate.test.js` | 22 | 0 | 0 | Passed after correcting a test fixture |
| `npm test --prefix frontend` | 18 | 0 | 0 | Passed |
| `npm run lint --prefix frontend` | — | — | — | Passed |
| `npm run build --prefix frontend -- --outDir <unique-temp> --emptyOutDir false` | — | — | — | Passed |
| Final selected backend files, `node --test --test-concurrency=2`, disposable MongoDB 7 | 162 | 0 | 0 | Passed after functional changes |

The selected backend run excluded security-focused suites and files matching Safety, Authorization, Enumeration, Logout, Schema, rateLimit, allowedOrigins, safeLogger, refreshTokenRotation, refreshSession, accountDeletion, ownerStatusStream and imageSignature. The complete CI suite was not run. No security verification can be inferred from the functional results.

The first targeted run failed one existing test because its mock lacked the complete monthly summary now required by the grounded explanation path. The fixture was updated and the targeted run passed. The final functional selection is recorded in final_regression.md.
