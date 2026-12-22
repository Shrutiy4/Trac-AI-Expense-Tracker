# Final categorisation experiment

The seed-42 reproduction matches the historical accuracy and macro F1 for
all eight approaches. It uses 156 held-out variants from grouped phrases.
Rules and hybrid each scored 144/156. Standalone character TF-IDF plus
logistic regression scored 60/156. Five seeds are in seed_variation.csv.
The production classifier remains unchanged. See production_decision.md.

No real-world accuracy, calibrated confidence or production ML performance
has been established. The synthetic variants are dependent.
