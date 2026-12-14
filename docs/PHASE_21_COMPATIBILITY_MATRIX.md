# WriteRight Phase 21 — Cross-Browser Compatibility Matrix

| Browser | Tier | Engine | Manifest | Background Model | Build Status | Automated Tests | Real Browser Verification |
|---|---|---|---|---|---|---|---|
| Google Chrome | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 143 / 143 PASS | NOT TESTED (Phase 21/22 build) |
| Microsoft Edge | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 143 / 143 PASS | NOT TESTED |
| Brave | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 143 / 143 PASS | NOT TESTED |
| Opera | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 143 / 143 PASS | NOT TESTED |
| Vivaldi | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 143 / 143 PASS | NOT TESTED |
| Mozilla Firefox | Tier 2 | Gecko (`>= 115.0`) | MV3 | `background.scripts` (event page) | Built & Validated | 143 / 143 PASS | NOT TESTED |
| Apple Safari | Tier 3 | WebKit | MV3 (via Xcode converter) | `service_worker` / native wrapper | Not Built (macOS + Xcode required) | Unit detection PASS | NOT TESTED |
