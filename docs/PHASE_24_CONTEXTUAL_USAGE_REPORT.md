# WriteRight Phase 24 — Contextual Usage & Grammar Integration Report

## How Spelling & Grammar Stay Independent

1. **Spelling Whitelist:** Saved dictionary words (`personalDictionary` + `dictionaryEntries`) prevent false spelling errors in `spell-engine.js` and `content.js`.
2. **Unrelated Grammar Rules Always Run:** Saving `bro` never disables subject-verb agreement or other grammar rules — `"I has a bro."` still flags `"I has"` → `"I have"` while accepting `"bro"`.
3. **Optional Formality Awareness (Delivery Category):** When a dictionary entry is marked `formality: "informal"` (such as `bro`, `gonna`, `wanna`) and appears in a clearly formal context (e.g., `"Dear Sir, bro, I am applying for a job."`), `detectDictionaryContextIssues()` emits an optional **Delivery** suggestion (`WR_DICT_INFORMAL_IN_FORMAL`) explaining the register mismatch and showing related words if configured.
4. **No Automatic Replacement of Informal Words:** Formality suggestions are marked `ambiguous: true` so **Accept All** never automatically replaces informal vocabulary with formal equivalents without explicit user choice.
5. **Casual & Neutral Contexts Stay Clean:** `"Thanks, bro!"`, `"My bro helped me yesterday."`, `"Hey bro, how are you?"`, and `"BTW, I will contact you tomorrow."` produce zero warnings.
