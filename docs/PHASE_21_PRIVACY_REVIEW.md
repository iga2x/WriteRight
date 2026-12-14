# WriteRight Phase 21 — Cross-Browser Privacy & Security Review

- **Local-first default preserved across all browsers:** Built-in offline spelling and grammar (`grammarProvider: 'builtin'`) runs 100% locally in Chrome, Edge, Brave, Opera, Vivaldi, and Firefox with zero network transmission.
- **Minimal permissions across every manifest:** Every browser manifest requests only `storage`, `activeTab`, `https://api.languagetool.org/*`, and user-gesture `optional_host_permissions: ["*://*/*"]`. No security settings were weakened for cross-browser compatibility.
- **Credential isolation:** Optional user API keys remain strictly in `storage.local` (never hardcoded, never synced, never logged).
- **Explicit consent preserved:** LanguageTool Cloud and AI rewriting remain opt-in and off by default in every browser target.
- **No secrets in packages:** All 6 browser ZIPs contain only verified runtime files (29 files each, zero tests/backups/credentials).
