# WriteRight Phase 23 — Manual Browser Verification Guide

Reload `dist/chrome/` (or `dist/release/writeright-1.0.0/`) in `chrome://extensions`.

## Primary Reproduction Check — Facebook Create Post
1. Open Facebook → **Create Post**.
2. Type exactly: `woh am i to yuo`
3. Confirm 3 suggestions appear (`woh → who`, `i → I`, `yuo → you`).
4. Click **Accept all 3 suggestions**.
5. **Expected:**
   - Either the post text becomes **exactly** `who am I to you` (zero duplicated words like `Iwho` or `youwho`), re-checks cleanly, and then reports `0 suggestions` / `No issues found`; **OR**
   - If Facebook's Lexical editor blocks programmatic replacement, WriteRight rolls back cleanly, displays an honest error banner (`Could not verify all replacements...`), and **never** shows `Score: 100` on corrupted text.
6. Click **Undo** and confirm `woh am i to yuo` is restored cleanly.
7. Repeat with individual **Accept** clicks (`woh`, then `i`, then `yuo`).

## Cross-Editor Spot Checks
Repeat steps 2–7 on:
- Facebook comments & Messenger
- LinkedIn composer
- Discord message editor
- Gmail composition
- ChatGPT input
- `welcome.html` (`textarea`, `<input>`, standard `contenteditable`)
