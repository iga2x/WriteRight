# WriteRight — Privacy Policy

**Effective Date:** 2026-12-13  
**Extension:** WriteRight — Grammar & Writing Assistant

WriteRight is designed to work privately out of the box and give you explicit control over whether any text ever leaves your device.

---

## 1. Grammar Checking Modes & Data Transmission

- **Built-in WriteRight Grammar (Default — Offline):** Runs 100% locally inside your browser. **Zero writing text leaves your device**, and no internet connection, account, API key, or Docker installation is required.
- **LanguageTool Cloud (Optional — Explicit Consent Required):** Disabled by default. Only enabled if you explicitly choose **LanguageTool Cloud**, check the privacy consent box, and configure your authorized LanguageTool endpoint/credentials. When enabled, up to `20,000` characters of an active text field are sent over HTTPS to LanguageTool subject to your LanguageTool plan and privacy policy.
- **Local LanguageTool Server (Optional — Self-Hosted):** Sends text only to your own self-hosted server (default `http://localhost:8010/v2`). Text stays on your own machine/network and never goes to external cloud servers.
- **No silent provider switching:** WriteRight never silently falls back to an external grammar provider if your selected provider is unavailable.

## 2. Optional AI Writing Assistant (Opt-In)

- The AI Writing Assistant is **disabled by default** and completely separate from grammar checking.
- If you explicitly enable it and click **Run** on selected text, WriteRight sends **only** the selected text (or current paragraph up to `2,500` characters) to the primary provider you configured (Local Ollama, LM Studio, Custom OpenAI-compatible, Google Gemini, GroqCloud, OpenRouter, Cohere, SambaNova, NVIDIA NIM, or Anthropic).
- Clicking **Test Connection** sends only a minimal synthetic prompt (`"Reply with OK"`) and never transmits your writing content.
- Automatic provider fallback (**Allow fallback provider**) is **disabled by default** and never activates without your explicit consent.
- AI output is always previewed and requires your explicit click on **Apply** before modifying text.

## 3. Data We Do NOT Collect

WriteRight does **not** collect, sell, share, or log:
- Browsing history or visited URLs (the active tab's hostname is read locally in the popup solely for your per-site enable/disable toggle).
- Passwords, OTPs, payment fields, email/login inputs, or cookies.
- Analytics, telemetry, or console logs containing your writing content.

## 4. Storage & Credentials

- **Settings (`chrome.storage.sync`):** Preferences (enabled state, disabled sites, personal dictionary, language, strict mode, theme, selected grammar/AI provider, consent flags, and non-secret endpoint URLs).
- **Credentials (`chrome.storage.local` only):** Optional LanguageTool and AI API keys belong to you, are stored strictly locally on your device, and are never synced to cloud profiles or hardcoded in extension files. **Important:** Browser local storage (`chrome.storage.local`) is not a hardened hardware/OS secrets vault.
- **Temporary Cache (`chrome.storage.session`):** Optional external grammar results are cached using non-reversible 64-bit hashed keys and cleared when Chrome closes.
- **Smart Personal Dictionary Lookup (Optional, User-Triggered):** Your Personal Dictionary is stored locally on your device (`chrome.storage.local` + plain word list in `chrome.storage.sync`) and is never uploaded automatically. **Auto-fill details** checks the built-in offline dictionary first (zero network). Clicking **Online lookup** sends only that single word to `https://api.dictionaryapi.dev`; clicking **AI enrich** sends only that single word (and any optional short context hint you type) to your configured AI provider — never your private writing documents.
