# WriteRight — Gemini Provider Diagnostic & Reliability Report

**Backups Saved:** `backups/gemini_diag/` (`ai-provider.js`, `popup.html`, `popup.js`)  
**Regression Tests:** `tests/gemini-diagnostic.test.js` & `tests/phase15-gemini-interactions.test.js`  
**Other Providers Untouched:** Groq, OpenRouter, Ollama, LM Studio, Cohere, SambaNova, NVIDIA NIM, Anthropic, Grammar Engine, Correction Manager, and AI Approval Flow were **not modified**.

---

## 1. End-to-End Gemini Request Trace

- **Endpoint:** `POST https://generativelanguage.googleapis.com/v1beta/interactions` (legacy `/v1beta/models` auto-upgraded without duplicating `/v1beta`)
- **Authentication:** `x-goog-api-key` header (never placed in URL query string, never logged, never shown in errors)
- **Model ID:** Exact configured model ID (default `gemini-3.8-flash`, never prefixed with `models/`)
- **Request Body:** `{ "model": "gemini-3.8-flash", "input": "...", "system_instruction": "...", "store": false }`
  - `store: false` disables server-side interaction storage for privacy.
  - **Test Connection** sends only the synthetic prompt `"Reply with exactly OK."` (never user writing content) and shares the exact same `gemini` adapter and `parseGeminiInteractionsResponse()` parser as AI rewriting.
- **Response Parsing:** Dedicated Interactions API parser (`parseGeminiInteractionsResponse`, separate from `generateContent`) supporting `steps[].model_output.content`, `model_output.content`, and `outputs[].text`.

---

## 2. Timeout, 503 & Diagnostic Improvements

1. **Bounded Retry for Transient `502`/`503`/`504` Only:** Performs at most **1** bounded retry (`800ms` backoff) exclusively on transient `502`/`503`/`504` high-demand errors. Never retries `400`, `401`, `403`, `404`, `429`, or `timeout` (preventing duplicate billing or uncontrolled retries).
2. **Helpful `503` Guidance:** When Google returns persistent HTTP `503`, WriteRight displays: *"Google Gemini is temporarily unavailable due to high demand (HTTP 503). Your API key and configuration look valid — please try again shortly."*
3. **Elapsed Time & HTTP Telemetry in Popup (`popup.html` & `popup.js`):**
   - Displays **Last HTTP status** (`HTTP 200`, `HTTP 503`, etc.), **Last test duration** (`latencyMs`), and **Last successful live test** timestamp per provider.
   - Supports external `AbortController` cancellation (`diagnosticStatus: 'ABORTED'`) distinct from `TIMEOUT`.
   - Never displays `LIVE TEST PASSED` after a mock test.

---

## 3. Mocked vs. Real Live Gemini Status (Honest Disclosure)

- **Mocked HTTP Tests (`tests/gemini-diagnostic.test.js` + full suite):** **PASS** (110/110 automated tests passing).
- **Live Google Gemini API:** User's prior live Chrome test confirmed Google's `POST /v1beta/interactions` endpoint accepted the request and API key for `gemini-3.8-flash`, returning a genuine server-side HTTP `503` (*"currently experiencing high demand"*). A live `200 OK` response depends on Google's server capacity and should be re-checked with **Test Connection** in Chrome once the demand spike clears.
