# Dataset audit

The dataset has 660 synthetic rows, 55 authored phrase groups and 11 labels.
Each phrase has 12 prefix/reference variants. The split holds out complete
phrase groups with stratification. The script asserts no group or exact
description overlap. Related merchant words can occur in different groups.
Repeated variants are near duplicates and cannot be treated as independent
real transactions. Labels originate in the templates and lack independent
review. No test rows are used to fit the vectorizers. Historical rule authorship
and tuning independence cannot be established from the code alone.

The final dataset hash is d8f77b57f2b9bfeadae1fee0a2b98341de2a9b885824c03c979e21f6e32e3b00.
This is an exploratory synthetic experiment. Merchant holdouts, time holdouts,
ambiguous descriptions and consented independently labelled data remain needed.
