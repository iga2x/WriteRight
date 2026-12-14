# WriteRight Phase 22 — Website Compatibility Matrix

> **Honesty Rule:** Simulated DOM tests verify the generic adapter logic, **NOT** live website compatibility. Every live website below is marked **NOT TESTED** until verified manually in Chrome on this build.

| Category | Target Website | Expected Editor Surface | Generic Adapter Coverage | Live Chrome Status |
|---|---|---|---|---|
| Social Media | Facebook | Lexical (`contenteditable`) | Detected (`lexical`, `execCommand` safe path) | NOT TESTED |
| Social Media | X (Twitter) | Draft.js (`contenteditable`) | Detected (`draftjs`, `execCommand` safe path) | NOT TESTED |
| Social Media | LinkedIn | Rich-text `contenteditable` / Quill-like | Detected (`contenteditable` / `social-composer`) | NOT TESTED |
| Social Media | Reddit | ProseMirror / `textarea` | Detected (`prosemirror` / `textarea`) | NOT TESTED |
| Social Media | Instagram / Threads / Pinterest | Lexical / `textarea` / `contenteditable` | Detected via generic adapters | NOT TESTED |
| Messaging | WhatsApp Web | Lexical (`contenteditable`) | Detected (`lexical`, `messaging-editor`) | NOT TESTED |
| Messaging | Discord | Slate (`contenteditable`) | Detected (`slate`, `messaging-editor`) | NOT TESTED |
| Messaging | Slack | Quill (`.ql-editor`) | Detected (`quill`, `messaging-editor`) | NOT TESTED |
| Messaging | Telegram Web / Teams / Messenger / Google Chat | `contenteditable` / `role="textbox"` | Detected via generic adapters | NOT TESTED |
| Email | Gmail | `contenteditable` (`role="textbox"`) | Detected (`email-composer`) | NOT TESTED |
| Email | Outlook Web / Yahoo Mail / Proton Mail | `contenteditable` / iframe | Detected via generic + same-origin iframe | NOT TESTED |
| AI Chat | ChatGPT | ProseMirror (`contenteditable`) / `textarea` | Detected (`prosemirror`, `ai-chat-input`) | NOT TESTED |
| AI Chat | Google Gemini / Claude / Copilot / Perplexity | Quill / ProseMirror / `textarea` | Detected via generic adapters | NOT TESTED |
| Documents | Notion | `contenteditable` blocks | Detected (`contenteditable`, `document-editor`) | NOT TESTED |
| Documents | Google Docs | Canvas (`.kix-appview-editor`) | **Unsupported** (honestly reported) | NOT TESTED |
| Documents | Microsoft Word Online | Canvas (`.WACViewPanel`) | **Unsupported** (honestly reported) | NOT TESTED |
| Developer | GitHub Issues / Discussions / Stack Overflow | `textarea` / Markdown editors | Detected (`textarea` / `comment-editor`) | NOT TESTED |
| Protected | `chrome://`, Web Store, Closed Shadow DOM, Cross-origin iframes | Browser-restricted | **Unsupported / Permission Required** (honestly reported) | Verified by browser security model |
