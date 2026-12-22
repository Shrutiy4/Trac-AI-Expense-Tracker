# Data handling

Trac stores account, financial, goal, category, job and notification records in MongoDB. Uploaded receipts and CSV files use the configured storage location. Operators should establish retention, backup, deletion and access policies before collecting real financial data.

The assistant sends the selected question and bounded financial facts to the configured provider when explanation is needed. Receipt images are sent to Mindee when OCR is enabled. Provider terms, consent and data residency require review before using real data. The evaluation reports use synthetic data and do not establish production privacy compliance.

Use separate development and production credentials. Keep environment files out of source control. Restrict access to persistent volumes and backups. Account deletion and retention behavior should be independently validated before public launch.
