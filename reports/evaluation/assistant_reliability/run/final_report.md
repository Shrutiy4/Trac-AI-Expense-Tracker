# Assistant HTTP evaluation

Prior 33/33 direct financial-tool checks were reported previously and are separate from this run.

- HTTP requests: 99; successful tool/general/abstention routing: 96/99.
- Complete expected fact checks: 68/68 cases.
- Observed fact-explanation responses: 3/99. Provider: groq, configured: true; attempts: 37, successful: 25.
- Contract failures: 3/99.
- End-to-end latency in ms, nearest rank: min 19, median 57, p95 1278, max 1519.

See the CSVs for individual results. Database command durations may overlap and do not represent wall-clock database time. Intent timing is a local selector replay. Provider latency is measured from actual Axios requests.

This run measures the tested fixture and questions only. Numeric fact checks do not establish natural-language completeness or hallucination rates. Review the answer quality and unsupported claim files before making a claim about live model quality. No security testing was performed.

## Detailed metrics

- Numeric fact checks: 96/96 (100.0%). Exact equality, no tolerance applied.
- Missing or incorrect fact cases: 0/68 (0.0%).
- Correct requested abstentions: 24/27 (88.9%).
- Tool-family macro F1: 0.973 across 8 observed/expected families. This is a proxy for intent, not a measured fine-grained intent classifier.

| Family | TP | FP | FN | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| get_monthly_summary | 16 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| get_category_spending | 16 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| get_top_expenses | 3 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| get_consumption_insights | 12 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| get_goal_progress | 8 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| abstain | 23 | 1 | 3 | 0.958 | 0.885 | 0.920 |
| no_tool | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| get_expense_details | 13 | 3 | 1 | 0.813 | 0.929 | 0.867 |

Provider failure categories: {"ok":25,"token_or_context_limit":12}.

Live natural-language correctness, completeness, grounding and unsupported-claim rates are unmeasured when no live explanation succeeds. HTTP 200 may contain a deterministic fallback.
