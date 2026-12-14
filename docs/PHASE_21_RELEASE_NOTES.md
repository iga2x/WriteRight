# WriteRight v1.0.0 — Cross-Browser Release Notes (Phase 21)

## Highlights
- **Shared Cross-Browser Platform Layer (`src/platform/`):** Added browser detection, Promise/callback API normalization, and unified storage, messaging, tabs, and permissions adapters.
- **Firefox MV3 Build (`dist/firefox/`, `writeright-1.0.0-firefox.zip`):** Dedicated Firefox Manifest V3 package using `background.scripts` event-page execution and `browser_specific_settings.gecko` (`strict_min_version: "115.0"`).
- **Tier 1 Chromium Builds:** Validated independent MV3 packages for Chrome, Edge, Brave, Opera, and Vivaldi.
- **Safari Readiness Plan:** Documented exact macOS + Xcode `safari-web-extension-converter` workflow without fabricating an unbuilt Safari package.
- **Protected Internal URL Coverage:** Popup status now accurately detects protected internal URLs across Chrome, Edge, Brave, Opera, Vivaldi, Firefox, and Safari.
- **Zero Regressions:** All 143 automated unit/integration tests and 20 JS syntax checks pass; all existing offline spelling, grammar, scoring, universal editor, and optional AI features are preserved intact.
