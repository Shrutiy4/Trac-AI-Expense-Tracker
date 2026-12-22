# Regression results

| Command or run | Result | Passed | Failed | Skipped | Scope |
| --- | --- | --- | --- | --- | --- |
| Selected functional `node --test --test-concurrency=2` backend/test files | Passed | 160 | 0 | 0 | Disposable MongoDB 7, before the comparison fix and new persistence test |
| Focused assistant and notification files, `node --test --test-concurrency=2` | Passed | 43 | 0 | 0 | After the fix, disposable MongoDB 7 |
| Focused assistant first attempt | Failed | 42 | 1 | 0 | Routing order corrected before the 43/43 run |
| `npm test --prefix frontend` | Passed | 17 | 0 | 0 | Frontend unit tests |
| `npm run lint --prefix frontend` | Passed | — | — | — | ESLint |
| `npm run build --prefix frontend` | Passed | — | — | — | Vite production build |
| Isolated `docker compose config --quiet`, `up -d --build` | Passed | — | — | — | Fresh synthetic Compose project, live and ready HTTP checks succeeded |
| Full backend CI suite | Not run | — | — | — | Selected functional run excludes several suites and is not a full CI result |
| Browser end-to-end journeys | Not run | — | — | — | No browser journey validation performed |

The functional selection excluded files matching Safety, Authorization, Enumeration, Logout, Schema, rateLimit, allowedOrigins, safeLogger, refreshTokenRotation, refreshSession and accountDeletion. The selected test results cannot establish the behavior of those excluded suites. The isolated Compose project used generated credentials and fresh volumes, then removed only that project's resources. No production database was used.

The 43-test focused run includes the assistant files and a new notification persistence test. It is a current targeted run, independent of the historical 43-test milestone.
