# Controlled assistant database evaluation

MongoDB 7 ran in a temporary Docker container bound to 127.0.0.1:27029. The evaluation used a randomly named database and dropped it after the run. The container was stopped with automatic removal. No production database was used.

The fixture includes two users, six categories, two months of expenses, month-start boundaries, an income and a foreign-currency expense. The script calls executeFinancialTool directly against the real MongoDB models. Expected totals are specified from the fixture amounts.

Run backend/scripts/evaluate_assistant_integration.js with MONGODB_TEST_URI pointing to a disposable loopback instance. The script creates and deletes only its randomly named database.

The fixture does not yet cover refunds or duplicate-looking transactions. Expense API validation rejects negative amounts. Refund semantics require an explicit supported representation before net refund accuracy can be evaluated.
