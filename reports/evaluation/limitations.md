# Limitations

All new categorization and notification examples are synthetic. The 660 categorization rows contain only 55 authored phrases. Identifier variants are correlated. The grouped split prevents phrase variants crossing the split, but it does not guarantee unseen merchants. The test split was used for comparison, so a new untouched holdout is required for final model selection.

No real receipt ground truth or provider outputs were available. OCR accuracy and cost remain unknown. No live database or LLM provider was used. Routing tests measure selection only, and notification replay uses constructed analytics facts rather than historical database records.

The benchmark does not measure calibrated confidence, bootstrap intervals, paired significance, temporal generalization or independent semantic answer quality. Reported zero timing for rules and hybrid means unmeasured.

## Review of the grouped experiment

The CSV contains 660 distinct strings, 55 phrase groups and 11 classes with 60 rows each. Each phrase has 12 variants formed by changing a prefix and reference number. The manifest assigns 42 groups to training and 13 to testing with zero group overlap. This gives 504 training rows and 156 test rows. There are no missing labels. String uniqueness does not make the variants independent.

The grouping is by authored phrase, not merchant identity. The rules directly match many words in the authored labels. Both the rules and ML receive the same description, although the rules use fixed vocabulary and ML learns vocabulary from the training split only. The ML models cannot learn the association for a held-out phrase when its distinctive words never appear in training. Prefixes and reference numbers add noise. This design favors rules whose keywords were used to author the dataset.

The rules confusion matrix shows 12 EMI examples classified as Other. The hybrid replaces Other predictions with word TF-IDF predictions. Its confusion matrix shows 12 Other examples classified as Rent. Thus the hybrid corrects the EMI group and loses the Other group. Both have 144 correct out of 156. Macro F1 averages the per-class F1 values, so changes in precision and recall for individual classes can change it while overall accuracy stays fixed. This result is sensitive to a single phrase group.

The character model's confusion matrix includes errors across Food, Groceries, Healthcare, Entertainment, Transport, Utilities and Other. The low scores are evidence of weak generalization to these held-out phrases under this training design. They do not measure performance on representative bank descriptions. The experiment did not retain individual model predictions, fitted vocabularies or model artifacts, so exact per-example causes cannot be established from the saved matrices alone.
