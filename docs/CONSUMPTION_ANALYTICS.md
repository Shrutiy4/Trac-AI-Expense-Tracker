# Consumption analytics (Phase 1)

## Scope

The authenticated `GET /api/analytics/consumption` endpoint returns deterministic summaries from the signed-in user's recorded expenses. It does not analyze income, convert currencies, call an LLM, or make a prediction. The React Analytics page consumes the endpoint directly.

## Request

```text
GET /api/analytics/consumption
  ?period=last_6_months
  &smallSpendThreshold=200
```

Supported periods are `month_to_date`, `last_3_months`, `last_6_months`, and `custom`. A custom request requires inclusive calendar dates `from=YYYY-MM-DD` and `to=YYYY-MM-DD` and is limited to 366 days. The comparison uses an immediately preceding period of equal calendar duration. Month-to-date compares the same elapsed day range in the prior month, clamped to that month's final date. The default currency is the authenticated user's preferred currency; a supported `currency` query value can select another one. Values in different currencies are never combined or converted.

`smallSpendThreshold` is a positive amount in the selected currency, defaults to 200, and may have at most two decimal places. The current UI lets the user change the value for the current request; it is not yet persisted as a profile preference.

## Response facts

The response includes selected and comparison date boundaries, time zone, currency, recorded expense totals/counts, small-spend totals/count/average, category changes, top merchants and their share, monthly transaction counts, and possible recurring-payment candidates. Calculations and amounts come from MongoDB aggregations and deterministic formatting in `backend/src/services/consumptionAnalytics.js`.

Recurring candidates require exactly one expense from the same normalized merchant in each of three consecutive calendar months, with the three amounts varying by no more than 20%. The endpoint returns at most ten candidates, ranked by average monthly amount. This conservative first rule will miss some true recurring payments and may still identify coincidental monthly purchases; these are candidates to review, not verified subscriptions.

Coverage reports months containing recorded expenses. `completeness` is always `unknown`: Trac does not currently know whether all of a user's transactions were recorded or whether a statement covered a full period. `analysisEligible` means only that both periods have at least one recorded expense, making arithmetic comparison possible; it does not establish a stable habit or statistically reliable trend.

## End-to-end flow

```text
Analytics page controls
  → Axios GET /api/analytics/consumption
  → analyticsRoutes.js + authMiddleware
  → consumptionAnalyticsController.js validates query and derives account currency
  → consumptionAnalytics.js matches authenticated owner, currency, and date bounds
  → MongoDB Expense aggregation facets and monthly recurrence aggregation
  → evidence-bearing JSON response
  → React renders metrics, category changes, merchants, recurrence candidates, and coverage
```

The same service result is the intended fact source for later assistant tools and deterministic notification rules. Those integrations are not part of Phase 1. This initial implementation runs aggregations on request and adds no cache, new collection, queue, ML model, or external provider. Existing expense indexes include owner/date/currency, owner/category/date, and owner/normalized-merchant/date patterns; query plans should guide any later index changes.

## Validation

Pure unit tests cover calendar bounds, malformed parameters, threshold behavior, zero comparison baselines, currency scoping, observed-history labeling, and the recurring-candidate formatting rule. Mongo-backed behavior and query plans still require an explicitly disposable MongoDB test instance; do not point integration tests at production or real user data.
