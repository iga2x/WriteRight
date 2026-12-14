# WriteRight Phase 25 — GitHub, Release & Website Content Plan

> **Note:** Nothing has been published, pushed, or uploaded automatically.

## 1. Suggested GitHub Repository Metadata

- **Suggested Description:**
  `Offline-first multi-browser writing assistant (Chrome, Edge, Brave, Opera, Vivaldi, Firefox) with built-in spelling & grammar, Smart Personal Dictionary, universal editor detection, optional LanguageTool, and opt-in AI rewriting.`
- **Suggested Topics:**
  `browser-extension`, `chrome-extension`, `firefox-addon`, `manifest-v3`, `grammar-checker`, `spell-checker`, `offline-first`, `privacy`, `writing-assistant`, `languagetool`, `ollama`, `javascript`

## 2. Release Package Filenames & Checksums

- **Per-Browser Packages (`dist/packages/`):**
  - `writeright-1.0.0-chrome.zip`
  - `writeright-1.0.0-edge.zip`
  - `writeright-1.0.0-brave.zip`
  - `writeright-1.0.0-opera.zip`
  - `writeright-1.0.0-vivaldi.zip`
  - `writeright-1.0.0-firefox.zip`
  - Checksums: `dist/packages/SHA256SUMS.txt`
- **General Distribution Packages (`dist/release/`):**
  - `writeright-1.0.0-chrome-web-store.zip`
  - `writeright-1.0.0-github.zip`
  - `writeright-1.0.0-manual.zip`
  - Checksums: `dist/release/SHA256SUMS.txt`

## 3. Proposed Reusable Website Content Plan (No Website Directory Currently Exists)

When a public landing page is created, organize it into these sections using only verified product facts (no fake store links until published):
1. **Hero & Overview:** Offline-first spelling, grammar, and clarity assistant for Chromium browsers & Firefox.
2. **Feature Highlights:** Built-in offline engine, Smart Personal Dictionary (Quick Add + meanings/context + JSON import/export), Universal Editor Detection, Verified Corrections & Undo, Opt-in AI Assistant.
3. **Browser Downloads:** Separate download links per browser package (`chrome`, `edge`, `brave`, `opera`, `vivaldi`, `firefox`) + SHA-256 verification + honest Safari conversion note.
4. **Privacy Promise:** Zero accounts, zero tracking, zero automatic cloud transmission.
5. **FAQ & Troubleshooting:** Canvas editors (Google Docs/Word Online), 20,000-char limit, localhost setup for Ollama/LM Studio/LanguageTool.
