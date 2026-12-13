# WriteRight — Privacy Architecture (Phase 17)

1. **Offline-First Default:** Fresh installs default to `grammarProvider: 'builtin'` and `aiEnabled: false`. No writing content is transmitted over the network unless the user explicitly enables an external grammar or AI service.
2. **Explicit Consent Gate:** Switching to `languagetool-cloud` requires checking the explicit consent box (`grammarCloudConsent: true`). `background.js` blocks outbound Cloud checks if consent is false.
3. **Zero Silent Fallback:** Neither grammar providers nor AI providers ever silently switch to another provider when unavailable (`aiAllowFallback` is `false` by default; grammar providers never auto-fallback).
4. **Local-Only Credential Storage:** Optional LanguageTool and AI API keys are stored only in `chrome.storage.local` (never `chrome.storage.sync`, never hardcoded, never in ZIP/logs/docs), with explicit disclosure that browser local storage is not a hardened secrets vault.
5. **Minimal Synthetic Health Checks:** Both grammar **Test Connection** (`"This is a test."`) and AI **Test Connection** (`"Reply with OK"`) never send user writing content.
6. **Chrome Web Store Alignment:** Minimal permissions (`storage`, `activeTab`), interactive `optional_host_permissions`, zero browsing history/analytics collection, and `docs/PRIVACY_POLICY.md` aligned 1:1 with runtime behavior.
