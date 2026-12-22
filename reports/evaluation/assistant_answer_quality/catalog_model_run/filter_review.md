# Manual filter review

The nine generated responses were reviewed for support and intent using the retrieved facts. The strict validity decision requires all material claims to be supported and the response to address the question. Numerical dimension NA means there was no explicit numerical assertion to verify. Scores in manual_rubric.csv use 0 for incorrect, 1 for partial and 2 for satisfactory. These are single-reviewer judgments.

Of 3/9 strictly valid generated responses, 1/3 was accepted and 2/3 rejected. Of 6/9 invalid responses, 5/6 were rejected and 1/6 accepted. Thus the false-positive rate is 2/3 and the false-negative rate is 1/6 under this review policy. The accepted live set contained 1/2 correct responses. The filter sample is selected by routing and provider output, so these rates cannot be generalized to all questions.

The A30 comparison now follows a deterministic response path. This change addresses the observed case. It does not establish general qualitative claim verification. See manual_claim_review.csv for individual claims and the regression report for validation.
