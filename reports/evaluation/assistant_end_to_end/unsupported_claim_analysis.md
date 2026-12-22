# Unsupported claim review

The answer quality CSV contains the answer, retrieved facts are in the HTTP CSV, and the rubric covers correctness, completeness, relevance, unsupported claims, contradictions and abstention. Exact fact checks validate retrieval, not semantic truth of prose. The application's numeric-claim filter is not a general factuality verifier. Human review of qualitative claims remains necessary. Live provider attempts: 27; successful HTTP provider responses: 0. No mocked provider was used.
# Manual review of the recorded responses

The provider returned HTTP 400 on all 27 attempts, so there are no live model
answers to score. The precise cause of the 400 response was not established.
Do not interpret the deterministic fallback as generated model prose.

Q49 is an unsupported claim in the application response. Swiggy has a
synthetic expense of INR 250 this month, but the category path reports zero.
Q51 and Q52 return monthly summary facts for a future-spending question and a
yesterday question respectively. The returned facts do not answer those
questions. Q13 returns summary facts instead of the requested category facts.

For future live runs, review each answer against its retrieved facts and the
independent benchmark for relevance, completeness, contradictions and unsupported
claims. Count claims and cases separately. An absence of numeric claims cannot
establish that qualitative statements are grounded.
