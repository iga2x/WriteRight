# WriteRight — Chrome Web Store Listing Assets (v1.0.0)

## Extension Name
WriteRight — Grammar & Writing Assistant

## Short Description (120 / 132 characters max)
Offline-first spelling and grammar assistant for web editors, with optional LanguageTool and opt-in AI rewriting support.

## Detailed Description
WriteRight helps you write clearly and accurately across the web with real-time spelling, grammar, punctuation, and style suggestions — working privately out of the box without requiring an account, API key, Docker, or cloud backend.

**Key Features**
• **Offline-first Built-in Spelling & Grammar (Default):** Runs 100% locally in your browser with a compact SymSpell English spell-checker (~23,000+ inflected word forms) and deterministic contextual grammar rules. Zero writing text leaves your device by default.
• **Universal Editor Support:** Detects `<textarea>`, text and search `<input>` fields, `contenteditable` / `plaintext-only`, ARIA `role="textbox"`, open Shadow DOM, and accessible same-origin iframes, with honest compatibility status in the popup.
• **Four Colour-Coded Categories:** Correctness (red), Clarity (blue), Engagement (green), and Delivery (purple), with Spelling and Grammar & Style clearly separated in the review panel.
• **Contextual & Phrase-Level Fixes:** Catches spelling errors, subject-verb agreement, pronoun/tense mismatches, article agreement (`a`/`an`), demonstratives, uncountable nouns, and compound pronouns cleanly with exact offsets.
• **Safe Correction Controls:** Strikethrough diffs, clickable alternatives for ambiguous spellings, one-click Accept, Dismiss, Add to dictionary, Accept all (high-confidence only), and reliable Undo.
• **Transparent Writing Score (0–100):** Deterministic scoring based on issue severity, word count, and sentence structure — never falsely showing a green check or 100 while checking, errored, empty, or partially checked (> 20,000 characters).
• **Light, Dark, and System Themes:** Responsive floating review panel, first-run setup wizard, built-in Help Center, and keyboard shortcuts (`Alt+Shift+W` to toggle panel, `Escape` to close).
• **Optional External Grammar Providers (Opt-In):** Optionally connect your own LanguageTool Cloud account (requires explicit consent) or a self-hosted local LanguageTool server (`http://localhost:8010/v2`).
• **Optional AI Writing Assistant (Opt-In, Off by Default):** Connect local Ollama / LM Studio or your own cloud API key (GroqCloud, Google Gemini, OpenRouter, Cohere, SambaNova, NVIDIA NIM, Anthropic, or Custom OpenAI-compatible) for on-demand rewriting, tone shifts, and explanations. Only runs on explicitly selected text and always requires your click on Apply before replacing text.

## Extension Icon Asset
- `icons/icon128.png` (128×128 PNG, verified)

## Permission Justifications (Chrome Web Store Review)
- `storage`: Persists user preferences (enabled state, per-site exclusions, personal dictionary, language, theme, provider selection) in `chrome.storage.sync`; stores optional user-entered API keys strictly locally in `chrome.storage.local` (never synced); caches hashed external grammar responses in `chrome.storage.session`.
- `activeTab`: Reads the active tab's hostname and queries the content script for honest editor compatibility status when the user opens the toolbar popup.
- `https://api.languagetool.org/*`: Covers the LanguageTool endpoint only if the user explicitly opts into LanguageTool Cloud. (Note: Default mode is 100% offline Built-in grammar.)
- `optional_host_permissions (*://*/*)`: Requested only via an explicit user gesture (`chrome.permissions.request`) when the user configures a custom/local LanguageTool server or an optional AI provider endpoint.

## Privacy Disclosures
- Default Built-in mode transmits **zero** user writing text over the network.
- Cloud grammar (LanguageTool Cloud) and Cloud AI providers transmit text **only** after explicit user opt-in and configuration, using the user's own account/API keys.
- WriteRight does not collect analytics, browsing history, telemetry, passwords, or cookies.
- Full policy: `docs/PRIVACY_POLICY.md`

## Screenshot Requirements (`1280×800` PNG — Manual Capture Required)
Capture genuine live Chrome screenshots from `dist/release/writeright-1.0.0/` before store upload (do not fabricate screenshots):
1. `01-setup-wizard.png` — First-run setup wizard (`setup.html`) showing Built-in offline mode selected.
2. `02-spelling-and-grammar.png` — `welcome.html` with colour-coded underlines and an open suggestion card showing strikethrough diff and Accept/Add to dictionary.
3. `03-review-panel.png` — Floating review panel with separated Spelling and Grammar & Style sections, writing score ring, Accept all, and Undo.
4. `04-dark-theme-popup.png` — Dark theme active in the popup showing honest Page Status, per-site toggle, and grammar mode selector.

## Support Information
- In-extension Help Center: `help.html` (accessible from the popup footer)
- Setup Wizard: `setup.html` (opens automatically on first install, re-openable from the popup)
- Demo / Practice Page: `welcome.html`
- Known Limitations & Troubleshooting: included in `KNOWN_LIMITATIONS.txt` / `USER_GUIDE.txt`
