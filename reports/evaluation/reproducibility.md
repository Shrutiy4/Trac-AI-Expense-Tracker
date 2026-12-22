# Reproduce the offline experiments

From the repository root, run the following commands with Python, scikit-learn, NumPy, SciPy and Node.js available.

```powershell
python backend/scripts/evaluate_models.py
node backend/scripts/evaluate_intents_notifications.js
```

The scripts write results under reports/evaluation. The categorization manifest records the seed, split groups, dataset SHA-256, Python and scikit-learn versions and platform. All models use fixed parameters. The test groups contain repeated variants of authored phrases. Runtime measurements depend on the host.

For OCR, evaluate-receipt-fields.js accepts a JSON array of independently labeled expected fields and recorded predictions. It does not call the provider.
