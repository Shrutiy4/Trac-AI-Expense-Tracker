# Trac completion handover

## Verdict

**C. Not ready for deployment.** The local production-style image started with a fresh MongoDB volume and passed liveness and readiness. Public release still needs the complete release checks, independent security and privacy assessment, browser journeys and operational restore validation. The live assistant produced one accepted explanation with an incorrect savings-rate comparison.

## Evidence

| Area | Result |
| --- | --- |
| Categorisation | Seed 42 reproduced rules and hybrid at 144/156 each. Character TF-IDF plus logistic regression scored 60/156. Five seeds and per-class matrices are recorded. Rules remain the production choice. |
| OCR | Real field accuracy blocked by missing authorised labelled receipts. Provider-handling tests do not measure recognition accuracy. |
| Notifications | 16 illustrative scenarios gave 7 true positives, 0 false positives and 3 false negatives. Precision 7/7, recall 7/10. Repeated keys stable 16/16. A separate MongoDB test verified repeated persistence. |
| Financial integrity | Controlled MongoDB fixtures verified January 1500 INR, comparison 625 INR and 875 INR change. Currency and timezone boundaries were exercised. |
| Assistant retrieval | 55/55 structured fact checks across 50 requests and 37 scenarios in the catalog-model run. These checks do not establish prose correctness. |
| Live explanations | 2 accepted, 7 rejected, 2 fallbacks and 39 deterministic or abstention responses. Manual review found 1/2 accepted explanations fully correct. The incorrect direct comparison now uses deterministic facts. |
| Provider | Initial configured model returned 404. A separate Groq catalog-model run recorded 11/11 successful attempts, 0 HTTP 429, median 40 ms and P95 967 ms across 50 HTTP requests. Timing includes many requests without a provider call. |
| Regression | Selected functional backend 160/160 before the final comparison fix. Focused corrected assistant and notification run 43/43 afterward. Frontend 17/17, lint and production build passed. |
| Deployment | Fresh isolated Compose build and startup passed. App and MongoDB reported healthy. Both HTTP health endpoints succeeded. |

See the evaluation directories for manifests, individual results, historical reconciliation and manual review. The live sample is small and selected by routing and provider output. Repeated scenarios are correlated. No population accuracy estimate is justified.

## Changes

Added reproducible categorisation and notification evaluation scripts, answer-quality instrumentation and reports. Added a deterministic direct income/expense comparison and regression tests after the live explanation contradicted the facts. Moved relative recurrence fixture records to a separate synthetic account. Added notification persistence coverage. Passed Groq configuration through Compose. Updated project and deployment documentation.

The production classifier remains rule-based. No production dataset, user receipt collection, public deployment or external hosting was created. Existing historical reports and the separate continuum work were preserved.

## Remaining work

1. Complete the full CI and independent security/privacy review before release.
2. Exercise browser journeys, including receipt review and import, with disposable data.
3. Validate migrations and backup restoration on a dedicated disposable database.
4. Evaluate broader qualitative assistant grounding and provider failure behavior. The numeric filter does not establish semantic correctness.
5. Collect consented, independently labelled receipts and transaction descriptions before advertising real-world OCR or categorisation accuracy.
6. Choose hosting, HTTPS, storage, monitoring and operational ownership before a public deployment.

No commit or push was made.
