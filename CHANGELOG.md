# Changelog

All notable changes to **WriteRight** are documented in this file.

## [1.0.0] — 2026-12-14

### Added
- **Multi-Browser Manifest V3 Support:** Browser-specific production packages for **Google Chrome**, **Microsoft Edge**, **Mozilla Firefox (115+)** (`background.scripts` event page), **Brave**, **Opera**, and **Vivaldi**, plus a shared `src/platform/` WebExtensions compatibility layer and Safari Xcode conversion guide.
- **Offline Built-in Spelling & Grammar Engine:** Zero-dependency SymSpell English spell-checker (`spell-engine.js`, ~23,000+ inflected forms) and deterministic contextual grammar engine (`grammar-engine.js`) covering agreement, tense harmonization, articles (`a`/`an`), demonstratives, uncountable nouns, compound pronouns, punctuation spacing, and confused words.
- **Universal Editor Detection (`src/editors/`):** Modular adapters for `<textarea>`, text/search `<input>`, `contenteditable`, ARIA `role="textbox"`, rich-text engines (Lexical, Slate, ProseMirror/TipTap, Quill, CKEditor, TinyMCE, Draft.js), open Shadow DOM, and accessible same-origin iframes, with sensitive-field, navigation-search, code-editor, and canvas-document exclusions.
- **Verified Replacement Engine & Undo:** Single-pass batch planning (`planBatchReplacement`), `selectionchange` synchronization, post-edit verification with automatic rollback on mismatch, atomic batch replacement, and 30-step Undo.
- **Smart Personal Dictionary (`personal-dictionary.js`):** Sequential Quick Add + on-demand Detailed Editor with meanings, formality, usage contexts, examples, formal-context Delivery reminders, JSON Import/Export (`Merge` & `Replace`), and 3-level Auto-fill (Level 1 built-in offline lexicon with multi-meaning sense picker, optional Level 2 online dictionary via `dictionaryapi.dev`, optional Level 3 AI enrichment).
- **Optional LanguageTool & AI Writing Assistant:** Guided Setup Wizard (`setup.html`), in-extension Help Center (`help.html`), LanguageTool Cloud (explicit consent) / Local LanguageTool (`http://localhost:8010/v2`), and opt-in AI rewriting across 10 providers (Ollama, LM Studio, Custom OpenAI-compatible, GroqCloud `openai/gpt-oss-120b`, Google Gemini `gemini-3.8-flash` Interactions API, OpenRouter, Cohere, SambaNova, NVIDIA NIM, Anthropic).
- **UI, Themes & Scoring:** Light, Dark, and System themes, closed Shadow DOM isolation, honest Page Status indicator, separated Spelling vs. Grammar review panel sections, and deterministic `0–100` writing score.
