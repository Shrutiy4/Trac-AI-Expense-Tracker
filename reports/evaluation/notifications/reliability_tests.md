# Notification replay

The replay exercises the existing candidate function with 40 synthetic analytics reports. All 40 exact trigger sets matched the authored expectations. The three tested types had zero false positives and false negatives in these scenarios.

These cases are constructed around the current rule thresholds. They do not establish usefulness to real users. Budget classification, database concurrency, actual hourly scheduling, disabled preferences and persistent deduplication were not tested in this replay. Monthly keys provide deduplication intent. No separate configurable cooldown is implemented.
