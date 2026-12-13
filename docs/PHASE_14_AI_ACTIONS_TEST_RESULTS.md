# WriteRight — Phase 14: AI Rewrite Actions Test Results

**Verification Date:** 2026-12-13  
**Backups Saved:** `backups/phase14_15/content.js`

---

## 1. Automated Regression Results (`tests/phase14-ai-actions.test.js`)

| Scenario | Status | Notes |
| --- | --- | --- |
| Undo restoration on `<textarea>`, `<input>`, and `contenteditable` | **PASS (Automated)** | Verifies Apply → Undo restores exact original text; repeated Apply button absent. |
| Copy success & editor immutability | **PASS (Automated)** | Verifies `navigator.clipboard.writeText`, `Copied ✓` feedback, unchanged editor text, and no Undo entry. |
| Clipboard permission failure (`NotAllowedError`) | **PASS (Automated)** | Verifies async rejection is caught cleanly and shows `Copy failed — clipboard permission denied.`. |
| Discard behavior & follow-up rewrite | **PASS (Automated)** | Verifies preview clears, text & Undo stack unchanged, and subsequent **Run** works. |
| Empty selection/text, stale edits, detached editor before Apply/Undo | **PASS (Automated)** | Verifies no AI call on empty text, stale preview cleared on edit, and detached editor does not throw. |

## 2. Manual Chrome Live Verification Results

| Action | Manual Chrome Status | Notes |
| --- | --- | --- |
| Groq AI generation & Apply (`openai/gpt-oss-120b`) | **PASS (Previously Verified by User)** | Reported verified in Chrome prior to Phase 14. |
| **AI-U1..U4** Manual Chrome Undo | **NOT TESTED** | Execute `docs/PHASE_14_AI_ACTIONS_TEST_PLAN.md` in live Chrome. |
| **AI-C1** Manual Chrome Copy (paste into Notepad) | **NOT TESTED** | Live browser clipboard behavior cannot be verified via mocked tests. |
| **AI-D1** Manual Chrome Discard | **NOT TESTED** | Execute in live Chrome after reloading `dist/writeright-1.0.0/`. |
