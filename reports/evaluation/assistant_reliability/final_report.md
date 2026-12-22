# Assistant reliability evaluation

Historical baseline remains unchanged. The original 61 questions and 38 additional questions were sent through the real authenticated router against a disposable synthetic database.

## Original benchmark

| Metric | Historical | Rerun |
| --- | ---: | ---: |
| Routing | 56/61 | 58/61 |
| Fact cases | 45/46 | 46/46 |
| Numeric checks | 71/73 | 73/73 |
| Correct abstentions | 11/14 | 11/14 |
| HTTP success | 49/61 | 50/61 |
| Provider success | 0/27 | 20/32 |

## Additional regression benchmark

Routing 38/38. Fact cases 22/22. Numeric checks 23/23. Correct abstentions 13/13. HTTP success 25/38. Provider success 5/5.

Live explanations: original 4/61, regression 3/38. Successful provider requests alone do not establish answer quality. Review the per-question answers and facts. Latencies and exact denominators are in the CSVs.

The benchmark uses UTC synthetic INR records. Relative date interpretation uses the current clock, and named months without a year mean the most recent occurrence. Unknown or ambiguous names require clarification. No production data was used.

Remaining failures and limits are in error_analysis.md. The generated run directory contains intermediate artifacts. No claim of comprehensive natural-language accuracy is made.

## Measurement notes

The original routing score retains historical expectations for three queries
that now have supported answers, as documented in error_analysis.md. HTTP
non-success includes expected 422 abstentions. Provider attempts include
retries, and provider success counts HTTP success before answer filtering.
Accepted explanations and deterministic fallbacks are separate outcomes.
The live run used the catalog-listed Groq model openai/gpt-oss-20b as a
process-only override. Requests were paced by 2.5 seconds, and rate limits
still occurred. Latency includes provider calls and retries.

The generated run directory also contains an intermediate report with generic
aggregate metrics. Use the separate original and regression scores above for
comparisons. There was no independent semantic scoring of live prose.
