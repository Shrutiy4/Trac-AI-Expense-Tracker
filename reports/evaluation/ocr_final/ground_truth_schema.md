# Ground truth schema

Use one row per opaque receipt ID. Record merchant, total in minor currency units, ISO currency, local transaction date, optional subtotal and tax, language, quality flags, and reviewer agreement. Represent absent fields explicitly. Resolve ambiguous totals with a second reviewer before evaluation.

Compare raw extraction, normalized values and confirmed transaction values separately. Report exact and normalized merchant accuracy, exact amount/date/currency accuracy, missing and incorrect fields, complete receipt accuracy, provider failures and latency. Use the same held-out images for provider comparisons.
