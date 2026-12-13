# WriteRight — Optional AI Writing Assistant

WriteRight keeps **LanguageTool** as its primary real-time grammar checker. The AI Writing Assistant is **strictly optional (disabled by default)** and kept in a separate provider module (`ai-provider.js`).

---

## 1. Supported AI Actions

When enabled in the popup, the **AI Writing Assistant** section appears in the review panel with a clear **AI** badge and supports 10 explicit actions:

1. **Rewrite sentence** (`rewrite`)
2. **Improve clarity** (`clarity`)
3. **Professional tone** (`tone_professional`)
4. **Casual tone** (`tone_casual`)
5. **Formal tone** (`tone_formal`)
6. **Shorten text** (`shorten`)
7. **Expand text** (`expand`)
8. **Explain grammar mistakes** (`explain`) — informational preview (Copy / Discard)
9. **Suggest alternatives** (`alternatives`) — informational preview (Copy / Discard)
10. **Improve paragraph structure** (`structure`)

---

## 2. Privacy & Safety Guarantees

- **Opt-in only:** Disabled by default (`aiEnabled: false`).
- **Never automatic:** AI requests only run when you explicitly click **Run** in the review panel (`userTriggered: true`).
- **Never sends full long documents:** Only sends the text you explicitly selected (or, if nothing is selected, only the current paragraph/sentence up to `2,500` characters).
- **Explicit user approval required:** AI output is always displayed in a preview box with **Apply**, **Copy**, and **Discard** buttons. Text is never replaced automatically, and applying an AI rewrite verifies that the original text has not changed and records an Undo entry.
- **No hardcoded keys & local-only credential storage:** Zero private API keys exist in the extension source code. Optional cloud API keys are stored strictly in `chrome.storage.local` on your device (never synced via `chrome.storage.sync`).
- **Clear AI indicator:** The review panel always labels AI controls, loading states, and generated output with an **AI** badge and the active provider/model name.

---

## 3. Setup Guide

### Option A: Local LLM via Ollama (Recommended for Privacy)

1. Install [Ollama](https://ollama.com/) and pull a model:
   ```bash
   ollama pull llama3.2
   ```
2. Start Ollama (if connecting from a Chrome extension, ensure `OLLAMA_ORIGINS` allows the extension or run on `http://localhost:11434`).
3. Open the WriteRight popup → **Optional AI assistant**:
   - Turn on **Enable AI rewriting**.
   - Select **Local Ollama**.
   - Endpoint: `http://localhost:11434/api/chat`, Model: `llama3.2`, leave API key blank.
   - Click **Save AI settings** and approve Chrome's host permission for `http://localhost:11434`.

### Option B: Local OpenAI-Compatible Server (LM Studio, vLLM, LocalAI)

1. Start your local server (e.g., LM Studio on `http://localhost:1234`).
2. Select **OpenAI-compatible (Local / Cloud)** in the popup, set the endpoint to `http://localhost:1234/v1/chat/completions`, enter your loaded model name, leave API key blank, and click **Save AI settings**.

### Option C: Optional Cloud Providers

- **OpenAI-compatible cloud:** Set endpoint to `https://api.openai.com/v1/chat/completions` (or another compatible provider), set your model, and paste your personal API key.
- **Anthropic:** Select **Anthropic (Cloud)**, keep `https://api.anthropic.com/v1/messages`, choose a model, and paste your personal API key.
- **Google Gemini:** Select **Google Gemini (Cloud)**, keep `https://generativelanguage.googleapis.com/v1beta/models`, choose a model (e.g. `gemini-3.8-flash`), and paste your personal API key.

---

## 4. Adding New Providers

`ai-provider.js` exposes `registerProvider(id, adapter)` so additional providers can be registered without modifying the core UI or grammar engine:

```javascript
WriteRightAI.registerProvider('my-provider', {
  async request({ endpoint, model, apiKey, system, user }) {
    // Perform fetch and return { text, model, provider }
    return { text: '...', model, provider: 'my-provider' };
  },
});
```
