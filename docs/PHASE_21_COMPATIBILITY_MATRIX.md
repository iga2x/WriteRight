# WriteRight Phase 21 — Cross-Browser Compatibility Matrix

| Browser | Tier | Engine | Manifest | Background Model | Build Status | Automated Tests | Real Browser Verification |
|---|---|---|---|---|---|---|---|
| Google Chrome | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 156 / 156 PASS | Pending (`158.0.8127.108` installed) |
| Microsoft Edge | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 156 / 156 PASS | Pending (`159.0.4402.55` installed) |
| Brave | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 156 / 156 PASS | Pending (`159.1.101.63` installed) |
| Opera | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 156 / 156 PASS | Not Installed |
| Vivaldi | Tier 1 | Chromium | MV3 | `service_worker` | Built & Validated | 156 / 156 PASS | Not Installed |
| Mozilla Firefox | Tier 2 | Gecko (`>= 115.0`) | MV3 | `background.scripts` (event page) | Built & Validated | 156 / 156 PASS | Pending (`156.0.1` installed) |
| Apple Safari | Tier 3 | WebKit | MV3 (via Xcode converter) | `service_worker` / native wrapper | Not Built (macOS + Xcode required) | Unit detection PASS | Not Installed |
