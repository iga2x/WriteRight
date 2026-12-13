# WriteRight — Phase 18: Editor & Website Support Matrix

> **Honesty Policy:** Simulated DOM/adapter test results are strictly separated from live Chrome testing. Websites marked **Pending Live Test** use standard DOM editors supported by our generic adapters, but require manual verification in a live Chrome session before claiming live verification.

## 1. Generic Editor Support (Website-Independent)

| Editor Type | Adapter | Automated Test | Notes |
| --- | --- | --- | --- |
| `<textarea>` (vanilla, React, Vue, Angular, Svelte) | `TextInputAdapter` | **PASS** | Multiline, scrolling, cursor/selection preservation, native setter + `input`/`change` events. |
| `<input type="text">` | `TextInputAdapter` | **PASS** | Single-line; sensitive fields (password, email, OTP, login, card) skipped. |
| `<input type="search">` | `TextInputAdapter` | **PASS** | Enabled only for longer writing (`>= 15` chars) to avoid intrusive keyword checks. |
| `contenteditable="true"` / `plaintext-only` | `RichTextAdapter` | **PASS** | Preserves inline formatting (`<b>`, `<i>`, `<a>`); skips HTML indentation whitespace. |
| ARIA `role="textbox"` (editable) | `RichTextAdapter` | **PASS** | Detected automatically when editable; `aria-readonly="true"` / `aria-disabled="true"` skipped. |
| Open Shadow DOM editors | `TextInputAdapter` / `RichTextAdapter` | **PASS** | Detected via `e.composedPath()[0]` and `deepActiveElement()`. |
| Same-origin `<iframe>` / `designMode` | `TextInputAdapter` / `RichTextAdapter` | **PASS** | `all_frames: true`, `match_about_blank: true`; stops at `document.body`. |
| Code editors (`CodeMirror`, `Monaco`, `Ace`) | Excluded | **PASS** | Intentionally skipped; popup reports `Unsupported editor`. |
| Canvas / non-DOM editors (e.g., Google Docs) | Excluded | **PASS** | Intentionally skipped; popup reports `Unsupported editor`. |

## 2. Real Websites Checklist (Manual Chrome Verification)

| Website | Expected Generic Adapter | Live Chrome Status |
| --- | --- | --- |
| Gmail (`mail.google.com`) | `RichTextAdapter` (`role="textbox"` / `contenteditable`) | Pending live Chrome test |
| Outlook (`outlook.live.com` / `outlook.office.com`) | `RichTextAdapter` (`contenteditable`) | Pending live Chrome test |
| GitHub comments (`github.com`) | `TextInputAdapter` (`<textarea>`) | Pending live Chrome test |
| GitHub Copilot Chat (`github.com`) | `TextInputAdapter` / `RichTextAdapter` | Pending live Chrome test |
| Reddit (`reddit.com`) | `RichTextAdapter` (open Shadow DOM) / `TextInputAdapter` | Pending live Chrome test |
| LinkedIn (`linkedin.com`) | `RichTextAdapter` (`.ql-editor`) | Pending live Chrome test |
| Notion (`notion.so`) | `RichTextAdapter` (dynamic block `contenteditable`) | Pending live Chrome test |
| ChatGPT (`chatgpt.com`) | `RichTextAdapter` (`#prompt-textarea` `contenteditable`) | Pending live Chrome test |
| Claude (`claude.ai`) | `RichTextAdapter` (ProseMirror `contenteditable`) | Pending live Chrome test |
| Gemini (`gemini.google.com`) | `RichTextAdapter` (Quill/rich `contenteditable`) | Pending live Chrome test |
| Ordinary websites (forms, blogs, forums) | `TextInputAdapter` / `RichTextAdapter` | Pending live Chrome test |
