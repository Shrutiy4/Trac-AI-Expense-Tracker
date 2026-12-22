# Evaluation report

## Results

The grouped synthetic categorization benchmark compared seven approaches on 156 held-out variants. Rules scored 92.31% accuracy and 89.09% macro F1. The hybrid scored 92.31% accuracy and 93.94% macro F1. Character TF-IDF with logistic regression led standalone ML at 38.46% accuracy and 33.52% macro F1. See categorization/model_comparison.csv and the per-category matrices.

The dataset contains 660 rows generated from 55 phrases. The variants share text and the labels were assigned by the template author. This comparison measures behavior on the authored fixture. It cannot establish real-world accuracy or statistical superiority.

The assistant selector matched 48 of 60 authored expectations. The questions are related paraphrases, and some expected tools may lack the parameters necessary to answer the question. Inspect the mismatches in assistant/tool_selection_results.csv before changing routing.

The notification candidate function matched 40 of 40 constructed trigger sets for small spending, category growth and recurring candidates. These inputs were already aggregated. The replay excludes budget handling, storage, scheduling and independently judged usefulness.

## OCR and database evidence

No receipt recognition accuracy was measured. No authorized labeled receipt images or provider predictions were available in the inspected assets. The OCR unit tests use mocked responses. A live provider study requires independently labeled receipts.

No disposable MongoDB or live LLM provider was used in this evaluation. Retrieval accuracy, numerical end-to-end answer accuracy, unsupported claim rate and live latency remain unmeasured.

## Recommendation

Preserve the current classifier and financial calculation services. Collect independently labeled transactions and receipts, then evaluate on untouched merchant and temporal holdouts. Verify actual database retrieval and review the assistant routing failures before making production accuracy claims.

## Remaining work

The experiment lacks calibrated confidence thresholds, paired statistical testing, repeated seeds, independent semantic answer review and database concurrency tests. Synthetic notification replay does not measure user usefulness. Additional requested reports with live evidence cannot be completed until the corresponding data and infrastructure are available.
