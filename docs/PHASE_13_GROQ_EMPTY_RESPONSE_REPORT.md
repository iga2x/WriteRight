# WriteRight — Phase 13: Groq Empty Response Investigation Report

**Backups Saved:** `backups/phase13/ai-provider.js`  
**Regression Tests:** `tests/groq-empty-response.test.js`  
**Automated Suite:** **101 / 101 passed** (`0` failed across 12 suites)  
**Production JS Syntax Checks:** **5 / 5 passed**

---

## 1. Groq Request Lifecycle Audit

Both **Test Connection** (`popup.js` → `background.js:testAiConnection` → `ai-provider.js:testProviderConnection`) and **AI Rewriting** (`content.js` → `background.js:runAi` → `ai-provider.js:runAiAction`) call the exact same `groq` adapter (`createOpenAiCloudAdapter('groq')`):

- **Endpoint:** `POST https://api.groq.com/openai/v1/chat/completions`
- **Headers:** `Authorization: Bearer <API_KEY>`, `Content-Type: application/json`
- **Payload:** `{ model, stream: false, temperature: 0.3, messages: [{ role: 'system', ... }, { role: 'user', ... }], max_tokens? }`

### Root Causes Found
1. **Missing explicit `stream: false`:** OpenAI-compatible payloads (`groq`, `openrouter`, `nvidia`, `sambanova`, `lmstudio`, `openai-compatible`) did not explicitly include `stream: false`.
2. **Too-small `max_tokens: 8` on Test Connection:** On reasoning-capable Groq models (e.g., `qwen/qwen3-32b`, `openai/gpt-oss-*`, `deepseek-r1-distill-*`), `max_tokens: 8` exhausts the token budget in `message.reasoning` (`finish_reason: "length"`), leaving `choices[0].message.content` empty (`""` or `null`).
3. **Coarse empty-response error handling:** Previously, `createOpenAiCloudAdapter` collapsed missing `choices`, missing `message`, refusal responses, reasoning-only responses, missing `content`, and empty `content` into one generic `"GroqCloud returned an empty response."` message without HTTP status, model ID, or failure category.

---

## 2. Fixes Applied (`ai-provider.js`)

1. Added explicit `stream: false` to all OpenAI-compatible request payloads.
2. Increased `testProviderConnection` `maxTokens` from `8` to `64` so reasoning-capable models have headroom to emit `"OK"` without changing the configured model (never silently switches models).
3. Added `parseOpenAiChatResponse(data, { providerId, providerLabel, model, httpStatus })` shared across `groq`, `openrouter`, `nvidia`, `sambanova`, `lmstudio`, and `openai-compatible`, distinguishing:
   - Valid string or text-part-array `choices[0].message.content`
   - `provider_error` (error JSON inside HTTP 200)
   - `missing_choices`, `missing_message`, `missing_content`, `empty_content`
   - `refusal` (`message.refusal`)
   - `reasoning_only` (`message.reasoning` / `message.reasoning_content` with empty `content` + `finish_reason`)
   - `empty_body` (`bodyEmpty: true` on empty raw HTTP response) vs `invalid_json` (`bodyEmpty: false`)
4. Added safe diagnostic fields (`httpStatus`, `provider`, `model`, `errorKind`, `bodyEmpty`, `missingContent`) to `testProviderConnection` results — never logging or displaying API keys or user writing content.

---

## 3. Mocked vs. Live Groq Status (Honest Disclosure)

- **Mocked HTTP Tests (`tests/groq-empty-response.test.js` & `tests/ai-providers-complete.test.js`):** **PASS** (101/101 total tests passing).
- **Real Live Groq API (`https://api.groq.com/openai/v1/chat/completions`):** **NOT EXECUTED** in this environment (no Groq API key stored in the workspace). To verify live, reload `dist/writeright-1.0.0/` in Chrome, select **GroqCloud** with your own API key and model ID (e.g., `llama-3.3-70b-versatile`), and click **Test Connection** — if the model returns a reasoning-only or empty payload, the popup now shows the exact diagnostic category, HTTP status, model ID, and `finish_reason`.
