# Evaluation summary

The grouped synthetic categorization experiment favors rules and the hybrid by accuracy. Character TF-IDF with logistic regression leads standalone ML on this particular holdout. See categorization/model_comparison.csv for exact scores and timings. Correlated template variants limit interpretation.

The authored assistant routing replay scored 48/60 expected tools. The notification candidate replay matched 40/40 synthetic trigger sets. Neither result measures real user outcomes. OCR field accuracy and live database and provider answer accuracy remain unknown.

Keep current production behavior while collecting independently labeled data and verifying retrieval against a disposable MongoDB instance. Review failed routing cases before expanding supported question types.
