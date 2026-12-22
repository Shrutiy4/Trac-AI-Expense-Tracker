# Categorization benchmark

Run `python backend/scripts/benchmark_categorization.py` from the repository root. The script requires Python with scikit-learn and Node.js. It runs the existing JavaScript classifier directly through a subprocess and trains a TF-IDF plus logistic regression model in memory.

## Initial synthetic evaluation

The authored dataset contains 66 training descriptions and 33 separate evaluation descriptions across 11 categories. Each category has three evaluation examples.

| Method | Accuracy | Macro F1 |
| --- | --- | --- |
| Existing rules | 0.970 | 0.969 |
| TF-IDF and logistic regression | 0.939 | 0.938 |

The rules performed better on this small fixture. The descriptions share vocabulary with the training set and do not represent actual bank statements. These results cannot establish production accuracy or justify deploying the model.

## Next evaluation

Use consented, independently labeled examples with a held-out split by merchant or time. Include unfamiliar merchants, ambiguous descriptions, custom categories and multilingual text. Measure per-category precision and recall, macro F1, coverage and error rates at each confidence threshold. Preserve user-confirmed categories when evaluating future suggestions.

The benchmark does not change transaction categorization or store model artifacts.
