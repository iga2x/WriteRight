# WriteRight — Chrome Web Store Release Checklist

**Target Version:** `1.0.0` (Manifest V3)  
**Production Package:** `dist/writeright-1.0.0.zip`

---

## 1. Extension & Manifest Audit
- [x] `manifest_version: 3` validated with zero missing referenced files (`12` assets verified).
- [x] Minimal permissions only: `storage`, `activeTab`.
- [x] Minimal default host permission: `https://api.languagetool.org/*`.
- [x] Optional host permissions (`*://*/*`) requested interactively via `chrome.permissions.request` only when configuring custom/local servers.
- [x] Service worker (`background.js`) recovers cleanly across MV3 restarts using stateless config loading and `chrome.storage.session` caching.
- [x] Content scripts (`grammar-engine.js`, `content.js`) inject at `document_idle` with `all_frames: true` and `match_about_blank: true`, isolated inside a single closed Shadow DOM (`<writeright-overlay>`).
- [x] Extension icons present and valid: `16×16`, `32×32`, `48×48`, `128×128`.

## 2. Security & Privacy Audit
- [x] Zero hardcoded API keys or secrets across all source files.
- [x] Optional LanguageTool Premium and AI API keys stored exclusively in `chrome.storage.local` (never synced to `chrome.storage.sync`).
- [x] Endpoint validation requires `https://` for remote endpoints, allows `http://` only for loopback (`localhost`, `127.0.0.1`, `[::1]`), and rejects embedded credentials and link-local/metadata IPs (`169.254.*`, `0.0.0.0`, `[::]`).
- [x] Message listener in `background.js` validates `sender.id === chrome.runtime.id` and message structure.
- [x] AI assistant is strictly opt-in (`aiEnabled: false` by default), requires `userTriggered: true`, caps input at `2,500` chars, caps output at `8,000` chars, uses `<user_text>` prompt-injection delimiters, and requires explicit user approval before replacing text.
- [x] Zero `console.*` logging of user text; cache keys are 64-bit hashes.
- [x] Privacy disclosures present in `popup.html`, `docs/PRIVACY.md`, and `docs/PRIVACY_POLICY.md`.

## 3. Performance & Reliability Audit
- [x] Debounced checking (`900ms`), unchanged-content skip (`lastCheckedKey`), and per-sender `AbortController` request cancellation.
- [x] Session-backed 40-entry LRU cache surviving service worker restarts.
- [x] Word-boundary truncation at `20,000` characters for large documents.
- [x] Adaptive rate-limit throttling (`1500ms` public, `150ms` local) + HTTP `429` `Retry-After` handling + `15s` request timeout.
- [x] Layout polling pauses when `document.hidden`, `MutationObserver` is rAF-throttled, and `teardown()` cleans up all timers/observers.

## 4. Automated Regression Verification
- [x] `node --test tests/*.test.js` — **76 / 76 passed** (`0` failed across 8 suites).
- [x] `node --check` — **5 / 5 JS files passed**.
- [x] Production ZIP (`dist/writeright-1.0.0.zip`) verified to contain only runtime files (no `tests/`, `docs/`, `backups/`, or build scripts).

## 5. Pre-Submission Manual Chrome Verification (Required Before Upload)
- [ ] Load `dist/writeright-1.0.0/` unpacked in `chrome://extensions` and confirm zero manifest/runtime errors.
- [ ] Test `welcome.html` (`<textarea>`, single-line `<input>`, `contenteditable`): underlines, suggestion cards, Accept, Dismiss, Accept All, Undo, writing score, Light/Dark/System themes, and narrow window resize.
- [ ] Spot-check live signed-in websites: Gmail, Reddit, LinkedIn, Notion.
- [ ] Spot-check optional local LanguageTool (`http://localhost:8010/v2`) and local Ollama/LM Studio if installed.
- [ ] Capture 3–5 Chrome Web Store screenshots (`1280×800` PNG) showing: (1) underlines + suggestion card, (2) review panel + writing score, (3) dark mode, (4) popup settings + privacy/local server options.
- [ ] Upload `dist/writeright-1.0.0.zip` to the Chrome Web Store Developer Dashboard (do not auto-publish).
