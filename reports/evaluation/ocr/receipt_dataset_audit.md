# Receipt evaluation availability

No independently labeled receipt images or recorded Mindee predictions were found in the inspected repository assets. No live provider calls were made. OCR accuracy, latency, failure rate and language performance remain unmeasured.

The application submits the uploaded image to Mindee, then normalizes merchant, amount, date and currency and applies local category rules. A currency fallback can mask an absent provider field. The existing evaluation utility accepts recorded predictions and independent labels. For a real study, obtain permission to use receipts, redact personal information, label fields independently and keep development and evaluation images separate.
