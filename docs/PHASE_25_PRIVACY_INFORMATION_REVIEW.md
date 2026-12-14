# WriteRight Phase 25 — Privacy, Security & Permissions Information Review

All user-facing documentation (`README.md`, `docs/PRIVACY_POLICY.md`, `docs/STORE_LISTING.md`, `help.html`, `popup.html`, and installation guides) has been audited against actual code behavior:

- **Local-first default:** Built-in spelling & grammar (`spell-engine.js`, `grammar-engine.js`) and the Smart Personal Dictionary (`personal-dictionary.js`) run 100% locally with zero network transmission.
- **LanguageTool Cloud:** Disabled by default (`grammarCloudConsent: false`); transmits up to `20,000` characters only after explicit user selection and consent.
- **Cloud AI Providers:** Disabled by default (`aiEnabled: false`); transmits only explicitly selected text (up to `2,500` characters) when the user clicks **Run**, and always requires clicking **Apply** before modifying text.
- **Local AI (Ollama / LM Studio):** Processes text on the user's own computer (`localhost`).
- **API Key Storage:** Disclosed accurately everywhere as stored in `chrome.storage.local` (device-local, not synced, not hardcoded — and explicitly noted as **not** a hardened hardware secrets vault).
- **Personal Dictionary Storage:** Rich entries stored locally in `chrome.storage.local`; never transmitted to AI providers or external servers.
- **Permissions:** `storage`, `activeTab`, `https://api.languagetool.org/*` (optional cloud grammar), and user-gesture `optional_host_permissions: ["*://*/*"]`. No browsing history, passwords, payment fields, cookies, or telemetry are collected.
