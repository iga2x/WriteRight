# WriteRight — Chrome Web Store Listing Assets

## Extension Name
WriteRight — Grammar & Writing Assistant

## Short Description (118 / 132 characters max)
Real-time grammar, spelling, punctuation, and clarity assistant with local LanguageTool support and optional AI tools.

## Detailed Description
WriteRight helps you write clearly and accurately across the web with real-time grammar, spelling, punctuation, and style suggestions — while respecting your privacy.

**Key Features**
• **Works in web text fields:** Supports `<textarea>`, text `<input>`, and rich-text `contenteditable` editors, including iframes.
• **Four colour-coded categories:** Correctness (red), Clarity (blue), Engagement (green), and Delivery (purple).
• **Contextual & phrase-level corrections:** Catches tense/pronoun mismatches, subject-verb agreement, uncountable nouns, and compound pronoun errors cleanly as complete phrase fixes.
• **Interactive suggestion cards & review panel:** Hover or click underlines to see strikethrough diffs, clear explanations, one-click Accept, Dismiss, Add to dictionary, Accept all, and Undo.
• **Transparent writing score (0–100):** Deterministic scoring based on issue severity, document length, and sentence structure — never falsely showing 100 during API errors or empty fields.
• **Light, Dark, and System themes:** Responsive floating panel and popup with keyboard navigation (`Alt+Shift+W` to toggle panel, `Escape` to close).
• **Privacy-first architecture:** Works with the public LanguageTool API by default or your own self-hosted local LanguageTool server (`http://localhost:8010/v2`) for completely private, unlimited checking. Disable on any website in one click.
• **Optional AI Writing Assistant (Opt-in):** Disabled by default. Connect a local LLM (Ollama, LM Studio) or your own cloud API key (stored locally on your device only) for on-demand rewriting, tone shifts, and grammar explanations — always requiring your approval before replacing text.

## Permission Justifications (For Chrome Web Store Review)
- `storage`: Persists user preferences (language, strict mode, theme, disabled sites, personal dictionary) in `chrome.storage.sync`, stores optional API credentials strictly locally in `chrome.storage.local`, and caches hashed check results in `chrome.storage.session`.
- `activeTab`: Reads the active tab's hostname when the user opens the toolbar popup to power the per-site enable/disable toggle.
- `https://api.languagetool.org/*`: Sends active text field content to the default LanguageTool grammar-checking API from the background service worker.
- `optional_host_permissions (*://*/*)`: Requested only via an explicit user gesture (`chrome.permissions.request`) if the user configures a custom/local LanguageTool server or optional AI endpoint.

## Screenshot Capture Plan (`1280×800` PNG)
Capture these 4 screenshots in Chrome after loading `dist/writeright-1.0.0/`:
1. `01-suggestion-card.png` — `welcome.html` showing colour-coded underlines and an open suggestion card with strikethrough diff and Accept button.
2. `02-review-panel.png` — Floating review panel open with writing score ring, 4 category counts, Accept all, and Undo.
3. `03-dark-theme.png` — Dark theme active in both the review panel and toolbar popup.
4. `04-privacy-local-server.png` — Toolbar popup showing per-site toggle, privacy notice, and local LanguageTool / optional AI settings.
