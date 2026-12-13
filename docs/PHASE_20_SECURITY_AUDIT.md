# WriteRight Phase 20 — Security & Privacy Audit

## 1. Automated Secret & Code Hygiene Scan (`dist/release/writeright-1.0.0/`)

All 14 text/code runtime files in the production package were scanned:

| Check | Result | Details |
|---|---|---|
| Hardcoded Groq keys (`gsk_...`) | **PASS (0 hits)** | Previously exposed key is completely absent from code, tests, docs, and release ZIPs. |
| Hardcoded OpenAI / Anthropic keys (`sk-...`) | **PASS (0 hits)** | None found. |
| Hardcoded Google keys (`AIza...`, `AQ....`) | **PASS (0 hits)** | None found. |
| Hardcoded NVIDIA / Bearer tokens | **PASS (0 hits)** | None found. |
| Private LAN / developer IPs (`192.168.*`, `10.*`, `172.16-31.*`) | **PASS (0 hits)** | None found. |
| Debug/unsafe code (`console.log`, `debugger`, `eval`, `new Function`) | **PASS (0 hits)** | None found. |
| Plaintext `http://` URLs | **PASS (localhost defaults only)** | Only `http://localhost:8010/v2`, `http://localhost:11434/api/chat`, `http://localhost:1234/v1/chat/completions`; remote HTTP endpoints are rejected by `validateEndpoint()`. |

## 2. Privacy & Consent Controls Verified

- **Default grammar mode:** `grammarProvider: 'builtin'` (100% offline, zero writing text leaves the device).
- **LanguageTool Cloud opt-in:** Disabled by default (`grammarCloudConsent: false`); requires explicit user consent and endpoint/credential setup.
- **AI Writing Assistant opt-in:** Disabled by default (`aiEnabled: false`); requires explicit user click on selected text (never auto-sends full documents); always previews output and requires clicking **Apply**.
- **Provider fallback:** Disabled by default (`aiAllowFallback: false`); never silently switches providers without consent.
- **Credential storage:** User-supplied API keys are stored only in `chrome.storage.local` (never synced to `chrome.storage.sync`, never hardcoded), with a clear disclosure in the UI and `PRIVACY_POLICY.md` that browser local storage is not a hardened hardware secrets vault.
- **Error redaction:** `sanitizeProviderErrorDetail()` strips echoed `Bearer` tokens and `gsk_`/`sk-`/`AIza` patterns from diagnostic error messages.
- **Privacy Policy alignment:** Verified `docs/PRIVACY_POLICY.md` and `docs/STORE_LISTING.md` accurately distinguish offline Built-in mode from optional cloud grammar and optional cloud AI features.
