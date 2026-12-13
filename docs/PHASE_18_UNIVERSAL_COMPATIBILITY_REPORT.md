# WriteRight — Phase 18: Universal Compatibility Architecture Report

**Backups Saved:** `backups/phase18/` (`manifest.json`, `content.js`, `popup.html`, `popup.js`, `welcome.html`)  
**New Module:** `editor-adapters.js` (loaded before `content.js` in `manifest.json` and `welcome.html`)

---

## 1. Website-Independent Architecture

WriteRight no longer relies on website-specific code paths. All standard writing editors on any website are handled by two generic adapters in `editor-adapters.js`:

1. **`TextInputAdapter`:** Handles `<textarea>`, `<input type="text">`, and `<input type="search">` (with a `15`-character minimum threshold on search inputs so short queries are never intrusively flagged).
   - Preserves cursor and selection outside replaced ranges.
   - Uses `document.execCommand('insertText'/'delete')` first for native undo, and falls back to the native prototype `value` setter (`HTMLTextAreaElement.prototype` / `HTMLInputElement.prototype`) + composed `InputEvent('input')` and `Event('change')` so React, Vue, Angular, and Svelte controlled fields retain state without touching framework internals.
2. **`RichTextAdapter`:** Handles `contenteditable="true"`, `contenteditable=""`, `contenteditable="plaintext-only"`, ARIA `role="textbox"`, open Shadow DOM editors (via `e.composedPath()[0]`), and same-origin `<iframe>` / `designMode` editors.
   - Skips inter-block HTML formatting whitespace to prevent false whitespace errors.
   - Preserves inline formatting (`<b>`, `<i>`, `<a>`, `<span>`) via `execCommand('insertText')` or single-node `Text.replaceData()`, plus composed `input` & `change` events.

## 2. Lifecycle, Cleanup & Honest Popup Status

- **Dynamic editors & SPA navigation:** Single rAF-throttled `MutationObserver`, per-active-editor `ResizeObserver` (disconnected on `deactivate()` / `teardown()`), and `hashchange` / `popstate` cleanup.
- **Honest Popup Compatibility Status:** `popup.js` queries `{ type: 'getPageStatus' }` from `content.js` and reports the real state (`Editor supported`, `Checking text`, `Suggestions available (N)`, `Unsupported editor` + explanation, `Frame permission unavailable`, or `Checking paused`) instead of implying support merely because the site toggle is enabled.

## 3. Automated vs. Live Verification
- **Automated Tests (`node --test tests/*.test.js`):** **120 / 120 passed** (`0` failed across 17 suites), including `tests/phase18-universal-compatibility.test.js` and `tests/compatibility.test.js`.
- **Live Websites:** Manual Chrome testing on Gmail, Outlook, GitHub Copilot, GitHub comments, Reddit, LinkedIn, Notion, ChatGPT, Claude, Gemini, and general websites is tracked separately in `docs/PHASE_18_EDITOR_SUPPORT_MATRIX.md` (not claimed as live-verified from mocked tests).
