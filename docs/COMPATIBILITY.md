# WriteRight — Phase 5: Chrome Website Compatibility Report

This report documents editor compatibility, technical safeguards implemented in `content.js`, automated harness test results, and what still requires manual live-site verification in Chrome.

> **Verification Honesty Policy:** Live third-party authenticated web applications (Gmail, LinkedIn, Reddit, Notion) were **not** signed into or live-tested from this environment. The table below strictly distinguishes between **Automated DOM Harness Verified** (simulated DOM structures matching each editor) and **Live Site Status** (**Requires Manual Chrome Testing**).

---

## 1. Editor Compatibility Matrix

| # | Editor Type | Adapter & Strategy | Automated Harness Test | Live Chrome Site Status | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | **HTML `<textarea>`** | `TextAdapter` (mirror layout + `execCommand('insertText')` / `setRangeText` + cursor/selection preservation) | **Passed** (`tests/compatibility.test.js`) | Ready for live testing (`welcome.html`) | Multiline, scrolling, undo/redo, cursor preserved outside replaced range. |
| 2 | **HTML `<input type="text">`** | `TextAdapter` (single-line mirror) | **Passed** (`tests/compatibility.test.js`) | Ready for live testing (`welcome.html`) | Activates even with `spellcheck="false"`; skips password, email, search, OTP, URL, phone fields. |
| 3 | **Standard `contenteditable`** | `EditableAdapter` (DOM text-node map + `Range` rects + `execCommand` / `Text.replaceData`) | **Passed** (`tests/compatibility.test.js`) | Ready for live testing (`welcome.html`) | Ignores inter-block HTML indentation whitespace; preserves inline formatting (`<b>`, `<i>`, `<a>`). |
| 4 | **Gmail Compose Editor** | `EditableAdapter` (`div[role="textbox"][contenteditable="true"]` + `MutationObserver`) | **Passed (DOM simulation)** | **Requires manual live-site testing** | Dynamically mounted compose dialogs detected via `focusin` + `MutationObserver`. |
| 5 | **LinkedIn Editor** | `EditableAdapter` (`.ql-editor[contenteditable="true"]` Quill rich text) | **Passed (DOM simulation)** | **Requires manual live-site testing** | Dynamically mounted post/comment modals detected; `execCommand('insertText')` triggers Quill's mutation/input pipeline. |
| 6 | **Reddit Editor** | `EditableAdapter` / `TextAdapter` (`composedPath()` pierces open Shadow DOM `<shreddit-composer>`) | **Passed (DOM simulation)** | **Requires manual live-site testing** | Supports both Markdown `<textarea>` and Shadow DOM rich-text composers; Lexical/Draft.js controlled state should be verified live for Undo/Redo behavior. |
| 7 | **Notion Editor** | `EditableAdapter` (`[data-content-editable-leaf="true"]` dynamic block focus/unmount) | **Passed (DOM simulation)** | **Requires manual live-site testing** | Handles dynamic block mount/unmount and cleans up when a block detaches mid-check; cross-block selections remain per-block. |
| 8 | **Editors inside `<iframe>`** | `manifest.json` (`all_frames: true`, `match_about_blank: true`) + `designMode` body-stop guard + top-frame hostname fallback | **Passed (DOM simulation)** | **Requires manual live-site testing** | Same-origin & `about:blank` rich-text iframes supported; cross-origin sandboxed iframes without script access cannot be injected by Chrome. |
| — | **Google Docs** | **Explicitly Excluded** (`.kix-appview-editor`, `.kix-canvas-tile-content`, `.docs-texteventtarget-iframe`) | **Passed (Exclusion verified)** | **Not supported (separate challenge)** | Google Docs renders text onto `<canvas>` rather than standard DOM text nodes; supporting it requires a dedicated Docs-specific integration, not `contenteditable` handling. |

---

## 2. Compatibility Safeguards Implemented (`content.js`)

1. **Dynamic Editor Detection (`MutationObserver` + `focusin` capture):**
   - `focusin` uses `e.composedPath()[0]` to detect dynamically mounted editors including those inside open Shadow DOMs.
   - A rAF-throttled `MutationObserver` watches `document.documentElement` to activate newly focused dynamic editors and immediately `deactivate()` when an active editor is removed from the DOM.
2. **Disappearing / Changing Editors Mid-Check:**
   - `runCheck()` checks `s.el.isConnected` both before and after the async `chrome.runtime.sendMessage` call, aborting and cleaning up if the editor disappeared while checking.
   - The layout polling interval (`800ms`) pauses when `document.hidden`, deactivates disconnected editors, and is cleared in `teardown()`.
3. **Cursor Position & Selection Preservation:**
   - `TextAdapter.replace()` saves `selectionStart`, `selectionEnd`, and `selectionDirection` before replacing and restores them (shifted by `delta`) when the cursor/selection was outside the replaced range.
   - Overlay UI elements call `e.preventDefault()` on `mousedown` so clicking cards, badges, or the review panel never steals focus or clears editor selection.
4. **IME Composition & Normal Typing Safety:**
   - `compositionstart` / `compositionend` listeners suppress `input` refreshes during active IME composition so CJK/dead-key typing is never disrupted.
5. **Keyboard Shortcuts Preservation:**
   - Only `Escape` is handled in `keydown`, and only when a WriteRight card or review panel is open. Shortcuts such as `Ctrl+Z`, `Ctrl+Y`, `Ctrl+B`, `Ctrl+I`, `Tab`, and `Enter` are never intercepted or prevented.
6. **Zero Duplicate UI & Minimal Website DOM Footprint:**
   - All overlay UI lives inside a single closed Shadow DOM `<writeright-overlay>`.
   - `buildUI()` removes any pre-existing/orphaned `<writeright-overlay>` nodes before appending, guaranteeing at most one overlay host per document/frame.
7. **Rich-Text Formatting & Undo Preservation:**
   - `EditableAdapter.replace()` uses `document.execCommand('insertText'/'delete')` first (preserving native editor undo stacks and inline formatting), with a `Text.replaceData()` fallback for single-node edits to keep parent formatting tags intact.

---

## 3. Manual Live-Site Verification Checklist (Chrome)

Before marking any third-party website as live-verified, load the unpacked extension in `chrome://extensions` and verify each item on the live site:

- [ ] **Local Demo (`welcome.html`):** Test `<textarea>`, `contenteditable`, and `<input type="text">` — check underlines, hover/click card, Accept, Dismiss, Accept All, Undo, and zero false whitespace suggestions.
- [ ] **Gmail (`mail.google.com`):** Open a new Compose modal, type test sentences, apply single fix + Accept All, verify bold/italic formatting and `Ctrl+Z`, close Compose mid-check and confirm overlay disappears cleanly.
- [ ] **LinkedIn (`linkedin.com`):** Open "Start a post" modal and a comment box, type test sentences, apply fix, verify text persists on submit and cursor position stays intact.
- [ ] **Reddit (`reddit.com`):** Test both Rich Text (Lexical/Shadow DOM) and Markdown modes on a post/comment box; verify edits are recognized by Reddit's state manager.
- [ ] **Notion (`notion.so`):** Type in a paragraph block, click a suggestion, press `Ctrl+Z`, and switch between blocks to confirm overlays follow focus cleanly without lingering.
- [ ] **Iframe Editor (e.g., TinyMCE / CKEditor classic demo):** Verify underlines, cards, and replacements inside the iframe document and verify per-site toggle respects the parent hostname.
- [ ] **Google Docs (`docs.google.com`):** Confirm WriteRight stays completely dormant and does not interfere with Docs typing or shortcuts.
