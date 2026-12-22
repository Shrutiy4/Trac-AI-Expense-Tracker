# Remaining contract failures

- Q41: expected abstention/general, observed get_expense_details, HTTP 200. Stage intent_or_tool_selection.
- Q43: expected abstention/general, observed get_expense_details, HTTP 200. Stage intent_or_tool_selection.
- Q49: expected abstention/general, observed get_expense_details, HTTP 200. Stage intent_or_tool_selection.

See regression_results.csv for evidence. A matching tool family does not prove that the prose answers the question. Provider failures are recorded separately.

## Review

Q41 and Q43 were historically expected to abstain for named months and
specific dates. The new date resolver supports both and returned zero for
the requested dates in the synthetic fixture. Q49 was historically expected
to abstain, but now retrieves the recorded Swiggy merchant total. The original
expectations remain unchanged in the baseline score. These three mismatches
reflect expanded scope and require a separately versioned benchmark to score
the new behavior fairly.

The new regression suite covers merchant/category ambiguity, date ranges,
future requests and general education. Its relative-date HTTP cases use the
real clock; fixed-clock and local-zone boundaries are covered by
backend/test/aiExpenseQuery.test.js. Named months without a year resolve to
the most recent occurrence. Weeks start Sunday.

Provider calls encountered HTTP 429 and some successful responses were
discarded by the numeric-claim filter. The three accepted personal explanations
were not independently assessed for semantic correctness. General education
can still return an explicit provider-unavailable response.
