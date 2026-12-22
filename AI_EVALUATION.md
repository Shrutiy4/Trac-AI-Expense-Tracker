# AI evaluation

The [assistant evaluation](reports/evaluation/assistant_answer_quality/README.md) links historical runs and the catalog-model run. The latter used 50 HTTP requests across 37 synthetic scenarios, with 55/55 structured fact checks. Only 2 live explanations were accepted, 7 were rejected and 2 fell back. The other 39 responses were deterministic or abstentions. One accepted explanation incorrectly described an equal savings rate as higher. Structured fact correctness does not prove prose correctness.

The catalog run used Groq openai/gpt-oss-20b with an explicit process override. The initial configured model returned 404. The model was held fixed within each run. Manual claim and rubric reviews are in the catalog run directory. The comparison question now uses a deterministic answer.

The [categorisation experiment](reports/evaluation/categorisation_final/final_report.md) uses 660 synthetic variants of 55 authored phrase groups. Rules and hybrid each achieved 144/156 on the seed-42 holdout. The hybrid has higher macro F1 on that split but does not improve accuracy. Production retains rules. No real-world accuracy claim follows from this dataset.

The [OCR report](reports/evaluation/ocr_final/final_report.md) records the missing labelled receipt dataset. The [notification replay](reports/evaluation/notifications_final/final_report.md) measures illustrative policy scenarios, not user satisfaction.
