# Error analysis

Failures below use the independent expected contract. An observed tool name comes from the HTTP response; arguments are selector replay diagnostics, not observed execution arguments.

- Q41: intent_or_tool_selection; expected abstention/general, got get_expense_details, HTTP 200. Check the benchmark and response rows for evidence.
- Q43: intent_or_tool_selection; expected abstention/general, got get_expense_details, HTTP 200. Check the benchmark and response rows for evidence.
- Q49: intent_or_tool_selection; expected abstention/general, got get_expense_details, HTTP 200. Check the benchmark and response rows for evidence.

Provider outcomes: {"ok":25,"http_429":12}. Qualitative failure attribution requires manual review.
