# Assistant HTTP evaluation

Prior 33/33 direct financial-tool checks were reported previously and are separate from this run.

- HTTP requests: 61; successful tool/general/abstention routing: 56/61.
- Complete expected fact checks: 45/46 cases.
- Observed fact-explanation responses: 0/61. Provider: groq, configured: true; attempts: 27, successful: 0.
- Contract failures: 5/61.
- End-to-end latency in ms, nearest rank: min 18, median 67, p95 126, max 314.

See the CSVs for individual results. Database command durations may overlap and do not represent wall-clock database time. Intent timing is a local selector replay. Provider latency is measured from actual Axios requests.

This run measures the tested fixture and questions only. Numeric fact checks do not establish natural-language completeness or hallucination rates. Review the answer quality and unsupported claim files before making a claim about live model quality. No security testing was performed.

## Detailed metrics

- Numeric fact checks: 71/73 (97.3%). Exact equality, no tolerance applied.
- Missing or incorrect fact cases: 1/46 (2.2%).
- Correct requested abstentions: 11/14 (78.6%).
- Tool-family macro F1: 0.956 across 7 observed/expected families. This is a proxy for intent, not a measured fine-grained intent classifier.

| Family | TP | FP | FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| get_monthly_summary | 14 | 3 | 0 | 0.824 | 1.000 | 0.903 |
| get_category_spending | 10 | 1 | 1 | 0.909 | 0.909 | 0.909 |
| get_top_expenses | 3 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| get_consumption_insights | 12 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| get_goal_progress | 6 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| abstain | 11 | 0 | 3 | 1.000 | 0.786 | 0.880 |
| no_tool | 1 | 0 | 0 | 1.000 | 1.000 | 1.000 |

Provider failure categories: {"bad_request_unspecified":27}.

Live natural-language correctness, completeness, grounding and unsupported-claim rates are unmeasured when no live explanation succeeds. HTTP 200 may contain a deterministic fallback.

## Interpretation and scope

The HTTP status distribution was 49/61 successful responses, 11/61
unsupported responses and 1/61 provider error. Of the successful responses,
23/49 were deterministic analytics and 26/49 were deterministic fallbacks.
There were no successful live explanations. The 45/46 fact-case score covers
only cases with expected fact checks, and the 71/73 numeric score includes
numeric fields such as counts and progress. Neither is an overall answer
accuracy score. The failed category request returned the wrong fact family.

The fixture includes synthetic INR accounts, UTC dates and one empty account.
It does not establish multi-currency, time-zone, refund, large-history or
browser behavior. The benchmark is authored and finite, not a representative
sample of all user questions. Budget questions were expected to abstain
because the assistant's tool allowlist does not expose budget calculations.
Some responses include useful facts without answering the specific question.

To reproduce, use a fresh disposable MongoDB 7 container on loopback port
27029 with a unique username and password and a new empty database named
`trac_eval_` followed by 24 hexadecimal characters. Set
`TRAC_EVAL_MONGO_URI` to its authenticated admin URI with
`?authSource=admin`, `TRAC_EVAL_DB_NAME` to the new database name and
`TRAC_EVAL_DISPOSABLE=yes`. Run
`node backend/scripts/evaluate_assistant_http.js` from the repository root.
Add `--live` only when authorized to send synthetic questions and facts to the
configured provider. The harness drops its newly created database on exit.
Remove the disposable container afterward. The architecture trace and reviewed
failure notes are maintained separately from generated CSVs and metrics.
