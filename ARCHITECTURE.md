# Trac architecture

React and Vite provide the authenticated workspace. Axios sends requests to Express, which resolves the authenticated account and calls services backed by MongoDB and Mongoose. Expenses and income are separate collections. Goals, categories, receipts and import jobs have their own records.

```text
React → Axios → Express routes → controllers → services → MongoDB
                                    │              │
                                    │              ├─ analytics and financial facts
                                    │              └─ job records → background workers
                                    └─ assistant intent → financial tool → bounded facts → provider
```

The browser displays verified figures supplied by the backend. Intent selection and tool execution happen in the application. The language model produces explanations from a limited summary. An explanation can still contain an incorrect qualitative claim. See [AI evaluation](AI_EVALUATION.md).

Manual entry, CSV import and receipt review use shared normalization and classification services. The production categorizer uses deterministic rules. Python model experiments are offline research. Receipt OCR calls Mindee from the worker when configured. Notifications are evaluated from consumption analytics and persisted with period-based keys. A periodic worker schedules evaluation.

The API and workers run in the same application process deployment. MongoDB stores job state. The Compose deployment keeps MongoDB on a private network and mounts persistent upload storage. The deployment guide describes startup and index preparation.
