# WriteRight Phase 20 — Installation & UX Verification

## Automated vs. Live Chrome Verification Boundary

- **Automated (Simulated DOM / Node.js):** **PASS** — 133 / 133 tests pass covering offline Built-in grammar/spelling, personal dictionary, Accept/Dismiss/Accept All/Undo, writing score, universal editor detection, framework events, setup wizard structure, Help Center sections, and mocked AI provider flows.
- **Live Chrome Fresh-Profile Testing:** **NOT TESTED YET IN THIS BUILD** (Chrome DevTools MCP is unavailable in this environment; manual browser verification must be performed by the user before public store upload).

## Manual Fresh-User Verification Checklist

Load `dist/release/writeright-1.0.0/` in a clean Chrome profile (`chrome://extensions` → Developer mode → Load unpacked) and verify:

| # | Fresh-User Flow | Expected Behavior | Status |
|---|---|---|---|
| 1 | Install unpacked release | Loads with zero errors in `chrome://extensions` | NOT TESTED |
| 2 | First-run Setup Wizard | Opens `setup.html` automatically; allows choosing Built-in mode | NOT TESTED |
| 3 | Finish without API key / Docker | Completes setup immediately with zero network or key prompts | NOT TESTED |
| 4 | Offline spelling & grammar | Open `welcome.html`; verify `"I ma a byo, woh loev to raed book"` flags all 5 misspellings (not a green `✓`) | NOT TESTED |
| 5 | Help Center & Personal Dictionary | Open `help.html` from popup; click **Add to dictionary** on a flagged word | NOT TESTED |
| 6 | Honest Page Status & Site Toggle | Popup displays accurate Page Status and disables/enables per site | NOT TESTED |
| 7 | Optional AI (Cloud or Local) | Enable AI opt-in, enter user's own rotated key (e.g. Groq `openai/gpt-oss-120b`) or Ollama/LM Studio, click **Save** & **Test Connection** | NOT TESTED |
| 8 | AI Safety Flow | Select text → Run → preview appears without modifying text → Apply / Copy / Discard / Undo | NOT TESTED |
| 9 | Real Websites | Spot-check Gmail, Outlook, GitHub Copilot/comments, Reddit, LinkedIn, Notion, ChatGPT, Claude, Gemini | NOT TESTED |
| 10 | Store Screenshots | Capture 4 genuine `1280×800` PNG screenshots per `docs/STORE_LISTING.md` | NOT TESTED |
