# Assistant grounding regression

The earlier live evaluation had 55/55 structured fact checks and 1/2 accepted explanations judged fully correct. One explanation claimed a higher savings rate despite both periods being 76%.

Personal monthly explanations now use backend-constructed comparison sentences. A provider can select exact sentences, and the application rejects additional or altered text. Other tool types without approved sentences use the deterministic fallback. The UI still displays the underlying financial figures. This trades explanation flexibility for bounded claims.

Regression cases cover equal rates, unsupported trends, invented merchants, changed periods, extra recommendations, incomplete facts and zero income. The focused run passed 22/22 including the date regression. A live provider was not configured in the isolated lab, so no new live response quality or hallucination rate is claimed.
