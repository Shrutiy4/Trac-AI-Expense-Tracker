# Provider diagnosis

The application selects Groq when AI_PROVIDER is groq, and OpenRouter otherwise.
The configured runtime selected Groq. The OpenRouter key's presence does not
override that selection. Configuration values and credentials are omitted.
See backend/src/config/aiModel.js.

The controller sends a chat-completions POST with a system instruction, a
JSON-encoded user question and, where applicable, bounded backend facts.
The request uses temperature 0.2 and max_tokens 400. Financial tool selection
is local. No provider tool calls are required.

The synthetic diagnostic in backend/scripts/diagnose_ai_provider.js returned
HTTP 400 for the application payload. Its sanitized error category identified
an unsupported request field. Removing the OpenRouter-specific usage field
returned HTTP 404 for the configured model. A minimal request also returned
404. The authenticated Groq model catalog returned HTTP 200 and did not list
the configured model or the former default. This establishes a separate
model availability issue.

The controller now sends usage.include only to OpenRouter. The Groq default
is openai/gpt-oss-20b, listed in the catalog during diagnosis. An explicit
GROQ_MODEL still takes precedence. The benchmark selected that available model
in its process only. Update a locally configured override if it still points
to an unavailable model. No environment file was edited.

The live benchmark received successful provider responses and HTTP 429 rate
limits. The application retries transient failures within its time budget and
returns verified facts with a deterministic fallback when available. A general
education request without facts can return a provider-unavailable response.
Provider success does not by itself establish explanation quality.
