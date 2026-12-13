# WriteRight — Groq Model & Endpoint Configuration Fix Report

## Security Notice

A Groq API key was previously exposed in conversation and must be treated as compromised (revoked/rotated in the Groq Console). No real API key is stored in source code, tests, documentation, backups, or the production ZIP package. All automated tests use synthetic local mock placeholders.

## 1. Root Cause Investigation (HTTP 404)

Inspecting [ai-provider.js](file:///d:/Projects/New%20folder/writeright/ai-provider.js), [background.js](file:///d:/Projects/New%20folder/writeright/background.js), and [popup.js](file:///d:/Projects/New%20folder/writeright/popup.js) identified three causes of GroqCloud HTTP 404 failures and configuration drift:

1. **Base URL vs. Chat Completions path:** When a user configured Groq's API base URL (`https://api.groq.com/openai/v1` or `https://api.groq.com/openai/v1/`), `createOpenAiCloudAdapter('groq')` sent `POST` directly to `/openai/v1` without appending `/chat/completions`, producing HTTP 404. Accidental duplicate segments (e.g. `/chat/completions/chat/completions` or `/openai/v1/openai/v1`) were also not collapsed.
2. **Default model preset mismatch:** `PROVIDER_PRESETS.groq.model` in `ai-provider.js` and `AI_PRESETS.groq.model` in `popup.js` defaulted to `llama-3.3-70b-versatile` instead of `openai/gpt-oss-120b`.
3. **Opaque 404 diagnostics & Test Connection config fallback:** HTTP 404 errors did not surface the actual resolved endpoint URL or model ID, and `testAiConnection()` in `background.js` did not fall back to saved `aiProviders.groq` settings when fields were omitted.

## 2. Fixes Applied

- **[ai-provider.js](file:///d:/Projects/New%20folder/writeright/ai-provider.js):**
  - Updated `PROVIDER_PRESETS.groq` to `baseUrl: 'https://api.groq.com/openai/v1'`, `endpoint: 'https://api.groq.com/openai/v1/chat/completions'`, and `model: 'openai/gpt-oss-120b'` (preserving the `openai/` prefix).
  - Added `resolveChatCompletionsEndpoint()` to normalize base URLs (`.../openai/v1` → `.../openai/v1/chat/completions`) and collapse duplicate `/openai/v1` or `/chat/completions` paths while enforcing HTTPS validation.
  - Kept `stream: false` and `Authorization: Bearer <USER_API_KEY>` + `Content-Type: application/json` for both Test Connection and AI rewriting.
  - Enriched HTTP 404 diagnostics to safely report the resolved endpoint (`origin + pathname`), model ID, HTTP status `404`, and sanitized provider error message (redacting any echoed `Bearer` or `gsk_`/`sk-`/`AIza` tokens).
- **[background.js](file:///d:/Projects/New%20folder/writeright/background.js):**
  - Updated `testAiConnection()` to fall back to the same persisted `aiProviders[providerId]` / `aiApiKeys[providerId]` configuration used by `runAi()`, without ever overriding user-entered values with hardcoded models.
- **[popup.js](file:///d:/Projects/New%20folder/writeright/popup.js):**
  - Updated `AI_PRESETS.groq.model` to `'openai/gpt-oss-120b'`.

## 3. Verification Summary

- **Mocked Automated Tests (`node --test tests/*.test.js`):** All tests pass (including 4 new regression tests in [groq-config-fix.test.js](file:///d:/Projects/New%20folder/writeright/tests/groq-config-fix.test.js) covering endpoint normalization, duplicate-path collapsing, `openai/gpt-oss-120b` preservation, `stream: false`, reload persistence, HTTP 404 diagnostics with key redaction, invalid model, and HTTP 401).
- **Live Groq API Testing:** **Not executed in this environment** (no real API key is used or stored). To verify live connectivity in Chrome, generate a fresh Groq API key in Groq Console, paste it into the WriteRight popup under **GroqCloud** with model `openai/gpt-oss-120b`, click **Save**, and click **Test Connection**.
