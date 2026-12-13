# WriteRight — Phase 17: Grammar Configuration & Setup Wizard Report

**Backups Saved:** `backups/phase17/` (`background.js`, `content.js`, `popup.html`, `popup.js`, `PRIVACY_POLICY.md`, `README.md`)

---

## 1. Grammar Provider Architecture

WriteRight now separates grammar checking into three clear, user-controlled modes (never silently switching between them):

1. **Built-in WriteRight Grammar (`builtin` — Recommended Default):**
   - Runs 100% locally in `grammar-engine.js`.
   - Zero internet, zero API key, zero Docker, zero text leaving the device.
   - Covers contextual pronouns/tense, subject-verb agreement, compound subjects, uncountable nouns, infinitives, common misspellings, capitalization, punctuation, time formatting, and repeated words.
   - *Honest note:* Built-in grammar is intentionally high-precision and does not provide the full multi-language dictionary/style breadth of LanguageTool.
2. **LanguageTool Cloud (`languagetool-cloud` — Optional, Explicit Consent Required):**
   - Requires explicit user privacy consent (`grammarCloudConsent: true`) and HTTPS endpoint validation.
   - Supports authorized LanguageTool Cloud credentials (`username` + `apiKey` in `chrome.storage.local`).
   - Clearly explains that text is sent to LanguageTool and respects the user's LanguageTool plan.
3. **Local LanguageTool Server (`languagetool-local` — Optional, Self-Hosted):**
   - Default `http://localhost:8010/v2` (supports custom local/private LAN addresses).
   - Includes **Test Connection**, explains the user operates the server, and does not claim cloud Premium or AI rules are included.

---

## 2. Feature Dependency Matrix

| Category | Features |
| --- | --- |
| **Works without external services (100% offline)** | Built-in WriteRight Grammar, underlines, suggestion cards, review panel, writing score, Accept / Accept All / Dismiss / Undo, Personal Dictionary, Light/Dark/System themes, Setup Wizard, Help Center. |
| **Requires internet** | Optional LanguageTool Cloud, optional cloud AI providers (Gemini, Groq, OpenRouter, Cohere, SambaNova, NVIDIA NIM, Anthropic). |
| **Requires API keys** | Optional LanguageTool Cloud Plus (username + API key), optional cloud AI providers (user's own key stored in `chrome.storage.local`). |
| **Requires Docker / self-hosted server** | Optional Local LanguageTool Server (`docker run -p 8010:8010 erikvl87/languagetool`); optional Local AI requires Ollama or LM Studio. |

---

## 3. UI & Onboarding Deliverables Added
- **Guided Popup Grammar UI** (`popup.html`, `popup.js`): Plain-English mode summary, explicit Cloud consent checkbox, **Save**, **Test Connection**, **Reset to recommended**, and collapsible **Advanced settings**.
- **First-Run Setup Wizard** (`setup.html`, `setup.js`): 6-step guided onboarding opened on fresh install with one-click **Skip & use Built-in now**.
- **In-Extension Help Center** (`help.html`): All 11 required topics including Windows PowerShell commands for Docker, Ollama, and LM Studio.
- **Privacy Policy** (`docs/PRIVACY_POLICY.md`): Updated to accurately reflect default offline Built-in mode, explicit Cloud consent, local-only credentials, and zero "unlimited checking" claims.

---

## 4. Remaining Limitations
- Built-in offline grammar focuses on high-precision English grammar/spelling/punctuation patterns; full multi-language spellchecking still requires optional LanguageTool Cloud or Local LanguageTool.
- Live Chrome visual verification of `setup.html`, `help.html`, and the updated popup should be performed after reloading `dist/writeright-1.0.0/`.
