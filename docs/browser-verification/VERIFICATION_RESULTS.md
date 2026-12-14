# WriteRight — Real Browser Verification Results Log

- **Audit Date:** 2026-12-14
- **Operating System:** Microsoft Windows NT 10.0.26300.0
- **Git Branch:** `backup/phase25-dictionary-docs` @ `25831714e0da5967f33a640a53e6e465fd815338`
- **Extension Source Version:** `1.0.0` (Build timestamp: `2026-12-13T14:02:43Z`, 30 runtime files per build, SHA-256 verified against source)
- **Feature Audit:**
  - Phase 24.2 Smart Personal Dictionary Auto-fill: **Present in all builds**
  - Phase 27 Multi-Editor AI Context (`AI rewrite · Textarea` / stable editor ID binding): **Not yet implemented** → Test D AI context sub-checks are recorded as **`Blocked — Phase 27 not implemented`**

---

## 1. Installed Browser Inventory on Test Machine

| Browser | Installation Status | Detected Version | Executable Path | Build Folder | Current Verification Status |
|---|---|---|---|---|---|
| Google Chrome | Installed | `158.0.8127.108` | `C:\Program Files\Google\Chrome\Application\chrome.exe` | `dist/chrome` | **Pending** (awaiting manual run) |
| Microsoft Edge | Installed | `159.0.4402.55` | `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` | `dist/edge` | **Pending** (awaiting manual run) |
| Mozilla Firefox | Installed | `156.0.1` | `C:\Program Files\Mozilla Firefox\firefox.exe` | `dist/firefox` | **Pending** (awaiting manual run) |
| Brave | Installed | `159.1.101.63` | `C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe` | `dist/brave` | **Pending** (awaiting manual run) |
| Opera | **Not Installed** | — | Not present on machine | `dist/opera` | **Not Installed** |
| Vivaldi | **Not Installed** | — | Not present on machine | `dist/vivaldi` | **Not Installed** |
| Apple Safari | **Not Installed** | — | macOS + Xcode required | Conversion guide only | **Not Installed** |

---

## 2. Per-Browser Functional Test Matrix (Tests A–E)

> **Status Rules:** Because Test D sub-items 4–7 (Multi-Editor AI Context & cross-focus AI Apply binding) depend on Phase 27 (not yet implemented), the maximum honest status achievable on this build before Phase 27 is implemented is **`Partially Verified`** (even when Tests A, B, C, E, and Test D items 1–3 pass). No browser will be marked `Verified` while any required test item remains blocked.

| Test | Description | Chrome `158.0.8127.108` | Edge `159.0.4402.55` | Firefox `156.0.1` | Brave `159.1.101.63` |
|---|---|---|---|---|---|
| **Load** | Load unpacked / temporary add-on from `dist/<browser>` | Pending | Pending | Pending | Pending |
| **Test A** | Startup, setup/welcome page, popup, storage, 0 fatal console errors | Pending | Pending | Pending | Pending |
| **Test B** | `woh am i to yuo` → Accept All → `who am I to you` → Undo → `woh am i to yuo` | Pending | Pending | Pending | Pending |
| **Test C** | Quick Add `bro` → Add details → Auto-fill (offline lexicon) → Save → Reopen popup persistence | Pending | Pending | Pending | Pending |
| **Test D (1–3)** | Independent grammar suggestions & scores across textarea vs. contenteditable | Pending | Pending | Pending | Pending |
| **Test D (4–9)** | Multi-editor AI target label (`AI rewrite · Textarea`) & cross-focus AI Apply isolation | **Blocked — Phase 27 not implemented** | **Blocked — Phase 27 not implemented** | **Blocked — Phase 27 not implemented** | **Blocked — Phase 27 not implemented** |
| **Test E** | Page reload & popup reopen persistence (settings + dictionary) | Pending | Pending | Pending | Pending |
