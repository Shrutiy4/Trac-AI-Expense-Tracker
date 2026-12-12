# Performance benchmark

Benchmark numbers are not recorded yet. Run the documented command on the target machine to seed 100,000 synthetic expenses, verify query plans, measure the three API endpoints, and write the measured machine and latency results into this file.

Use a dedicated local MongoDB database whose name contains `benchmark`.

```powershell
$env:MONGODB_BENCHMARK_URI = "mongodb://127.0.0.1:27017/trac_benchmark"
npm run benchmark --prefix backend
```

The benchmark runs autocannon with 50 connections for 30 seconds against dashboard summary, annual analytics, and the paginated expense list. It exits before load testing if any query plan contains a collection scan. Results are environment-specific and are not a capacity guarantee.
