# Assistant architecture trace

The application mounts the AI router in `backend/src/server.js`. The router in
`backend/src/routes/aiRoutes.js` accepts POST `/api/ai/suggestions` with JSON
`{"question":"..."}` and a Bearer JWT. It runs authMiddleware and the shared
MongoDB-backed per-user rate limiter before generateAISuggestions.

1. `backend/src/middleware/authMiddleware.js` verifies the HS256 token, loads
   the user and derives the user ID and time zone from the authenticated account.
2. `backend/src/controllers/aiController.js` trims the question to 500 characters.
   Some monthly, category and top-expense requests take a deterministic path.
   Unsupported requests may receive HTTP 422.
3. `backend/src/services/aiIntent.js` maps remaining questions to an allowlisted
   tool and arguments. `aiToolContracts.js` validates those arguments.
4. `backend/src/services/aiFinancialTools.js` dispatches to
   `financialFacts.js` or `consumptionAnalytics.js`. These query the authenticated
   user's MongoDB records and construct structured facts. Goal calculations use
   `backend/src/utils/goalCalculations.js` and `goalAffordability.js`.
5. `backend/src/config/aiModel.js` selects Groq or OpenRouter. When configured,
   the controller sends the question and bounded facts to the provider for
   qualitative explanation. It rejects numeric claims using `aiAnswerSafety.js`.
   Provider errors can produce a deterministic fallback.
6. Successful responses contain `answer`, `source`, `answerVerified` and
   `facts` with tool names and results. An error response contains `message`.
   The frontend renders verified facts separately in
   `frontend/src/components/VerifiedFinancialFacts.jsx`.

The evaluation mounts the actual AI router on an ephemeral loopback Express
listener. It uses real middleware, models, database aggregations and provider
calls. It does not start the complete server or exercise the browser. Tokens
are signed for synthetic accounts with an ephemeral secret.

Tool names are observable in returned facts. Arguments are not returned, so
the CSV labels selector replay as inferred. Deterministic paths may bypass
that selector entirely. Database timings sum command durations and can overlap.
