# WriteRight Phase 21 — Cross-Browser Codebase Audit

**Backup created:** `backups/phase21-20261213-2224/`  
**Current architecture:** Chrome Manifest V3 (`v1.0.0`), zero external dependencies, zero bundler.

## 1. WebExtension API Inventory

| File | Browser APIs Used | `importScripts` | Cross-Browser Notes |
|---|---|---:|---|
| `ai-provider.js` | None (standard `fetch`, `URL`, `AbortController`) | No | 100% browser-agnostic |
| `spell-engine.js` | None | No | 100% browser-agnostic |
| `grammar-engine.js` | None | No | 100% browser-agnostic |
| `editor-adapters.js` + `src/editors/*` | None (standard DOM APIs only) | No | 100% browser-agnostic |
| `background.js` | `storage.{sync,local,session}`, `runtime.{onInstalled,onMessage,getURL,id}`, `tabs.create` | Yes (guarded) | Firefox MV3 uses `background.scripts` event page instead of `service_worker` |
| `content.js` | `runtime.{sendMessage,onMessage}`, `storage.{sync,local,onChanged}` | No | Compatible with Chromium & Firefox MV3 |
| `popup.js` | `storage.{sync,local}`, `tabs.{query,sendMessage,create}`, `runtime.{sendMessage,getURL}`, `permissions.request` | No | `permissions.request` differs between Promise (`browser.*`) and callback (`chrome.*`) |
| `setup.js` | `storage.{sync,local}`, `permissions.request`, `runtime.{sendMessage,getURL}`, `tabs.create` | No | Same `permissions.request` Promise/callback normalization needed |

**Unused APIs (not required):** `chrome.scripting`, `chrome.commands`, `chrome.contextMenus`.

## 2. Browser-Specific Gaps Identified

1. **Firefox MV3 Background Model:** Firefox MV3 uses `background.scripts` (non-persistent event page) rather than `background.service_worker`, and requires `browser_specific_settings.gecko.id` + `strict_min_version: "115.0"` (to guarantee MV3 + `storage.session` + `optional_host_permissions`).
2. **Promise vs. Callback API Normalization:** `browser.*` APIs return Promises natively; `chrome.*` APIs use callbacks (or Promises in newer Chromium). A shared `src/platform/` abstraction normalizes both safely.
3. **Internal Browser URLs:** Each browser has its own protected internal schemes (`chrome://`, `edge://`, `brave://`, `opera://`, `vivaldi://`, `about:`, `moz-extension://`, `chrome-extension://`, `safari-web-extension://`).
4. **Safari Tooling Constraint:** Safari Web Extensions require macOS + Xcode (`xcrun safari-web-extension-converter`) and Apple Developer signing; cannot be built on Windows.
