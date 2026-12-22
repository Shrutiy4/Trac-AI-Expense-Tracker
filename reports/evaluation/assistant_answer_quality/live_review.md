# Manual review of catalog-model responses

The run returned 2 accepted live explanations, 7 live responses rejected by
the numeric filter, 2 deterministic fallbacks and 39 deterministic or
abstention responses. The live denominator is 2, not 50.

| Case | Claim | Evidence | Judgment |
| --- | --- | --- | --- |
| A28 | Current and previous month have the same number of expenses | frequency counts are 5 and 5 | Supported. The answer includes the limitation of recorded data. |
| A30 | Savings rate is higher than last month | 3800/5000 and 3040/4000 both equal 76% | Incorrect, a contradiction of the facts. High severity for financial interpretation. |
| A26 | Merchant rankings use recorded expenses | topMerchants contains ranked values | Broadly supported, but the anonymised names do not identify actual merchants. |
| A27 | Categories increased | category changes show increases | Direction supported. |
| A32 | Transport is part of the budget | no budget data was supplied | Unsupported wording. |
| A34 | No category increased | complete-month comparison is equal | Supported direction. |
| A39 | Goal cannot be reached at the historical pace | affordability scenario indicates a shortfall | Supported as a scenario. Deadline language needs care. |
| A40 | Frequency stayed steady | period counts match | Supported for recorded expenses. |
| A41 | Recurring candidates represent regular purchases | candidate rule detects repeated amounts | Candidate status is supported. Merchant examples and shares are not supplied as such. |

The filter rejected all seven of these generated responses due to numeric
tokens or number words. Some rejected text is semantically supported, so a
numeric rejection is not equivalent to a factual error. A30 shows a
qualitative false negative. The reviewed accepted set contains one correct
and one incorrect answer under a strict all-claims-correct criterion.
This small, selected sample cannot estimate population hallucination rates.
Deterministic fallback prose is generic for several tool types and does not
answer every part of the question.
