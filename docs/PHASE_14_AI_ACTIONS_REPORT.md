# WriteRight — Phase 14: AI Rewrite Actions Report

## Lifecycle & Hardening Summary (`content.js`)

1. **Async Clipboard Handling (`copyAiResult`):** Replaced fire-and-forget `navigator.clipboard.writeText()` with an `async` handler that catches Promise rejections (`NotAllowedError`), displays clear `Copied ✓` or `Copy failed — clipboard permission denied.` feedback, and never modifies editor text or creates an Undo entry.
2. **Repeated Click & Detached Editor Safety:** Guarded `triggerAiAction()` against concurrent clicks while loading, guarded `applyAiResult()` against repeated clicks and disconnected editors (`s.el.isConnected`), and guarded `undoLast()` against disconnected editors.
3. **Undo Integrity:** `applyAiResult()` records `{ type: 'single', beforeText, afterText, edits: [{ offset, length, errorText, replacement, match: null }] }` on `s.undoStack`, and `undoLast()` verifies `cur === entry.afterText` before reverting so newer manual edits are never overwritten.
4. **Discard Cleanliness:** Clicking **Discard** resets `s.ai` without modifying `s.text`, `s.matches`, `s.undoStack`, or writing score.

## Remaining Manual Steps
Run the 6-item checklist in `docs/PHASE_14_AI_ACTIONS_TEST_PLAN.md` in Chrome after reloading `dist/writeright-1.0.0/` to confirm live Undo, live Copy-to-Notepad, and live Discard.
