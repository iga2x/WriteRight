# WriteRight Phase 22 — Privacy & Security Review

## 1. Local-First Guarantees Preserved

- **Offline Built-in default:** `grammarProvider: 'builtin'` runs 100% locally in the browser with `spell-engine.js` and `grammar-engine.js`. Zero writing text leaves the device by default.
- **No new permissions:** `manifest.json` keeps minimum required permissions (`storage`, `activeTab`, `https://api.languagetool.org/*`, and user-gesture `optional_host_permissions: ["*://*/*"]`). No unrestricted broad permissions were added.
- **Sensitive field protection:** Password, OTP, 2FA, CVV, credit card, email/login, phone, ZIP/postal, and navigation search inputs are excluded by `editor-classifier.js`.
- **No browsing-history collection or page scraping:** Only the actively focused supported writing area is read; unrelated page DOM text is never read, logged, or transmitted.
- **Explicit consent preserved:** LanguageTool Cloud requires explicit privacy consent; AI rewriting remains opt-in (off by default), operates only on explicitly triggered selected text, never auto-replaces without clicking **Apply**, and stores user API keys only in `chrome.storage.local`.
- **Zero hardcoded API keys:** Verified across all runtime files including the new `src/editors/` modules.
