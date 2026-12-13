# WriteRight — AI Provider Setup Guide

WriteRight keeps **LanguageTool** as its primary grammar checker. The **Optional AI Assistant** is disabled by default and lets you connect either a private local LLM or your own cloud API key.

> **Security Note:** API keys you enter in WriteRight are stored locally on your device in `chrome.storage.local` (never synced to cloud profiles and never included in extension source code). However, local browser extension storage is **not** a hardened hardware/OS secrets vault — use scoped keys and rotate them if needed.

---

## General Configuration Steps

1. Click the green **W** WriteRight icon in Chrome's toolbar.
2. Expand **Optional AI assistant** and turn on **Enable AI rewriting**.
3. Choose a **Primary provider**, verify the **Endpoint URL** and **Model ID**, and paste your **API key** (if required).
4. Click **Save** and approve Chrome's host permission prompt for that provider's origin.
5. Click **Test Connection** — WriteRight sends a minimal `"Reply with OK."` ping (never your writing content) and updates **Live** status to `LIVE TEST PASSED` (or `NOT CONFIGURED`, `RATE LIMITED`, `UNAVAILABLE`, or `FAILED`).

---

## Local Providers (No API Key Required)

### 1. Ollama (Local)
- **Install:** Download from [ollama.com](https://ollama.com/) and pull a model: `ollama pull llama3.2`
- **Endpoint:** `http://localhost:11434/api/chat`
- **Model ID:** `llama3.2` (or any model shown by `ollama list`)
- **API Key:** Leave blank.

### 2. LM Studio (Local)
- **Install:** Download from [lmstudio.ai](https://lmstudio.ai/), download a model, and start the **Local Server** on port `1234`.
- **Endpoint:** `http://localhost:1234/v1/chat/completions`
- **Model ID:** Enter the exact loaded model ID shown in LM Studio (default placeholder: `local-model`).
- **API Key:** Leave blank.

### 3. Custom OpenAI-Compatible Provider
- **Endpoint:** Any `https://` OpenAI-compatible `/v1/chat/completions` URL (or `http://localhost...` for local servers like vLLM/LocalAI). Plaintext `http://` is rejected for remote hosts.
- **Model ID:** Your server's exact model ID.
- **API Key:** Optional for localhost; required for remote HTTPS endpoints.

---

## Cloud Providers (Rate-Limited Free / Trial Tiers Subject to Provider Terms)

> Free and trial tiers are subject to each provider's current rate limits, quotas, and terms of service. WriteRight does not promise unlimited free API access.

### 4. Google Gemini
- **Get a key:** [Google AI Studio](https://aistudio.google.com/apikey)
- **Endpoint:** `https://generativelanguage.googleapis.com/v1beta/models`
- **Model ID:** `gemini-3.8-flash` (or another currently available Gemini model)

### 5. GroqCloud
- **Get a key:** [Groq Console](https://console.groq.com/keys)
- **Endpoint:** `https://api.groq.com/openai/v1/chat/completions`
- **Model ID:** `llama-3.3-70b-versatile`

### 6. OpenRouter
- **Get a key:** [OpenRouter Keys](https://openrouter.ai/keys)
- **Endpoint:** `https://openrouter.ai/api/v1/chat/completions`
- **Model ID:** `meta-llama/llama-3.3-70b-instruct:free` (or another explicitly selected `:free` model; availability varies)

### 7. Cohere
- **Get a key:** [Cohere Dashboard](https://dashboard.cohere.com/api-keys) (Trial key available with rate limits)
- **Endpoint:** `https://api.cohere.com/v2/chat`
- **Model ID:** `command-r-08-2024`

### 8. SambaNova
- **Get a key:** [SambaNova Cloud](https://cloud.sambanova.ai/apis)
- **Endpoint:** `https://api.sambanova.ai/v1/chat/completions`
- **Model ID:** `Meta-Llama-3.3-70B-Instruct`

### 9. NVIDIA NIM
- **Get a key:** [NVIDIA Build](https://build.nvidia.com/) (developer trial credits for eligible accounts)
- **Endpoint:** `https://integrate.api.nvidia.com/v1/chat/completions`
- **Model ID:** `meta/llama-3.1-8b-instruct`

### 10. Anthropic (Paid API)
- **Get a key:** [Anthropic Console](https://console.anthropic.com/)
- **Endpoint:** `https://api.anthropic.com/v1/messages`
- **Model ID:** `claude-3-5-haiku-latest`
