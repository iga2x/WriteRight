# WriteRight — Phase 12: AI Reliability & Timeout Investigation Report

**Backups Saved:** `backups/phase12/ai-provider.js`  
**Automated Suites:** `tests/ai-providers-complete.test.js`, `tests/ai-providers-extended.test.js`, `tests/ai-integration.test.js`, `tests/phase12-regressions.test.js`

---

## 1. Timeout Investigation & Hardening (`ai-provider.js`)

1. **Cold-Start Timeout Headroom:** Increased default timeouts so slower cloud reasoning models and local LLM cold starts do not falsely time out:
   - Cloud AI actions (`AI_TIMEOUT_MS`): `30s` → **`45s`**
   - Local LLM actions (`LOCAL_AI_TIMEOUT_MS` for Ollama / LM Studio / localhost): `30s` → **`60s`**
   - `testProviderConnection` (`TEST_CONN_TIMEOUT_MS`): `12s` → **`20s`**
2. **Timeout vs. Cancellation:** `fetchJsonWithTimeout` now inspects `controller.signal.reason` to distinguish explicit `'cancelled'` aborts from `'timeout'` aborts.
3. **Granular Error Classification (`errorKind` + `status`):** Every failure mode is now explicitly distinguished without leaking API keys:
   - **Missing API key:** `status: 'NOT CONFIGURED'`, `errorKind: 'missing_key'`
   - **Invalid API key (`401`/`403`):** `status: 'FAILED'`, `errorKind: 'auth'`
   - **Invalid model (`400`/`404` mentioning model):** `status: 'FAILED'`, `errorKind: 'invalid_model'`
   - **Incorrect endpoint (`invalid_config` or route `404`):** `status: 'FAILED'`, `errorKind: 'invalid_endpoint'`
   - **Rate limit (`429`):** `status: 'RATE LIMITED'`, `errorKind: 'rate_limited'`
   - **Server unavailable (network failure, `502`/`503`/`504`):** `status: 'UNAVAILABLE'`, `errorKind: 'unavailable'`
   - **Request timeout:** `status: 'UNAVAILABLE'`, `errorKind: 'timeout'`
   - **Malformed / invalid JSON response:** `status: 'FAILED'`, `errorKind: 'invalid_json'` / `'malformed'`

---

## 2. Provider Coverage (Mocked Offline vs. Live)

All 10 providers (**Gemini, Groq, OpenRouter, Cohere, SambaNova, NVIDIA NIM, Ollama, LM Studio, Custom OpenAI-compatible, Anthropic**) pass 100% of offline mocked HTTP tests (**99 / 99** total automated tests passing).

- **Unresolved / Needs Manual Chrome Verification:** Live end-to-end AI requests against real cloud provider endpoints (with the user's own API keys) and live local Ollama/LM Studio instances cannot be verified from this offline test environment and should be verified directly using the popup's **Test Connection** button and the review panel's **Run** button in Chrome.
