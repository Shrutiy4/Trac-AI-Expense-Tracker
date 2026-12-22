# Answer quality runs

The root CSV and manifest files contain the initial run with the configured
provider model, which returned HTTP 404. The catalog_model_run directory contains a separate run
with a process-only catalog-listed Groq model override. Neither run overwrites
the historical assistant benchmarks.

The benchmark has 50 authored questions. Many share a scenario and fixture, so
they are correlated. No confidence interval treating all questions as
independent is justified. The generated rubric_scores.csv is a review worksheet.
Structured fact checks cannot establish correctness of the generated prose.

The manual review is in live_review.md and catalog_model_run. The generated claim_level_grounding.csv
contains structured fact checks, not a complete claim-level semantic annotation.
Filter results require independently labelled prose before estimating false
positive and false negative rates.

The catalog run now includes a single-reviewer
[claim review](catalog_model_run/manual_claim_review.csv),
[rubric](catalog_model_run/manual_rubric.csv) and
[filter assessment](catalog_model_run/filter_review.md). The direct income and
expense comparison was corrected after this run. The recorded responses
remain unchanged as historical evidence.
