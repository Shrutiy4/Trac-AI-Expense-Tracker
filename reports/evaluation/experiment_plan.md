# Experiment plan

1. Audit the synthetic dataset for duplicates, class balance and template overlap. Compare rules, naive Bayes, logistic regression, linear SVM, word and character TF-IDF and hybrid approaches with fixed splits. Report per-class metrics, latency and paired uncertainty. Keep model selection on validation data.
2. Obtain authorized receipt images and independently labeled fields. Preserve raw provider predictions separately from labels. Score exact amounts and currency, dates, normalized merchants, missing fields and whole receipts. Group results by language and image difficulty.
3. Use a disposable MongoDB database with independently computed expected totals, date boundaries, currencies and multiple owners. Evaluate tool and argument selection separately from numerical retrieval and answer quality. Use mocked and live provider runs as separate experiments.
4. Replay independently labeled notification scenarios through the existing shared analytics and rules. Measure precision, recall and duplicates per type. Verify persistence and concurrent execution on disposable MongoDB.
5. Record dataset hashes, versions, seeds, hardware, execution date and runtime for each run. Publish limitations and retain unreviewed semantic judgments as unmeasured.

Run expensive or external experiments only when their data and authorization are available. Preserve production behavior throughout.
