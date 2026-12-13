# WriteRight — Phase 15: Gemini Interactions API & Timeout Fix Report

**Backups Saved:** `backups/phase14_15/` (`ai-provider.js`, `popup.js`)  
**Regression Tests:** `tests/phase15-gemini-interactions.test.js`  
**Automated Suite:** **107 / 107 passed** (`0` failed across 14 suites)

---

## 1. Root Cause of Gemini Live Timeout / Failure

`ai-provider.js` was calling the legacy `generateContent` endpoint (`POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`) with `systemInstruction` + `contents` and parsing `candidates[0].content.parts`, rather than Google's recommended **Interactions API** for `gemini-3.8-flash` (`POST https://generativelanguage.googleapis.com/v1beta/interactions`).

---

## 2. Fixes Applied (`ai-provider.js` & `popup.js`)

1. **Interactions API Endpoint & Normalization:**
   - Updated default Gemini endpoint to `https://generativelanguage.googleapis.com/v1beta/interactions`.
   - Added `resolveGeminiInteractionsEndpoint()` (and popup auto-upgrade) so previously saved `https://generativelanguage.googleapis.com/v1beta/models` upgrades cleanly to `/v1beta/interactions` with **no duplicate `/v1beta`**.
   - Sends exact model ID (`gemini-3.8-flash`, **never** prefixed with `models/`) in the JSON body: `{ model, system_instruction, input }` with `x-goog-api-key` header.
2. **Dedicated Interactions Response Parser (`parseGeminiInteractionsResponse`):**
   - Extracts text from `steps[].model_output.content` / `steps[].model_output.text`, top-level `model_output.content` / `model_output.text`, and `outputs[].text` / `outputs[].content` (does **not** use the `generateContent` `candidates[]` parser).
   - Rejects `status: 'failed'`, `error`, and empty outputs cleanly.
3. **Distinct Diagnostic Statuses (`diagnosticStatus`):**
   - `LIVE_TEST_PASSED`, `INVALID_API_KEY`, `MODEL_NOT_FOUND`, `RATE_LIMITED`, `NETWORK_ERROR`, `TIMEOUT`, `INVALID_RESPONSE`, `NOT_CONFIGURED`.
   - Never exposes API keys in errors or logs.
4. **Shared Adapter:** Both **Test Connection** and **AI Rewriting** call the exact same `gemini` Interactions adapter.

---

## 3. Live vs. Mocked Status (Honest Disclosure)

- **Mocked HTTP Tests (`tests/phase15-gemini-interactions.test.js`):** **PASS** (107/107 total tests passing).
- **Live Google Gemini API (`https://generativelanguage.googleapis.com/v1beta/interactions`):** **NOT EXECUTED** in the automated test runner (no Gemini API key stored in the workspace). To verify live, reload `dist/writeright-1.0.0/` in Chrome, open **Optional AI assistant** → **Google Gemini (Cloud)** (confirm endpoint is `https://generativelanguage.googleapis.com/v1beta/interactions` and model is `gemini-3.8-flash`), click **Save**, and click **Test Connection**.
