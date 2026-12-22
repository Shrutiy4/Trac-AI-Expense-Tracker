# Experiment inventory

The historical scripts benchmark production regex rules and offline scikit-learn
models. The final reproduction uses the authored templates from
backend/scripts/evaluate_models.py and the actual Node rule classifier through
benchmark-categorization-rules.js. It compares counts with multinomial NB and
logistic regression, word and character TF-IDF logistic regression, word TF-IDF
linear SVM, combined TF-IDF logistic regression, and a rule/word-LR fallback.
The hybrid changes only predictions labelled Other by the rules. All model
pipelines fit their vectorizers on training rows only.

Run from the repository root with Python, numpy, scikit-learn and Node
available. Choose a new output path each time.

```sh
python backend/scripts/evaluate_categorization_final.py --output reports/evaluation/new_categorisation_run
```

Seed 42 supplies the comparison and confusion matrices. Five grouped,
stratified seeds are recorded in seed_variation.csv. The model settings are
in the script. Rule timing includes Node process startup. Hybrid timing is not
measured. No confidence calibration or deployment model is produced.
