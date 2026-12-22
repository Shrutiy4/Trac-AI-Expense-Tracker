# Experiment status

| Experiment | Implemented | Executed | Data type | Numerical result | Validity |
| --- | --- | --- | --- | --- | --- |
| Categorization | Yes | Yes | Synthetic phrase variants | Rules 144/156, hybrid 144/156, character LR 60/156 | Exploratory, correlated templates |
| Real categorization | No | No | No verified real labels found | Unknown | Requires independent labels |
| OCR recognition | Field scoring utility | No live run | No labeled receipts found | Unknown | No recognition evidence |
| Assistant routing | Yes | Yes | Authored question variants | 48/60 tool matches | Measures routing only |
| Mongo retrieval | Fixture exists | Skipped | Controlled fixture | Unknown | No disposable test URI configured |
| Live answer quality | Partial | No | No live provider run | Unknown | Independent answer annotations needed |
| Notification candidates | Yes | Yes | Constructed aggregate reports | 40/40 trigger sets | Threshold checks only |
| Notification persistence | Partial | No live run | No disposable database | Unknown | Concurrency and deduplication unverified |
| Budget notification replay | No | No | No historical replay | Unknown | Requires controlled financial history |

No suitable receipt images or labeled transaction files were found among the inspected repository assets. MongoDB test, Mindee and OpenRouter environment variables were unset in the current shell. No credential files were read. Provider access may be configured elsewhere, but was not verified.

## Outstanding experiments in priority order

1. Supply anonymized transaction descriptions with independently verified categories, merchant grouping and dates where available. Separate real data from synthetic data and reserve an untouched merchant or time holdout.
2. Supply authorized receipt images with independently verified merchant, total, date and currency. Include language and image-quality labels. Obtain permission for any provider submission and provide a configured provider environment.
3. Provide a disposable MongoDB instance through MONGODB_TEST_URI to verify the existing controlled retrieval fixture. Then evaluate actual tool arguments, date ranges and independently calculated results on a reviewed question set.
4. Configure authorized LLM access for a live answer study and independently review evidence support, completeness and unsupported claims.
5. Replay independently labeled transaction histories for all four notification types, including budgets and seasonal changes. Verify persistent deduplication and scheduling against disposable MongoDB.
6. Extend model evaluation with grouped repeated splits, calibrated confidence, paired uncertainty and measured latency after representative data is available.

The current evidence does not establish a production model winner or OCR, assistant or notification reliability in real use.
