# Evaluation limitations and errors

The 33 numerical checks passed against MongoDB. Several checks reuse the same tool output with different projections. They are not 33 independently authored natural-language questions.

The isolation check confirms the second owner's summary contains their expected amount. It does not exercise the HTTP authentication middleware or an attempted cross-user request. Tool execution timing includes database work and application processing. Individual database command latency was not separately measured.

The previous 60-question routing evaluation included unsupported merchant and weekly questions. A selected category tool cannot establish merchant-specific spending. The direct selector also bypasses the controller's unsupported-request guard. Its score should not be interpreted as end-to-end correctness.

No live LLM was called. No provider credentials were present in the shell. Semantic answer quality, unsupported claims and provider latency remain unmeasured.
