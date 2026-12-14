# WriteRight — Cross-Browser Compatibility

WriteRight uses a shared WebExtensions codebase (`src/platform/` + `src/editors/` + offline grammar/spelling engines) compiled into browser-specific packages via `scripts/build-browsers.js`.

## Compatibility Matrix

| Browser | Package | Build status | Real verification |
|---|---|---|---|
| Chrome | Available (`writeright-1.0.0-chrome.zip`) | Built and validated | Pending |
| Edge | Available (`writeright-1.0.0-edge.zip`) | Built and validated | Pending |
| Brave | Available (`writeright-1.0.0-brave.zip`) | Built and validated | Pending |
| Opera | Available (`writeright-1.0.0-opera.zip`) | Built and validated | Not Installed |
| Vivaldi | Available (`writeright-1.0.0-vivaldi.zip`) | Built and validated | Not Installed |
| Firefox | Available (`writeright-1.0.0-firefox.zip`) | Built and validated | Pending |
| Safari | Not available | Conversion guide only | Not Installed |

> **Verification Note:** Automated unit and mocked integration tests (`153 / 153` passing) verify shared logic, manifest validity, and browser API adapters, **not** live browser execution. Live manual testing in each browser is tracked in [PHASE_21_MANUAL_TEST_GUIDE.md](PHASE_21_MANUAL_TEST_GUIDE.md).

## Technical Differences by Browser Family

- **Chromium Browsers (Chrome, Edge, Brave, Opera, Vivaldi):** Manifest V3 using `background.service_worker` (`background.js`), `storage.{sync,local,session}`, `activeTab`, and user-gesture `optional_host_permissions`.
- **Mozilla Firefox (≥ 115.0):** Manifest V3 using `background.scripts` (non-persistent event page loading `src/platform/browser-api.js`, `ai-provider.js`, and `background.js`) and `browser_specific_settings.gecko` (`id: "writeright@writeright.ext"`, `strict_min_version: "115.0"`).
- **Apple Safari:** Requires macOS + Xcode (`xcrun safari-web-extension-converter`) and Apple Developer signing; cannot be built on Windows. See [SAFARI_INSTALLATION.md](SAFARI_INSTALLATION.md).

## Known Unsupported Environments

- Browser-internal pages (`chrome://`, `edge://`, `brave://`, `opera://`, `vivaldi://`, `about:`, `moz-extension://`, `devtools://`).
- Official browser extension stores (`chromewebstore.google.com`, `addons.mozilla.org`, `microsoftedge.microsoft.com/addons`).
- Closed Shadow DOM roots and cross-origin iframes without host permission.
- Canvas-based document editors (Google Docs, Microsoft Word Online).
