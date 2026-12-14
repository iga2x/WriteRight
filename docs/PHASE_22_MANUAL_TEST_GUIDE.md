# WriteRight Phase 22 — Real Browser Manual Test Guide

Load `dist/release/writeright-1.0.0/` in Chrome (`chrome://extensions` → Developer mode → Load unpacked).

## 10-Step Protocol Per Website

For each website in the table below:
1. Open the website and sign in if required.
2. Open a writing area (composer, reply box, modal, or comment input).
3. Type: `"I ma a byo, woh loev to raed book. I has a meeting."`
4. Open the WriteRight popup and confirm **Page Status** reports `Writing area detected` / `N suggestions available` (or `Unsupported editor` on canvas editors like Google Docs / Word Online).
5. Confirm text is detected and underlines/badge count appear (not a premature green `✓`).
6. Confirm spelling and grammar suggestions appear in the review panel.
7. Click **Accept** on one suggestion and verify surrounding text/formatting remains intact.
8. Click **Undo** and confirm the exact original text is restored.
9. Close and reopen the composer/modal.
10. Verify no duplicate badges, overlays, or suggestions appear.

## Test Record Table

| Website | Category | Status (PASS / FAIL / BLOCKED / NOT TESTED) | Notes |
|---|---|---|---|
| Facebook | Social media | NOT TESTED | |
| X (Twitter) | Social media | NOT TESTED | |
| LinkedIn | Social media | NOT TESTED | |
| Reddit | Social media | NOT TESTED | |
| WhatsApp Web | Messaging | NOT TESTED | |
| Discord | Messaging | NOT TESTED | |
| Slack | Messaging | NOT TESTED | |
| Gmail | Email | NOT TESTED | |
| Outlook Web | Email | NOT TESTED | |
| ChatGPT | AI chat | NOT TESTED | |
| Google Gemini | AI chat | NOT TESTED | |
| Claude | AI chat | NOT TESTED | |
| Notion | Documents | NOT TESTED | |
| Google Docs | Documents (Expected Unsupported) | NOT TESTED | Confirm honest `Unsupported editor` status |
| Word Online | Documents (Expected Unsupported) | NOT TESTED | Confirm honest `Unsupported editor` status |
| GitHub Issues | Developer | NOT TESTED | |
| Stack Overflow | Developer | NOT TESTED | |
