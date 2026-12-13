# WriteRight — Phase 10: Final Release Decision

**Extension:** WriteRight — Grammar & Writing Assistant (`v1.0.0`, Manifest V3)  
**Production Package:** `dist/writeright-1.0.0.zip` (`55,063` bytes)  
**Decision Date:** 2026-12-13

---

## Final Release Decision

# **CONDITIONALLY READY**

*(Not yet `READY FOR STORE SUBMISSION` — critical manual Chrome live-browser tests remain unverified.)*

---

## Basis for Decision

### What Is Verified & Ready
1. **Package & Manifest Integrity:** `dist/writeright-1.0.0.zip` matches `manifest.json` (MV3, 13 clean runtime files, 4 icons, zero dev/test/backup files).
2. **Automated Quality Gate:** **84 / 84 automated tests pass** (`0` failures across 9 suites) and **5 / 5 production JS files** pass `node --check`.
3. **Privacy & Security Alignment:** `docs/PRIVACY_POLICY.md` accurately reflects all 9 AI providers, public/local LanguageTool, minimal `Test Connection` pings, default-off fallback, local-only API key storage (`chrome.storage.local`), zero hardcoded secrets, and zero text logging.

### Blocking Conditions Required to Reach `READY FOR STORE SUBMISSION`
Before uploading `dist/writeright-1.0.0.zip` to the Chrome Web Store, execute `docs/PHASE_10_MANUAL_TEST_PLAN.md` in Google Chrome and mark these critical items `PASS`:
1. **Unpacked load & `welcome.html` (`M1–M4`):** Verify visual underline alignment, suggestion cards, review panel, Light/Dark/System themes, and narrow-window clamping in live Chrome.
2. **Corrections, Undo, Error/Retry & Reload (`M8–M10`):** Verify `execCommand` undo, `Accept all` + Undo, offline error/Retry banner, and extension reload / browser restart persistence.
3. **Live Website Spot-Checks (`M5`):** Verify at least Gmail, Reddit, LinkedIn, and Notion (or update `docs/KNOWN_LIMITATIONS.md` / `docs/STORE_LISTING.md` if any site exhibits issues).
4. **Store Screenshots:** Capture 3–4 live `1280×800` PNG screenshots in Chrome per `docs/STORE_LISTING.md`.
5. *(Optional if advertising local AI/LT support)* Spot-check local LanguageTool (`:8010`), Ollama (`:11434`), and LM Studio (`:1234`) when running locally (`M6–M7`).
