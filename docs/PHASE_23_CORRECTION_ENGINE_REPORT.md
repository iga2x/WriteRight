# WriteRight Phase 23 — Critical Correction Engine Repair Report

## 1. Root Cause Analysis (`woh am i to yuo` → `who am Iwho to youwho` + False Score 100)

Investigation of `content.js`, `grammar-engine.js`, and `src/editors/contenteditable-adapter.js` identified three interacting bugs:

1. **Unverified `execCommand('insertText')` in virtualized rich-text editors (Lexical / Facebook):**
   - `ContentEditableAdapter.replace()` set the DOM `Selection` and immediately invoked `document.execCommand('insertText')`, trusting its boolean return value without verifying whether `this.getText() === expectedText`.
   - In Lexical (used by Facebook Create Post), DOM selection syncs asynchronously via `selectionchange`. Calling `execCommand('insertText')` synchronously in a loop caused Lexical to insert replacement text at a stale internal caret position instead of replacing the selected range, producing duplicated text like `who am Iwho to youwho`.
2. **Sequential multi-edit `acceptAll()` loop on virtualized editors:**
   - Calling `replace()` multiple times synchronously in a tight loop compounded stale-selection drift across edits.
3. **Premature `Score: 100` after clearing `s.matches`:**
   - `accept()` and `acceptAll()` removed suggestions from `s.matches` while leaving `s.status = 'done'`, causing the review panel to immediately display `Score: 100` / `0 suggestions` before re-checking the actual text in the editor.

## 2. Repair Implemented (Shared Correction Engine)

- **[grammar-engine.js](file:///d:/Projects/New%20folder/writeright/grammar-engine.js):**
  - Added `planBatchReplacement(originalText, matches)` (single forward pass over validated, non-overlapping matches against the exact original text snapshot, producing both `expectedText` and descending `edits`).
  - Added `verifyReplacementResult(actualText, expectedText)`.
- **[src/editors/contenteditable-adapter.js](file:///d:/Projects/New%20folder/writeright/src/editors/contenteditable-adapter.js):**
  - Dispatches `selectionchange` after setting the DOM Range so Lexical/Slate/ProseMirror sync selection before `execCommand('insertText')`.
  - Verifies `this.getText() === expectedText` immediately after every replacement. If `actual !== expected` and the DOM was mutated, rolls back via `document.execCommand('undo')` and returns `false` instead of reporting fake success.
  - Added `replaceAllAtomic(expectedText)` so batch replacements on virtualized editors execute as a single atomic editor transaction rather than a multi-step loop.
- **[src/editors/textarea-adapter.js](file:///d:/Projects/New%20folder/writeright/src/editors/textarea-adapter.js):**
  - Added post-write verification (`this.getText() === nextVal`) and `replaceAllAtomic(expectedText)`.
- **[content.js](file:///d:/Projects/New%20folder/writeright/content.js):**
  - `applyMatch()`, `accept()`, `acceptAll()`, and `undoLast()` now verify `s.adapter.getText() === expectedText`.
  - On verification failure: sets `s.status = 'error'` with a clear user-facing error message, never awards `Score: 100`, never hides unresolved issues, and re-checks the actual editor text.
  - On verified success: sets `s.status = 'checking'` when `s.matches` empties and immediately triggers `scheduleCheck(s, 0)` so the score always reflects the actual text currently in the editor.

## 3. Backups

Originals backed up to `backups/phase23/` before modification.
