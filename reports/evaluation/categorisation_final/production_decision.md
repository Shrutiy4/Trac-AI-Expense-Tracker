# Production decision

Retain the existing deterministic classifier as a suggestion for user review.
The grouped seed-42 run gave rules and the hybrid 144/156 correct. The hybrid
had higher macro F1 but did not improve accuracy, and adds a Python inference
dependency and training-data requirements. Standalone models performed poorly
on this phrase holdout. See model_comparison.csv, per_class_metrics.csv and
seed_variation.csv for the actual measurements.

The synthetic benchmark does not demonstrate real-world performance. Keep
manual correction available. Evaluate on independently labelled merchant and
time holdouts before considering a calibrated ML fallback.
