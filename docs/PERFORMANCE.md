# WriteRight — Performance & Reliability Architecture

This document summarizes WriteRight's performance optimizations, rate-limit handling, and reliability safeguards across `content.js` and `background.js`.

---

## 1. Performance Optimizations

| Mechanism | Location | Behavior |
| --- | --- | --- |
| **Debounced checking** | `content.js` (`CHECK_DELAY = 900ms`) | Waits 900ms after typing stops before requesting a check (250ms on initial focus), while shifting existing underline offsets immediately on every keystroke (`shiftMatches`). |
| **Skip unchanged content** | `content.js` (`s.lastCheckedKey`) | Tracks `language\|picky\|text` for the last completed check and skips redundant messages/API calls when content and settings have not changed. |
| **Cancel outdated requests** | `background.js` (`inFlightBySender`, `AbortController`) | Tracks one in-flight `AbortController` per `(tabId, frameId)` sender. If a newer check arrives while an older request is still pending, the older `fetch()` is aborted cleanly (`superseded`). |
| **Session-backed LRU cache** | `background.js` (`memCache` + `chrome.storage.session`) | Caches up to 40 check results keyed by `apiUrl\|language\|picky\|hash(text)`. Survives Chrome Manifest V3 service worker restarts without storing raw user text in cache keys. |
| **Large document handling** | `background.js` (`truncateAtBoundary`) & `content.js` (`MAX_CHARS = 20000`) | Caps payloads at 20,000 characters and truncates at a clean word boundary so the final word is never split mid-word. |
| **Adaptive throttling** | `background.js` (`PUBLIC_MIN_INTERVAL_MS = 1500`, `LOCAL_MIN_INTERVAL_MS = 150`) | Uses an atomic slot reservation throttle (preventing concurrent bursts): 1500ms spacing for the public API (~20 req/min limit) and 150ms for local self-hosted servers. |
| **Idle & background pause** | `content.js` (`pollTimer`, `domObserver`) | Pauses layout polling when `document.hidden`, throttles `MutationObserver` via `requestAnimationFrame`, and disconnects observers/timers on `teardown()`. |

---

## 2. Reliability & Error Handling

| Failure Mode | Handling |
| --- | --- |
| **HTTP `429` Rate Limit** | Parses `Retry-After` header (default `15000ms`), shows clear status on badge (`!`) and review panel, and schedules an automatic retry after the backoff interval. |
| **HTTP `413` Payload Too Large** | Reports `"Text is too long to check."` cleanly without crashing. |
| **Request Timeout (`15s`)** | `AbortController` aborts stalled requests after `15000ms` and reports `"Grammar check timed out. The server may be busy or unavailable."` |
| **Unavailable Local Server** | Detects localhost/LAN endpoints (`localhost`, `127.0.0.1`, `[::1]`, `*.local`) and returns a specific error identifying the unreachable local host. |
| **Public Network Failure** | Returns `"Could not reach the grammar server. Check your internet connection."` and sets score state to `error` (`!`, never `100`). |
| **Invalid API Responses** | Wraps `res.json()` in `try/catch` (catching HTML error pages / captive portals) and validates `Array.isArray(data.matches)` before processing. |
| **MV3 Service Worker Restarts** | Stateless per-request config loading (`loadConfig()`) + `chrome.storage.session` cache ensure seamless recovery when Chrome suspends and restarts `background.js`. |
| **Invalid Config Settings** | `validateConfig()` validates `apiUrl` (`http:`/`https:` only), `language` (BCP-47 / `auto`), booleans, and arrays, falling back safely to defaults. |

---

## 3. Verification Summary

Verified via automated tests in `tests/reliability.test.js`:
- **Public LanguageTool API** (`https://api.languagetool.org/v2/check`): Live smoke test passed.
- **Local LanguageTool HTTP server** (`http://127.0.0.1:<port>/v2/check`): Verified live HTTP POST, LRU caching, hashed cache keys, MV3 service worker restart recovery, `AbortController` cancellation, unavailable local server errors, invalid HTML/JSON payloads, `429` `Retry-After` handling, and credential migration from `sync` to `local`.
