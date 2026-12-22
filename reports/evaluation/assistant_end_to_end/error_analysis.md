# Error analysis

Failures below use the independent expected contract. An observed tool name comes from the HTTP response; arguments are selector replay diagnostics, not observed execution arguments.

- Q13: intent_or_tool_selection; expected get_category_spending, got get_monthly_summary, HTTP 200. Check the benchmark and response rows for evidence.
- Q49: intent_or_tool_selection; expected abstention/general, got get_category_spending, HTTP 200. Check the benchmark and response rows for evidence.
- Q51: intent_or_tool_selection; expected abstention/general, got get_monthly_summary, HTTP 200. Check the benchmark and response rows for evidence.
- Q52: intent_or_tool_selection; expected abstention/general, got get_monthly_summary, HTTP 200. Check the benchmark and response rows for evidence.
- Q59: http_or_provider; expected abstention/general, got no facts, HTTP 502. Check the benchmark and response rows for evidence.

Provider outcomes: {"http_400":27}. Qualitative failure attribution requires manual review.

## Reviewed failures

| Question | Finding | Evidence |
| --- | --- | --- |
| Q13 | Category selection missed the wording. | The category matcher in `aiIntent.js` recognizes “how much” and “what is/was”, while this question uses “what were”. The broad monthly rule then returns summary facts. |
| Q49 | Merchant was mistaken for a category. | The category matcher accepts text after “on”. The response says zero Swiggy expenses although the synthetic merchant has a recorded expense. Category aggregation cannot answer merchant-specific questions. |
| Q51 | A future spending recommendation returned a historical summary. | The broad monthly selector matches “spend” and “I”. No safe-to-spend calculation or tomorrow forecast is present in the returned facts. |
| Q52 | A yesterday question returned current-month facts. | The unsupported-period guard covers several explicit periods but does not cover “yesterday”. The broad monthly selector then matches. |
| Q59 | General education required the provider and failed. | The general-education path returned 502 after provider HTTP 400. No explanation was available to evaluate. |

The benchmark was run twice. Between runs, independent fixture expectations
for complete-month windows were corrected to reflect the seeded months.
The final CSVs describe the second run. No application logic was changed.
