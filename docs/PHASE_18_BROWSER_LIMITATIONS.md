# WriteRight — Phase 18: Browser & Security Limitations

Some web environments cannot be supported by a standard Chrome Manifest V3 content script due to browser security boundaries or non-DOM rendering:

1. **Browser-Internal Pages:** `chrome://`, `edge://`, `brave://`, `about:`, `devtools://`, `view-source:`, and the **Chrome Web Store** prohibit content script injection by browser design. WriteRight's popup honestly reports `Checking paused`.
2. **Closed Shadow DOM (`attachShadow({ mode: 'closed' })`):** Browsers intentionally prevent external scripts from inspecting or walking inside third-party closed Shadow Roots. Open Shadow DOMs are supported; closed Shadow DOMs cannot be accessed.
3. **Cross-Origin Sandboxed Iframes:** Chrome allows `all_frames: true` only in frames where the extension has host permission and the iframe is not isolated by restrictive sandbox/CSP rules. WriteRight never claims support for inaccessible frames and reports `Frame permission unavailable`.
4. **Canvas & WebGL Editors (e.g., Google Docs, Figma, PDF viewers):** Text is painted onto `<canvas>` bitmaps rather than standard DOM text nodes. WriteRight explicitly excludes Google Docs containers and reports `Unsupported editor`.
5. **Custom Non-Editable `role="textbox"` Virtual Editors:** Virtualized editors that capture keystrokes on hidden elements without exposing an editable DOM container cannot be safely underlined or replaced via generic DOM adapters.
6. **Code Editors (`Monaco`, `CodeMirror`, `Ace`):** Intentionally excluded so English grammar rules do not corrupt source code.
