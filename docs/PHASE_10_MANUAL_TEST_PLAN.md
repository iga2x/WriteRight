# WriteRight — Phase 10: Manual Chrome Release Verification Plan

**Production Build Under Test:** `dist/writeright-1.0.0/` (`dist/writeright-1.0.0.zip`)  
**Prerequisites:** Google Chrome (latest stable), unpacked load of `dist/writeright-1.0.0/`.

---

## Setup
1. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select `D:\Projects\New folder\writeright\dist\writeright-1.0.0`.
2. Confirm zero manifest warnings or service worker errors appear on the extension card.
3. Confirm `welcome.html` opens automatically on fresh install.

---

## Test Plan

### Area 1: Welcome Page (`welcome.html`)
- **M1.1** Verify green branding (`#15c39a`), WriteRight logo, and 4-category legend (Correctness, Clarity, Engagement, Delivery).
- **M1.2** Click into **Textarea**, **Rich text editor (`contenteditable`)**, and **Single-line input** — confirm underlines appear accurately on errors and **zero** false `"Possible typo: you repeated a whitespace."` suggestions appear in the `contenteditable` editor.
- **M1.3** Resize Chrome window from desktop (`1280×800`) to narrow (`400×600`) and verify the floating review panel and suggestion card stay clamped inside the viewport with zero overflow.

### Area 2: Popup & Settings
- **M2.1** Click the WriteRight toolbar icon — verify stats (`fixes accepted`, `texts checked`), global toggle, per-site toggle (`Check on <site>`), language selector, strict mode, and personal dictionary.
- **M2.2** Add a custom word to the personal dictionary and confirm spelling underline disappears; remove it and confirm it returns.
- **M2.3** Toggle **Check on \<site\>** off on a test page and confirm underlines/badge disappear; toggle back on and confirm checking resumes.
- **M2.4** Verify privacy notice under **Advanced — grammar server** accurately reflects public vs. local mode.

### Area 3: Light, Dark & System Themes
- **M3.1** Switch **Theme** to **Light** — verify popup, suggestion card, and review panel render in light theme with readable contrast.
- **M3.2** Switch **Theme** to **Dark** — verify popup, suggestion card, and review panel switch live to dark theme with readable contrast.
- **M3.3** Switch **Theme** to **System** — verify UI follows OS `prefers-color-scheme`.

### Area 4: Textarea, Input & Contenteditable
- **M4.1** `<textarea>`: type `"Their going to the store yesterday, and she don't know what happened."` → verify `"Their going"` → `"They went"` and `"she don't"` → `"she doesn't"`.
- **M4.2** `<input type="text">`: type `"Me and him was planning to visit Japan."` → verify single phrase fix `"Me and him was"` → `"He and I were"`.
- **M4.3** `contenteditable`: apply a fix inside **bold** or *italic* text and confirm surrounding rich-text formatting is preserved.
- **M4.4** Confirm password/email/search inputs and Google Docs (`docs.google.com`) are ignored.

### Area 5: Real Website Editors (Signed-In Chrome)
- **M5.1 Gmail (`mail.google.com`):** Open Compose modal, type test sentences, accept a fix, use `Ctrl+Z`, close Compose mid-check and confirm overlay disappears cleanly.
- **M5.2 Reddit (`reddit.com`):** Test both Rich Text (Shadow DOM) and Markdown composers; confirm edits persist when submitting/drafting.
- **M5.3 LinkedIn (`linkedin.com`):** Open "Start a post" modal and a comment box; verify underlines, card positioning, and text replacement.
- **M5.4 Notion (`notion.so`):** Type in a paragraph block, accept a fix, switch blocks, and confirm overlays follow focus without lingering.

### Area 6: LanguageTool, Ollama & LM Studio Integrations
- **M6.1 Public LanguageTool:** Confirm default `https://api.languagetool.org/v2` checks text and returns accurate suggestions.
- **M6.2 Local LanguageTool:** Start `docker run -p 8010:8010 erikvl87/languagetool`, click **Use local** + **Save** in popup, approve `localhost:8010` permission, and verify local checking.
- **M6.3 Local Ollama:** Start Ollama (`ollama pull llama3.2`), enable **Optional AI assistant**, select **Local Ollama**, click **Test Connection** (`Status: Connected ✓`), and run an AI action.
- **M6.4 Local LM Studio:** Start LM Studio (`http://localhost:1234`), select **LM Studio / OpenAI-compatible**, click **Test Connection**, and run an AI action.

### Area 7: AI Suggestion Preview, Apply, Copy & Discard
- **M7.1** Select a single sentence in a multi-paragraph box and click **Run** (e.g., *Professional tone*). Confirm the original text is **not** modified while the preview is shown.
- **M7.2** Click **Copy** and paste elsewhere to verify clipboard copy.
- **M7.3** Click **Discard** and confirm original text is untouched.
- **M7.4** Run again and click **Apply** — confirm ONLY the selected sentence is replaced and surrounding paragraphs are untouched.
- **M7.5** Run again, manually edit the selected text while preview is visible, and confirm the stale preview clears immediately.

### Area 8: Undo & Correction Behavior
- **M8.1** Accept one suggestion from a card → click **Undo** in the review panel → confirm exact original text and suggestion return.
- **M8.2** Click **Accept all** on multiple errors → click **Undo** → confirm all fixes revert cleanly.
- **M8.3** Accept a fix, manually type more text, and confirm **Undo** does not silently overwrite manual edits.
- **M8.4** Edit and paste text after suggestions appear and verify stale suggestions are invalidated/shifted without corrupting text; verify cursor position is preserved when fixing an earlier word.

### Area 9: Error Handling & Retry
- **M9.1** Disconnect network or point LanguageTool to an unreachable local port → confirm badge shows `!`, score shows `!` (**not `100`**), and review panel shows an error banner with **Retry**.
- **M9.2** Restore connection and click **Retry** → confirm check succeeds and score updates.
- **M9.3** Click **Test Connection** on an unreachable AI endpoint or invalid API key → confirm clear error status without exposing the API key.

### Area 10: Extension Reload & Browser Restart
- **M10.1** Reload WriteRight in `chrome://extensions` while a tab is open; confirm no duplicate `<writeright-overlay>` elements appear and invalid context tears down cleanly.
- **M10.2** Restart Chrome completely; confirm settings, personal dictionary, theme, and local-only API keys persist cleanly and service worker resumes without errors.
