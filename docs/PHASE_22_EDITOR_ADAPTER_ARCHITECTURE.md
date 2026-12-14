# WriteRight Phase 22 — Universal Editor Adapter Architecture

## 1. Module Layout (`src/editors/`)

```
src/editors/
├── framework-adapter.js        # Native prototype value setters + composed beforeinput/input/change events
├── editor-classifier.js        # 10-category semantic classifier, rich-text engine detector, exclusions
├── textarea-adapter.js         # Generic <textarea> & <input type="text|search"> adapter
├── contenteditable-adapter.js  # Generic contenteditable / role="textbox" / rich-text adapter
├── shadow-dom-adapter.js       # Open Shadow DOM deepActiveElement traversal
├── iframe-adapter.js           # Same-origin iframe inspection & cross-origin boundary reporting
├── editor-registry.js          # Generic-first adapter resolver + optional site-adapter registry
└── editor-lifecycle.js         # Deduplicated MutationObserver (childList + editable attributeFilter)
editor-adapters.js              # Backward-compatible facade over src/editors/*
```

## 2. Detection & Classification Pipeline

1. **Focus / Lifecycle trigger:** `focusin`, `Shadow DOM` traversal (`deepActiveElement`), and `EditorLifecycle` (`MutationObserver` on `childList` + `['contenteditable', 'role', 'disabled', 'readonly', 'aria-readonly', 'aria-disabled']`) surface candidate elements.
2. **Safety & Exclusion Filter (`editor-classifier.js`):**
   - Rejects WriteRight overlay, `[data-gramm="false"]`, `[data-writeright="off"]`.
   - Rejects canvas document editors (Google Docs, Word Online) and code editors (CodeMirror, Monaco, Ace) with honest reasons.
   - Rejects `password`, `email`, `hidden`, `number`, `tel`, `url`, OTP, CVV, credit-card, auth inputs, and `<nav>`/`<header>`/`[role="search"]` navigation search bars.
3. **Rich-Text Engine Detection:** Identifies Lexical, Slate, ProseMirror/TipTap, Quill, CKEditor, TinyMCE, and Draft.js via public attributes/classes (zero brittle hashed class names).
4. **Adapter Resolution (`editor-registry.js`):**
   - Checks optional registered site adapters first (none hardcoded by default).
   - Falls back to `TextareaAdapter` (for `<textarea>` / `<input>`) or `ContentEditableAdapter` (for `contenteditable` / `role="textbox"` / rich-text).
5. **Safe Replacement Strategy:**
   - Standard inputs: native prototype setter + cursor/selection shift + composed `input`/`change` events (React/Vue/Angular/Svelte safe).
   - Rich-text editors: focused `Selection` + `document.execCommand('insertText')` to preserve formatting, undo stack, and virtualized state. For virtualized editors (Lexical/Slate/ProseMirror/CKEditor/Draft.js), if `execCommand` returns `false`, WriteRight refuses unsafe direct DOM mutation rather than corrupting editor state.
