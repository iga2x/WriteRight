# WriteRight Phase 21 — Manual Multi-Browser Test Guide

Run the 12-step verification checklist below in each target browser before declaring that browser live-supported.

## 12-Step Checklist (Apply Per Browser)
1. Install the browser-specific build (`dist/<browser>/` unpacked or temporary add-on in Firefox `about:debugging`).
2. Open the WriteRight toolbar popup and confirm no console/runtime errors.
3. Complete the First-Run Setup Wizard (`setup.html`) choosing Built-in offline grammar (no API key / no Docker).
4. Open `welcome.html` and a normal webpage; verify spelling & grammar suggestions appear for `"I ma a byo, woh loev to raed book. I has a meeting."`.
5. Test a rich-text (`contenteditable`) editor.
6. Accept a suggestion and confirm surrounding text/formatting stays intact.
7. Click Undo and verify the exact original text is restored.
8. Add a word to the Personal Dictionary and verify it is no longer flagged.
9. Restart the browser and verify settings and personal dictionary persisted.
10. Optionally configure an AI provider (user's own key or local Ollama/LM Studio) and run Test Connection + Preview/Apply/Discard.
11. Disconnect internet and verify offline Built-in grammar & spelling continue working.
12. Inspect the browser Network tab in Built-in mode and verify zero unexpected external requests are sent.

## Per-Browser Tracking
- **Chrome (`dist/chrome/`):** Load via `chrome://extensions` → Developer mode → Load unpacked. Status: `NOT TESTED`
- **Edge (`dist/edge/`):** Load via `edge://extensions` → Developer mode → Load unpacked. Status: `NOT TESTED`
- **Brave (`dist/brave/`):** Load via `brave://extensions` → Developer mode → Load unpacked. Status: `NOT TESTED`
- **Opera (`dist/opera/`):** Load via `opera://extensions` → Developer mode → Load unpacked. Status: `NOT TESTED`
- **Vivaldi (`dist/vivaldi/`):** Load via `vivaldi://extensions` → Developer mode → Load unpacked. Status: `NOT TESTED`
- **Firefox (`dist/firefox/`):** Load via `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → select `dist/firefox/manifest.json`. Status: `NOT TESTED`
- **Safari (macOS + Xcode required):** Convert via `xcrun safari-web-extension-converter` first. Status: `NOT TESTED`
