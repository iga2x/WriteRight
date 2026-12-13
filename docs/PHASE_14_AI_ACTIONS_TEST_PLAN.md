# WriteRight — Phase 14: Manual Chrome AI Rewrite Actions Test Plan

**Setup:** Reload `dist/writeright-1.0.0/` in `chrome://extensions`, open `welcome.html`, enable **Optional AI assistant** (e.g., GroqCloud `openai/gpt-oss-120b`), and open the WriteRight review panel.

| Test ID | Action | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- |
| **AI-U1** | Undo (`<textarea>`) | 1. Select the incorrect paragraph in Textarea. 2. Click **Run** → **Apply**. 3. Confirm rewritten text appears. 4. Click **Undo**. | Exact original paragraph is restored; cursor/selection remains intact; no unrelated earlier edits lost. | *(Run in Chrome)* | `NOT TESTED` |
| **AI-U2** | Undo (`<input>`) | 1. Select text in Single-line input. 2. Click **Run** → **Apply** → **Undo**. | Exact original single-line text is restored. | *(Run in Chrome)* | `NOT TESTED` |
| **AI-U3** | Undo (`contenteditable`) | 1. Select paragraph in Rich text editor. 2. Click **Run** → **Apply** → **Undo**. | Exact original text is restored inside the `contenteditable` editor. | *(Run in Chrome)* | `NOT TESTED` |
| **AI-U4** | Undo safety after manual edit | 1. Apply an AI rewrite. 2. Manually type extra words. 3. Check Undo. | Undo does not silently overwrite the manual edits. | *(Run in Chrome)* | `NOT TESTED` |
| **AI-C1** | Copy to clipboard | 1. Select text → click **Run**. 2. Click **Copy**. 3. Paste into Notepad (`Ctrl+V`). | Exact plain-text preview is pasted with no HTML; popup shows `Copied ✓`; editor text is unchanged; no Undo entry created. | *(Run in Chrome)* | `NOT TESTED` |
| **AI-D1** | Discard preview | 1. Select text → click **Run**. 2. Click **Discard**. 3. Click **Run** again. | Preview disappears, editor text unchanged, no Undo entry created, score unchanged, and another rewrite can be generated. | *(Run in Chrome)* | `NOT TESTED` |
