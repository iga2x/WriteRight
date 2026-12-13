# WriteRight — Phase 11: Complete AI Provider Test Report

**Verification Date:** 2026-12-13  
**Backups Saved Before Changes:** `backups/phase11/` (`ai-provider.js`, `background.js`, `popup.html`, `popup.js`)  
**Automated Test Suite (`node --test tests/*.test.js`):** **96 / 96 passed** (`0` failed across 10 suites)  
**Production JS Syntax Checks (`node --check dist/writeright-1.0.0/*.js`):** **5 / 5 passed**

> **Verification Honesty Policy:** Mock tests verify adapter registration, configuration validation, endpoint/header/body construction, response parsing, HTTP `400/401/403/404/429/500`, invalid JSON, malformed payloads, empty model IDs, missing API keys, timeouts, and network failures completely offline. **No provider is marked `LIVE TEST PASSED` unless a real live API response succeeded.**

---

## 1. Provider Verification Matrix

| Provider | Adapter Implemented | Mock Tests Passed | Live Tests Passed | API Key Required | Endpoint Verified (Spec / Code) | Default Model ID (Configurable) | Known Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Google Gemini** (`gemini`) | Yes (`x-goog-api-key`, `generateContent`) | **MOCK TEST PASSED** | **NOT CONFIGURED** (no key in test runner) | Yes | `https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` | `gemini-3.8-flash` (fixed `gemini-2.0-flash` retirement mismatch; never silently switches model inside adapter) | Rate-limited free tier; model deprecations require updating Model ID in popup. |
| **Groq** (`groq`) | Yes (OpenAI-compatible `Bearer`) | **MOCK TEST PASSED** | **NOT CONFIGURED** (no key) | Yes | `https://api.groq.com/openai/v1/chat/completions` | `llama-3.3-70b-versatile` | Rate-limited free developer tier; quota varies by model. |
| **OpenRouter** (`openrouter`) | Yes (OpenAI-compatible `Bearer` + `X-Title`) | **MOCK TEST PASSED** | **NOT CONFIGURED** (no key) | Yes | `https://openrouter.ai/api/v1/chat/completions` | `meta-llama/llama-3.3-70b-instruct:free` | `:free` models can become temporarily unavailable (`404`/`503`) or rate-limited (`429`). |
| **Cohere** (`cohere`) | Yes (Native Cohere v2 Chat `message.content[].text`) | **MOCK TEST PASSED** | **NOT CONFIGURED** (no key) | Yes | `https://api.cohere.com/v2/chat` | `command-r-08-2024` | Native v2 schema (not OpenAI-compatible); Trial keys are rate-limited. |
| **SambaNova** (`sambanova`) | Yes (OpenAI-compatible `Bearer`) | **MOCK TEST PASSED** | **NOT CONFIGURED** (no key) | Yes | `https://api.sambanova.ai/v1/chat/completions` | `Meta-Llama-3.3-70B-Instruct` | Rate-limited free developer tier; model list evolves. |
| **NVIDIA NIM** (`nvidia`) | Yes (OpenAI-compatible `Bearer`) | **MOCK TEST PASSED** | **NOT CONFIGURED** (no key) | Yes | `https://integrate.api.nvidia.com/v1/chat/completions` | `meta/llama-3.1-8b-instruct` | Limited trial credits for eligible NVIDIA accounts. |
| **Ollama** (`ollama`) | Yes (`/api/chat` + `/api/tags` model listing) | **MOCK TEST PASSED** | **UNAVAILABLE** (`ECONNREFUSED` on `:11434`) | No (Local) | `http://localhost:11434/api/chat` | `llama3.2` | Requires Ollama running locally with the selected model pulled. |
| **LM Studio** (`lmstudio`) | Yes (`/v1/chat/completions` + `/v1/models` listing) | **MOCK TEST PASSED** | **UNAVAILABLE** (`ECONNREFUSED` on `:1234`) | No (Local) | `http://localhost:1234/v1/chat/completions` | `local-model` | Requires LM Studio local server enabled with a loaded model. |
| **Custom OpenAI-compatible** (`openai-compatible`) | Yes (HTTPS remote / HTTP localhost only) | **MOCK TEST PASSED** | **NOT CONFIGURED** (user-defined) | Optional (local) / Required (remote) | User-configured (`https://...` remote or `http://localhost...`) | User-configured | Rejects plaintext remote `http://`, embedded credentials, and SSRF metadata IPs. |
| **Anthropic** (`anthropic`, preserved) | Yes (Native Messages API `x-api-key`) | **MOCK TEST PASSED** | **NOT CONFIGURED** (no key) | Yes | `https://api.anthropic.com/v1/messages` | `claude-3-5-haiku-latest` | Paid API (usage-based billing). |

---

## 2. Clear Separation of Results

1. **Mock tests passed (10 / 10 providers — offline, zero API keys, zero internet):**
   - Google Gemini, Groq, OpenRouter, Cohere, SambaNova, NVIDIA NIM, Ollama, LM Studio, Custom OpenAI-compatible, Anthropic.
2. **Live tests passed (0 / 10 in automated runner):**
   - None in the automated test environment (no user API keys stored in repo/CI and no local LLM servers running). Users run live tests on demand via the **Test Connection** button in the popup with their own API key or running local server.
3. **Providers not live-tested because API keys are missing (`NOT CONFIGURED`):**
   - Google Gemini, Groq, OpenRouter, Cohere, SambaNova, NVIDIA NIM, Anthropic, Custom OpenAI-compatible (remote).
4. **Providers unavailable because local servers are not running (`UNAVAILABLE`):**
   - Ollama (`127.0.0.1:11434` returned `ECONNREFUSED`), LM Studio (`127.0.0.1:1234` returned `ECONNREFUSED`).

---

## 3. Security Verification

- API keys are stored strictly in `chrome.storage.local` (never in source code, ZIP packages, `chrome.storage.sync`, logs, or docs).
- The popup explicitly discloses that `chrome.storage.local` is local browser storage and **not** a hardened secrets vault.
- **Test Connection** sends only `"Reply with OK."` (`maxTokens: 8`) — never user writing content.
- AI rewriting (`aiEnabled: false`) and fallback (`aiAllowFallback: false`) remain **off by default** and never silently switch providers or models.
